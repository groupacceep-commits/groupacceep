-- =====================================================================
-- ACCEEP Group – Cartes professionnelles (clients et partenaires)
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS les scripts v2 à v4.
--
--  • Carte format CR80 (85,6 × 54 mm), recto/verso, avec QR code de vérification
--  • Gérée dans le logiciel de gestion (permission « cartes » ; le DG a tous les droits)
--  • Envoi par e-mail (PDF en pièce jointe) et mise à disposition dans l'espace client
--  • Page publique de vérification : /verifier (statut et validité uniquement)
-- =====================================================================

create sequence if not exists public.cartes_seq;

create table if not exists public.cartes (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  numero          text not null unique default ('ACC-' || to_char(now(), 'YY') || '-' || lpad(nextval('public.cartes_seq')::text, 5, '0')),
  user_id         uuid references auth.users (id) on delete set null,
  type            text not null default 'client' check (type in ('client', 'partenaire')),
  prenom          text check (char_length(prenom) <= 80),
  nom             text not null check (char_length(nom) between 1 and 80),
  organisation    text check (char_length(organisation) <= 120),
  fonction        text check (char_length(fonction) <= 80),
  pays            text check (char_length(pays) <= 60),
  telephone       text check (char_length(telephone) <= 40),
  email           text check (char_length(email) <= 200),
  photo           text check (char_length(photo) <= 300),
  emise_le        date not null default current_date,
  expire_le       date not null default (current_date + interval '2 years')::date,
  statut          text not null default 'active' check (statut in ('active', 'suspendue', 'revoquee')),
  visible_client  boolean not null default false,
  jeton           uuid not null unique default gen_random_uuid(),
  created_by      uuid default auth.uid() references auth.users (id) on delete set null
);
drop trigger if exists cartes_maj on public.cartes;
create trigger cartes_maj before update on public.cartes for each row execute function public.maj_horodatage();

alter table public.cartes enable row level security;
revoke all on public.cartes from anon, authenticated;
grant select, insert, update, delete on public.cartes to authenticated;
grant usage on sequence public.cartes_seq to authenticated;
drop policy if exists "cartes : le titulaire voit la sienne" on public.cartes;
create policy "cartes : le titulaire voit la sienne" on public.cartes for select to authenticated
  using ((user_id = auth.uid() and visible_client) or public.a_permission('cartes'));
drop policy if exists "cartes : gestion" on public.cartes;
create policy "cartes : gestion" on public.cartes for all to authenticated
  using (public.a_permission('cartes')) with check (public.a_permission('cartes'));

-- ---------- Photos des cartes (privées) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos-cartes', 'photos-cartes', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "photos cartes : lire" on storage.objects;
create policy "photos cartes : lire" on storage.objects for select to authenticated using (
  bucket_id = 'photos-cartes' and (public.a_permission('cartes') or exists (
    select 1 from public.cartes c where c.photo = name and c.user_id = auth.uid() and c.visible_client)));
drop policy if exists "photos cartes : gérer" on storage.objects;
create policy "photos cartes : gérer" on storage.objects for all to authenticated
  using (bucket_id = 'photos-cartes' and public.a_permission('cartes'))
  with check (bucket_id = 'photos-cartes' and public.a_permission('cartes'));

-- ---------- Vérification publique (QR code) ----------
create or replace function public.verifier_carte(p_jeton uuid)
returns table (numero text, type text, prenom text, nom text, organisation text, statut text, emise_le date, expire_le date)
language sql stable security definer set search_path = public as $$
  select c.numero, c.type, c.prenom, c.nom, c.organisation,
         case when c.statut = 'active' and c.expire_le < current_date then 'expiree' else c.statut end,
         c.emise_le, c.expire_le
  from public.cartes c where c.jeton = p_jeton
$$;
revoke all on function public.verifier_carte(uuid) from public;
grant execute on function public.verifier_carte(uuid) to anon, authenticated;

-- ---------- Envoi de la carte par e-mail (PDF en pièce jointe) ----------
create or replace function public.envoyer_carte(p_carte uuid, p_pdf text) returns boolean
language plpgsql security definer set search_path = public, prive as $$
declare
  c    public.cartes;
  cle  text;
  site text := coalesce(prive.reglage('site'), 'https://www.acceep.group');
  dest text;
begin
  if not public.a_permission('cartes') then raise exception 'Accès refusé'; end if;
  select * into c from public.cartes where id = p_carte;
  if not found then raise exception 'Carte introuvable'; end if;
  dest := coalesce(nullif(c.email, ''), (select email from auth.users where id = c.user_id));
  if dest is null then raise exception 'Aucune adresse e-mail pour cette carte'; end if;
  if char_length(p_pdf) > 7000000 then raise exception 'Fichier trop lourd'; end if;
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if cle is null then raise exception 'Clé Resend absente'; end if;

  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', prive.reglage('expediteur'),
      'to', jsonb_build_array(dest),
      'reply_to', prive.repondre_equipe(),
      'subject', 'Votre carte ' || case when c.type = 'partenaire' then 'partenaire' else 'client' end || ' ACCEEP Group – ' || c.numero,
      'html', prive.gabarit(
        'Votre carte ACCEEP Group',
        '<p>Bonjour ' || prive.esc(coalesce(c.prenom, c.nom)) || ',</p>'
        || '<p>Vous trouverez en pièce jointe votre carte <b>' || case when c.type = 'partenaire' then 'partenaire' else 'client' end
        || '</b> ACCEEP Group n° <b>' || prive.esc(c.numero) || '</b>, valable jusqu''au <b>' || to_char(c.expire_le, 'DD/MM/YYYY') || '</b>.</p>'
        || '<p>Le QR code au verso permet à tout moment de vérifier sa validité.</p>'
        || '<p style="color:#666b70;font-size:13px">Your ACCEEP Group card is attached. The QR code on the back verifies its validity.</p>',
        case when c.user_id is not null then 'Voir ma carte dans mon espace' end,
        site || '/espace#carte'),
      'attachments', jsonb_build_array(jsonb_build_object('filename', 'carte-' || c.numero || '.pdf', 'content', p_pdf))
    ));
  insert into public.journal (action, cible, details) values ('carte envoyée par e-mail', c.numero, jsonb_build_object('a', dest));
  return true;
end $$;
revoke all on function public.envoyer_carte(uuid, text) from public, anon;
grant execute on function public.envoyer_carte(uuid, text) to authenticated;

notify pgrst, 'reload schema';
