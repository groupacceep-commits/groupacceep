-- =====================================================================
-- ACCEEP Group – Espaces clients/partenaires et logiciel de gestion
-- À exécuter UNE FOIS dans Supabase > SQL Editor (après schema.sql).
-- Rôles :  membre (client ou partenaire)  |  admin (avec permissions)  |  dg
-- Permissions admin : contenu, devis, partenariats, ventes, utilisateurs
-- =====================================================================

-- ---------- 1. Profils ----------
create table if not exists public.profils (
  id            uuid primary key references auth.users (id) on delete cascade,
  created_at    timestamptz not null default now(),
  email         text,
  nom           text check (char_length(nom) <= 120),
  prenom        text check (char_length(prenom) <= 120),
  telephone     text check (char_length(telephone) <= 40),
  organisation  text check (char_length(organisation) <= 200),
  pays          text check (char_length(pays) <= 60),
  type_compte   text not null default 'client' check (type_compte in ('client', 'partenaire')),
  role          text not null default 'membre' check (role in ('membre', 'admin', 'dg')),
  permissions   text[] not null default '{}',
  actif         boolean not null default true
);

-- Fonctions de contrôle d'accès (security definer : lisent le profil sans boucle RLS)
create or replace function public.mon_role() returns text
language sql stable security definer set search_path = public as $$
  select case when actif then role else 'membre' end from public.profils where id = auth.uid()
$$;

create or replace function public.est_dg() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mon_role() = 'dg', false)
$$;

create or replace function public.est_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.mon_role() in ('admin', 'dg'), false)
$$;

create or replace function public.a_permission(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select actif and (role = 'dg' or (role = 'admin' and p = any (permissions)))
    from public.profils where id = auth.uid()
  ), false)
$$;

-- Création automatique du profil à l'inscription (rôle toujours « membre »)
create or replace function public.creer_profil() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profils (id, email, nom, prenom, telephone, organisation, pays, type_compte)
  values (
    new.id, new.email,
    left(coalesce(m->>'nom', m->>'family_name', split_part(coalesce(m->>'full_name', m->>'name', ''), ' ', 2)), 120),
    left(coalesce(m->>'prenom', m->>'given_name', split_part(coalesce(m->>'full_name', m->>'name', ''), ' ', 1)), 120),
    left(coalesce(m->>'telephone', new.phone), 40),
    left(m->>'organisation', 200),
    left(m->>'pays', 60),
    case when m->>'type_compte' = 'partenaire' then 'partenaire' else 'client' end
  ) on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists a_l_inscription on auth.users;
create trigger a_l_inscription after insert on auth.users
  for each row execute function public.creer_profil();

-- Un membre ne peut pas s'attribuer un rôle : seul le DG change rôle, permissions et statut
create or replace function public.proteger_profil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() est vide dans le SQL Editor de Supabase : c'est ainsi qu'on nomme le premier DG
  if auth.uid() is not null and not public.est_dg() then
    new.role := old.role;
    new.permissions := old.permissions;
    new.actif := old.actif;
  end if;
  new.id := old.id;
  return new;
end $$;

drop trigger if exists proteger_profil on public.profils;
create trigger proteger_profil before update on public.profils
  for each row execute function public.proteger_profil();

alter table public.profils enable row level security;
drop policy if exists "profil : lire le sien ou staff" on public.profils;
create policy "profil : lire le sien ou staff" on public.profils for select to authenticated
  using (id = auth.uid() or public.est_staff());
drop policy if exists "profil : modifier le sien ou DG" on public.profils;
create policy "profil : modifier le sien ou DG" on public.profils for update to authenticated
  using (id = auth.uid() or public.est_dg()) with check (id = auth.uid() or public.est_dg());
grant select, update on public.profils to authenticated;

-- ---------- 2. Demandes (devis, adhésions, partenariats, questions) ----------
alter table public.demandes add column if not exists user_id uuid references auth.users (id) on delete set null;
alter table public.demandes add column if not exists statut text not null default 'nouvelle';
alter table public.demandes add column if not exists assigne_a uuid references auth.users (id) on delete set null;
alter table public.demandes add column if not exists montant_estime numeric(14, 2);
alter table public.demandes add column if not exists updated_at timestamptz not null default now();
alter table public.demandes drop constraint if exists demandes_statut_check;
alter table public.demandes add constraint demandes_statut_check
  check (statut in ('nouvelle', 'en_etude', 'devis_envoye', 'accepte', 'en_cours', 'termine', 'refuse'));

create or replace function public.maj_horodatage() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists demandes_maj on public.demandes;
create trigger demandes_maj before update on public.demandes for each row execute function public.maj_horodatage();

-- Accès des équipes selon le type de demande
create or replace function public.peut_gerer_demande(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when t in ('adhesion', 'partenariat') then public.a_permission('partenariats')
              else public.a_permission('devis') end
$$;

drop policy if exists "Le site peut envoyer une demande" on public.demandes;
create policy "Le site peut envoyer une demande" on public.demandes for insert to anon
  with check (traite = false and user_id is null and statut = 'nouvelle');
drop policy if exists "membre : envoyer sa demande" on public.demandes;
create policy "membre : envoyer sa demande" on public.demandes for insert to authenticated
  with check (user_id = auth.uid() and traite = false and statut = 'nouvelle');
drop policy if exists "membre : voir ses demandes, staff : selon droits" on public.demandes;
create policy "membre : voir ses demandes, staff : selon droits" on public.demandes for select to authenticated
  using (user_id = auth.uid() or public.peut_gerer_demande(type));
drop policy if exists "staff : traiter les demandes" on public.demandes;
create policy "staff : traiter les demandes" on public.demandes for update to authenticated
  using (public.peut_gerer_demande(type)) with check (public.peut_gerer_demande(type));
drop policy if exists "DG : supprimer" on public.demandes;
create policy "DG : supprimer" on public.demandes for delete to authenticated using (public.est_dg());
grant select, insert, update, delete on public.demandes to authenticated;

-- ---------- 3. Messages sur une demande ----------
create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  demande_id  uuid not null references public.demandes (id) on delete cascade,
  auteur      uuid not null default auth.uid() references auth.users (id) on delete set null,
  auteur_nom  text check (char_length(auteur_nom) <= 120),
  de_staff    boolean not null default false,
  interne     boolean not null default false,
  contenu     text not null check (char_length(contenu) between 1 and 5000)
);
alter table public.messages enable row level security;
drop policy if exists "messages : lire" on public.messages;
create policy "messages : lire" on public.messages for select to authenticated using (
  exists (select 1 from public.demandes d where d.id = demande_id and (
    (d.user_id = auth.uid() and not interne) or public.peut_gerer_demande(d.type))));
drop policy if exists "messages : écrire" on public.messages;
create policy "messages : écrire" on public.messages for insert to authenticated with check (
  auteur = auth.uid() and exists (select 1 from public.demandes d where d.id = demande_id and (
    (d.user_id = auth.uid() and not interne and not de_staff) or public.peut_gerer_demande(d.type))));
grant select, insert on public.messages to authenticated;

-- ---------- 4. Ventes / commandes ----------
create table if not exists public.ventes (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  reference   text not null default ('ACC-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(md5(random()::text), 1, 4))),
  client_id   uuid references auth.users (id) on delete set null,
  client_nom  text not null check (char_length(client_nom) <= 200),
  demande_id  uuid references public.demandes (id) on delete set null,
  produit     text not null check (char_length(produit) <= 300),
  quantite    numeric(12, 2) not null default 1,
  montant     numeric(14, 2) not null default 0,
  devise      text not null default 'USD' check (devise in ('USD', 'EUR', 'XOF', 'CDF')),
  statut      text not null default 'devis' check (statut in ('devis', 'commande', 'payee', 'livree', 'annulee')),
  notes       text check (char_length(notes) <= 5000)
);
drop trigger if exists ventes_maj on public.ventes;
create trigger ventes_maj before update on public.ventes for each row execute function public.maj_horodatage();
alter table public.ventes enable row level security;
drop policy if exists "ventes : client voit les siennes" on public.ventes;
create policy "ventes : client voit les siennes" on public.ventes for select to authenticated
  using (client_id = auth.uid() or public.a_permission('ventes'));
drop policy if exists "ventes : gestion" on public.ventes;
create policy "ventes : gestion" on public.ventes for all to authenticated
  using (public.a_permission('ventes')) with check (public.a_permission('ventes'));
grant select, insert, update, delete on public.ventes to authenticated;

-- ---------- 5. Contenu du site (brouillon puis publication) ----------
create table if not exists public.contenus (
  cle           text primary key check (char_length(cle) <= 120),
  fr            text,
  en            text,
  fr_brouillon  text,
  en_brouillon  text,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null,
  publie_at     timestamptz
);
alter table public.contenus enable row level security;
drop policy if exists "contenu : équipe contenu" on public.contenus;
create policy "contenu : équipe contenu" on public.contenus for all to authenticated
  using (public.a_permission('contenu')) with check (public.a_permission('contenu'));
grant select, insert, update, delete on public.contenus to authenticated;

-- Vue publique : uniquement les textes publiés
create or replace view public.contenus_publics as
  select cle, fr, en from public.contenus where publie_at is not null;
grant select on public.contenus_publics to anon, authenticated;

create or replace function public.publier_contenus() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.a_permission('contenu') then raise exception 'Accès refusé'; end if;
  update public.contenus
     set fr = coalesce(fr_brouillon, fr), en = coalesce(en_brouillon, en),
         fr_brouillon = null, en_brouillon = null, publie_at = now()
   where fr_brouillon is not null or en_brouillon is not null;
  get diagnostics n = row_count;
  insert into public.journal (action, cible, details) values ('publication', 'contenu', jsonb_build_object('textes', n));
  return n;
end $$;
grant execute on function public.publier_contenus() to authenticated;

-- ---------- 6. Journal des actions ----------
create table if not exists public.journal (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  user_id     uuid default auth.uid() references auth.users (id) on delete set null,
  action      text not null check (char_length(action) <= 80),
  cible       text check (char_length(cible) <= 200),
  details     jsonb
);
alter table public.journal enable row level security;
drop policy if exists "journal : DG lit" on public.journal;
create policy "journal : DG lit" on public.journal for select to authenticated using (public.est_dg());
drop policy if exists "journal : staff écrit" on public.journal;
create policy "journal : staff écrit" on public.journal for insert to authenticated
  with check (public.est_staff() and user_id = auth.uid());
grant select, insert on public.journal to authenticated;

-- ---------- 7. Documents (dossiers de partenariat, devis PDF…) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('dossiers', 'dossiers', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "dossiers : lire" on storage.objects;
create policy "dossiers : lire" on storage.objects for select to authenticated using (
  bucket_id = 'dossiers' and exists (select 1 from public.demandes d
    where d.id::text = (storage.foldername(name))[1]
      and (d.user_id = auth.uid() or public.peut_gerer_demande(d.type))));
drop policy if exists "dossiers : déposer" on storage.objects;
create policy "dossiers : déposer" on storage.objects for insert to authenticated with check (
  bucket_id = 'dossiers' and exists (select 1 from public.demandes d
    where d.id::text = (storage.foldername(name))[1]
      and (d.user_id = auth.uid() or public.peut_gerer_demande(d.type))));
drop policy if exists "dossiers : supprimer (staff)" on storage.objects;
create policy "dossiers : supprimer (staff)" on storage.objects for delete to authenticated using (
  bucket_id = 'dossiers' and exists (select 1 from public.demandes d
    where d.id::text = (storage.foldername(name))[1] and public.peut_gerer_demande(d.type)));

-- ---------- 8. Premier DG ----------
-- Après avoir créé votre compte sur le site (connexion.html), exécutez :
--   update public.profils set role = 'dg' where email = 'VOTRE-EMAIL@exemple.com';
