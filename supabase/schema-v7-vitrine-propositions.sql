-- =====================================================================
-- ACCEEP Group – Vitrine : vidéos proposées par les clients et partenaires
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS schema-v6-vitrine.sql.
--
--  • Depuis « Mon espace », un membre propose une vidéo (fichier, lien YouTube
--    ou publicité animée fabriquée à partir de son texte et de ses images).
--  • La proposition arrive en brouillon dans le logiciel de gestion : l'équipe
--    l'accepte (publication sur la Vitrine) ou la refuse.
--  • E-mails : alerte à l'équipe à chaque proposition, réponse au membre.
-- =====================================================================

alter table public.vitrine add column if not exists soumis_par  uuid references auth.users (id) on delete set null;
alter table public.vitrine add column if not exists soumission  text;
alter table public.vitrine add column if not exists auteur      text;
alter table public.vitrine add column if not exists note_equipe text;
alter table public.vitrine add column if not exists langue      text not null default 'fr';
do $$ begin
  alter table public.vitrine add constraint vitrine_soumission_chk check (soumission is null or soumission in ('proposee', 'acceptee', 'refusee'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.vitrine add constraint vitrine_auteur_chk check (char_length(auteur) <= 200 and char_length(note_equipe) <= 1000);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.vitrine add constraint vitrine_spec_taille check (pg_column_size(spec) < 200000);
exception when duplicate_object then null; end $$;

-- Un membre actif peut proposer (jamais publier lui-même)
drop policy if exists "vitrine : les membres proposent" on public.vitrine;
create policy "vitrine : les membres proposent" on public.vitrine for insert to authenticated
  with check (
    soumis_par = auth.uid() and soumission = 'proposee' and not publie and not vedette
    and exists (select 1 from public.profils p where p.id = auth.uid() and p.actif));
drop policy if exists "vitrine : le membre voit ses propositions" on public.vitrine;
create policy "vitrine : le membre voit ses propositions" on public.vitrine for select to authenticated
  using (soumis_par = auth.uid());
drop policy if exists "vitrine : le membre retire sa proposition" on public.vitrine;
create policy "vitrine : le membre retire sa proposition" on public.vitrine for delete to authenticated
  using (soumis_par = auth.uid() and soumission = 'proposee');

-- Fichiers proposés : uniquement dans le dossier soumissions/<identifiant du membre>/
drop policy if exists "vitrine fichiers : les membres proposent" on storage.objects;
create policy "vitrine fichiers : les membres proposent" on storage.objects for insert to authenticated
  with check (bucket_id = 'vitrine' and (storage.foldername(name))[1] = 'soumissions'
              and (storage.foldername(name))[2] = auth.uid()::text);

-- ---------- Limite anti-abus et alertes e-mail ----------
create or replace function prive.vitrine_avant() returns trigger
language plpgsql security definer set search_path = prive, public as $$
begin
  if new.soumission = 'proposee' and new.soumis_par is not null then
    if (select count(*) from public.vitrine where soumis_par = new.soumis_par and created_at > now() - interval '1 day') >= 5 then
      raise exception 'Limite atteinte : 5 propositions par jour.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists vitrine_limite on public.vitrine;
create trigger vitrine_limite before insert on public.vitrine for each row execute function prive.vitrine_avant();

create or replace function prive.vitrine_notifier() returns trigger
language plpgsql security definer set search_path = prive, public as $$
declare
  site text := coalesce(prive.reglage('site'), 'https://www.acceep.group');
  dest text;
  en   boolean := new.langue = 'en';
begin
  if tg_op = 'INSERT' and new.soumission = 'proposee' then
    perform prive.envoyer(
      prive.equipe(),
      '[ACCEEP] Vidéo proposée pour la Vitrine – ' || left(new.titre_fr, 120),
      prive.gabarit('Nouvelle vidéo proposée',
        '<p><b>' || prive.esc(coalesce(new.auteur, 'Un membre')) || '</b> propose une vidéo pour la Vitrine :</p>'
        || '<p style="font-size:16px"><b>« ' || prive.esc(new.titre_fr) || ' »</b></p>'
        || case when coalesce(new.description_fr, '') <> '' then prive.bloc_message(new.description_fr) else '' end
        || '<p>Elle est en attente de validation dans le logiciel de gestion.</p>',
        'Voir et valider la vidéo', site || '/admin#vitrine'),
      null);
  elsif tg_op = 'UPDATE' and new.soumis_par is not null and new.soumission is distinct from old.soumission
        and new.soumission in ('acceptee', 'refusee') then
    select email into dest from auth.users where id = new.soumis_par;
    if dest is not null then
      perform prive.envoyer(
        array[dest],
        case when new.soumission = 'acceptee'
          then case when en then 'Your video is live on the ACCEEP Showcase' else 'Votre vidéo est publiée sur la Vitrine ACCEEP' end
          else case when en then 'About your video proposal – ACCEEP Group' else 'À propos de votre proposition de vidéo – ACCEEP Group' end end,
        prive.gabarit(
          case when new.soumission = 'acceptee' then case when en then 'Thank you!' else 'Merci !' end
               else case when en then 'Thank you for your proposal' else 'Merci pour votre proposition' end end,
          case when new.soumission = 'acceptee'
            then case when en then '<p>Your video <b>« ' || prive.esc(coalesce(new.titre_en, new.titre_fr)) || ' »</b> is now published on the ACCEEP Showcase and visible worldwide.</p>'
                      else '<p>Votre vidéo <b>« ' || prive.esc(new.titre_fr) || ' »</b> est maintenant publiée sur la Vitrine ACCEEP, visible dans le monde entier.</p>' end
            else case when en then '<p>Your video <b>« ' || prive.esc(coalesce(new.titre_en, new.titre_fr)) || ' »</b> has not been selected for the Showcase this time.</p>'
                      else '<p>Votre vidéo <b>« ' || prive.esc(new.titre_fr) || ' »</b> n''a pas été retenue pour la Vitrine cette fois-ci.</p>' end
          end
          || case when coalesce(new.note_equipe, '') <> '' then prive.bloc_message(new.note_equipe) else '' end,
          case when new.soumission = 'acceptee' then case when en then 'Watch it' else 'La voir' end
               else case when en then 'My space' else 'Mon espace' end end,
          case when new.soumission = 'acceptee' then site || '/vitrine#v=' || new.id else site || '/espace#videos' end),
        prive.repondre_equipe());
    end if;
  end if;
  return new;
exception when others then
  raise warning 'vitrine_notifier : %', sqlerrm;
  return new;
end $$;
drop trigger if exists vitrine_emails on public.vitrine;
create trigger vitrine_emails after insert or update on public.vitrine for each row execute function prive.vitrine_notifier();

notify pgrst, 'reload schema';
