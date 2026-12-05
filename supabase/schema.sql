-- ACCEEP Group – table des demandes envoyées depuis le site.
-- À exécuter une fois dans Supabase > SQL Editor.

create table if not exists public.demandes (
  id               uuid primary key default gen_random_uuid(),
  created_at       timestamptz not null default now(),
  type             text not null check (type in ('projet', 'adhesion', 'partenariat', 'message', 'devis-rapide')),
  nom              text not null check (char_length(nom) between 2 and 120),
  prenom           text not null check (char_length(prenom) between 2 and 120),
  email            text check (char_length(email) <= 200),
  telephone        text not null check (char_length(telephone) <= 40),
  pays             text check (char_length(pays) <= 60),
  domaine          text check (char_length(domaine) <= 60),
  puissance        text check (char_length(puissance) <= 40),
  sites            text check (char_length(sites) <= 300),
  delai            text check (char_length(delai) <= 60),
  organisation     text check (char_length(organisation) <= 200),
  type_organisation text check (char_length(type_organisation) <= 80),
  site_web         text check (char_length(site_web) <= 300),
  sujet            text check (char_length(sujet) <= 200),
  message          text check (char_length(message) <= 5000),
  langue           text check (langue in ('fr', 'en')),
  traite           boolean not null default false
);

-- Sécurité : le site (rôle anon) peut seulement AJOUTER une demande.
-- Il ne peut ni lire, ni modifier, ni supprimer. Lecture : tableau de bord Supabase.
alter table public.demandes enable row level security;

-- Accès à l'API : le site obtient uniquement le droit d'insertion.
revoke all on public.demandes from anon, authenticated;
grant insert on public.demandes to anon;

drop policy if exists "Le site peut envoyer une demande" on public.demandes;
create policy "Le site peut envoyer une demande"
  on public.demandes for insert
  to anon
  with check (traite = false);
