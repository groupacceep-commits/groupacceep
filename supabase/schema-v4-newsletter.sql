-- =====================================================================
-- ACCEEP Group – Lettre d'information (newsletter)
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS schema-v3-emails-resend.sql
-- (il réutilise l'envoi Resend et la mise en page des e-mails).
--
--  • Inscription depuis le site avec confirmation par e-mail (double opt-in)
--  • Désabonnement en un clic (lien dans chaque lettre + en-tête List-Unsubscribe)
--  • Rédaction et envoi des campagnes depuis le logiciel de gestion
--    (permission « newsletter » ; le DG a tous les droits)
-- =====================================================================

-- ---------- Abonnés ----------
create table if not exists public.abonnes (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  email         text not null unique check (char_length(email) <= 200),
  langue        text not null default 'fr' check (langue in ('fr', 'en')),
  source        text check (char_length(source) <= 60),
  statut        text not null default 'en_attente' check (statut in ('en_attente', 'actif', 'desabonne')),
  jeton         uuid not null default gen_random_uuid(),
  relance_at    timestamptz,
  confirme_at   timestamptz,
  desabonne_at  timestamptz
);
alter table public.abonnes enable row level security;
revoke all on public.abonnes from anon, authenticated;
grant select, update, delete on public.abonnes to authenticated;
drop policy if exists "abonnes : équipe newsletter" on public.abonnes;
create policy "abonnes : équipe newsletter" on public.abonnes for all to authenticated
  using (public.a_permission('newsletter')) with check (public.a_permission('newsletter'));

-- ---------- Campagnes ----------
create table if not exists public.campagnes (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  auteur         uuid default auth.uid() references auth.users (id) on delete set null,
  sujet_fr       text not null check (char_length(sujet_fr) <= 200),
  sujet_en       text check (char_length(sujet_en) <= 200),
  contenu_fr     text not null check (char_length(contenu_fr) <= 20000),
  contenu_en     text check (char_length(contenu_en) <= 20000),
  lien           text check (char_length(lien) <= 500),
  lien_texte_fr  text check (char_length(lien_texte_fr) <= 80),
  lien_texte_en  text check (char_length(lien_texte_en) <= 80),
  destinataires  integer,
  envoye_at      timestamptz
);
alter table public.campagnes enable row level security;
revoke all on public.campagnes from anon, authenticated;
grant select, insert, update, delete on public.campagnes to authenticated;
drop policy if exists "campagnes : équipe newsletter" on public.campagnes;
create policy "campagnes : équipe newsletter" on public.campagnes for all to authenticated
  using (public.a_permission('newsletter')) with check (public.a_permission('newsletter'));

-- Texte simple -> paragraphes HTML (sûr : tout est échappé)
create or replace function prive.paragraphes(t text) returns text
language sql immutable as $$
  select '<p style="margin:0 0 14px">'
      || replace(replace(prive.esc(trim(coalesce(t, ''))), E'\r', ''), E'\n\n', '</p><p style="margin:0 0 14px">')
      || '</p>'
$$;
create or replace function prive.lignes(t text) returns text
language sql immutable as $$ select replace(t, E'\n', '<br>') $$;

-- ---------- Inscription (appelée par le site, sans compte) ----------
create or replace function public.inscrire_newsletter(p_email text, p_langue text default 'fr', p_source text default null) returns boolean
language plpgsql security definer set search_path = public, prive as $$
declare
  e    text := lower(trim(p_email));
  l    text := case when p_langue = 'en' then 'en' else 'fr' end;
  a    public.abonnes;
  site text := coalesce(prive.reglage('site'), 'https://www.acceep.group');
begin
  if e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(e) > 200 then return false; end if;
  -- Nettoyage : les inscriptions non confirmées depuis 30 jours sont supprimées
  delete from public.abonnes where statut = 'en_attente' and coalesce(relance_at, created_at) < now() - interval '30 days';
  -- Protection contre les envois en masse
  if (select count(*) from public.abonnes where created_at > now() - interval '10 minutes') > 50 then return false; end if;

  select * into a from public.abonnes where email = e;
  if found and a.statut = 'actif' then return true; end if;               -- déjà abonné : rien à faire
  if found and a.relance_at > now() - interval '10 minutes' then return true; end if;  -- e-mail déjà envoyé

  insert into public.abonnes (email, langue, source, statut, jeton, relance_at)
  values (e, l, left(p_source, 60), 'en_attente', gen_random_uuid(), now())
  on conflict (email) do update
    set langue = excluded.langue, statut = 'en_attente', jeton = gen_random_uuid(), relance_at = now(), desabonne_at = null
  returning * into a;

  perform prive.envoyer(
    array[e],
    case when l = 'en' then 'Confirm your subscription – ACCEEP Group' else 'Confirmez votre inscription – ACCEEP Group' end,
    prive.gabarit(
      case when l = 'en' then 'One click to confirm' else 'Un clic pour confirmer' end,
      case when l = 'en'
        then '<p>Thank you for your interest in ACCEEP Group! Please confirm that you want to receive our newsletter: projects, solar and wind innovations, events.</p><p style="color:#666b70;font-size:13px">If you did not request this, simply ignore this email.</p>'
        else '<p>Merci de votre intérêt pour ACCEEP Group ! Confirmez que vous souhaitez recevoir notre lettre d''information : projets, innovations solaires et éoliennes, événements.</p><p style="color:#666b70;font-size:13px">Si vous n''êtes pas à l''origine de cette demande, ignorez simplement cet e-mail.</p>'
      end,
      case when l = 'en' then 'Confirm my subscription' else 'Confirmer mon inscription' end,
      site || '/newsletter?lang=' || l || '&confirmer=' || a.jeton),
    null);
  return true;
end $$;

create or replace function public.confirmer_newsletter(p_jeton uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.abonnes set statut = 'actif', confirme_at = coalesce(confirme_at, now())
   where jeton = p_jeton and statut in ('en_attente', 'actif');
  return found;
end $$;

create or replace function public.desabonner_newsletter(p_jeton uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.abonnes set statut = 'desabonne', desabonne_at = now() where jeton = p_jeton;
  return found;
end $$;

revoke all on function public.inscrire_newsletter(text, text, text) from public;
revoke all on function public.confirmer_newsletter(uuid) from public;
revoke all on function public.desabonner_newsletter(uuid) from public;
grant execute on function public.inscrire_newsletter(text, text, text) to anon, authenticated;
grant execute on function public.confirmer_newsletter(uuid) to anon, authenticated;
grant execute on function public.desabonner_newsletter(uuid) to anon, authenticated;

-- ---------- Envoi d'une campagne (logiciel de gestion) ----------
-- p_test = true : envoie seulement à l'adresse de la personne connectée.
create or replace function public.envoyer_newsletter(p_campagne uuid, p_test boolean default false) returns integer
language plpgsql security definer set search_path = public, prive as $$
declare
  c      public.campagnes;
  a      record;
  cle    text;
  site   text := coalesce(prive.reglage('site'), 'https://www.acceep.group');
  lot    jsonb := '[]'::jsonb;
  n      integer := 0;
  l      text;
  sujet  text;
  corps  text;
  desabo text;
begin
  if not public.a_permission('newsletter') then raise exception 'Accès refusé'; end if;
  select * into c from public.campagnes where id = p_campagne;
  if not found then raise exception 'Campagne introuvable'; end if;
  if c.envoye_at is not null and not p_test then raise exception 'Cette campagne a déjà été envoyée'; end if;
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if cle is null then raise exception 'Clé Resend absente (coffre-fort Vault)'; end if;

  for a in
    select email, langue, jeton from public.abonnes where statut = 'actif' and not p_test
    union all
    select u.email, 'fr', '00000000-0000-0000-0000-000000000000'::uuid from auth.users u where p_test and u.id = auth.uid()
  loop
    l := case when a.langue = 'en' and c.sujet_en is not null and c.contenu_en is not null then 'en' else 'fr' end;
    sujet := case when l = 'en' then c.sujet_en else c.sujet_fr end;
    desabo := site || '/newsletter?lang=' || l || '&desabonner=' || a.jeton;
    corps := prive.paragraphes(case when l = 'en' then c.contenu_en else c.contenu_fr end);
    corps := prive.lignes(corps)
      || '<hr style="border:0;border-top:1px solid #e4e8e2;margin:28px 0 14px">'
      || '<p style="color:#666b70;font-size:12px">'
      || case when l = 'en'
           then 'You receive this email because you subscribed to the ACCEEP Group newsletter. <a href="' || desabo || '" style="color:#0087CD">Unsubscribe</a>'
           else 'Vous recevez cet e-mail car vous êtes abonné(e) à la lettre d''information ACCEEP Group. <a href="' || desabo || '" style="color:#0087CD">Se désabonner</a>' end
      || '</p>';
    lot := lot || jsonb_build_array(jsonb_build_object(
      'from', prive.reglage('expediteur'),
      'to', jsonb_build_array(a.email),
      'subject', case when p_test then '[TEST] ' else '' end || sujet,
      'html', prive.gabarit(prive.esc(sujet), corps,
                case when c.lien is not null and c.lien ~ '^https?://' then prive.esc(coalesce(case when l = 'en' then c.lien_texte_en end, c.lien_texte_fr, 'En savoir plus')) end,
                prive.esc(c.lien)),
      'headers', jsonb_build_object('List-Unsubscribe', '<' || desabo || '>')
    ));
    n := n + 1;
    -- Resend accepte 100 e-mails par appel « batch »
    if jsonb_array_length(lot) = 100 then
      perform net.http_post(url := 'https://api.resend.com/emails/batch',
        headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'), body := lot);
      lot := '[]'::jsonb;
    end if;
  end loop;
  if jsonb_array_length(lot) > 0 then
    perform net.http_post(url := 'https://api.resend.com/emails/batch',
      headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'), body := lot);
  end if;

  if not p_test then
    update public.campagnes set envoye_at = now(), destinataires = n where id = p_campagne;
    insert into public.journal (action, cible, details) values ('newsletter envoyée', c.sujet_fr, jsonb_build_object('destinataires', n));
  end if;
  return n;
end $$;
revoke all on function public.envoyer_newsletter(uuid, boolean) from public, anon;
grant execute on function public.envoyer_newsletter(uuid, boolean) to authenticated;

-- Rendre les nouvelles fonctions visibles immédiatement par le site
notify pgrst, 'reload schema';
