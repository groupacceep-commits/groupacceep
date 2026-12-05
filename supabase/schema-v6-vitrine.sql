-- =====================================================================
-- ACCEEP Group – Vitrine vidéo (publicités animées, réalisations, machines)
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS les scripts v2 à v5.
--
--  • Page publique /vitrine : vidéos publiées, visibles par tous
--  • Trois sortes de vidéos :
--      motion  = publicité animée fabriquée par le site (textes + images, FR/EN)
--      video   = fichier vidéo envoyé (MP4/WebM, 50 Mo max.)
--      youtube = lien YouTube
--  • Gérée dans le logiciel de gestion (permission « vitrine » ; le DG a tous les droits)
-- =====================================================================

create table if not exists public.vitrine (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  type            text not null default 'motion' check (type in ('motion', 'video', 'youtube')),
  categorie       text not null default 'projets' check (char_length(categorie) <= 40),
  titre_fr        text not null check (char_length(titre_fr) between 1 and 200),
  titre_en        text check (char_length(titre_en) <= 200),
  description_fr  text check (char_length(description_fr) <= 1000),
  description_en  text check (char_length(description_en) <= 1000),
  spec            jsonb not null default '{}'::jsonb,
  video_url       text check (char_length(video_url) <= 600),
  poster          text check (char_length(poster) <= 600),
  format          text not null default '16:9' check (format in ('16:9', '9:16', '1:1')),
  publie          boolean not null default false,
  vedette         boolean not null default false,
  ordre           integer not null default 0,
  vues            integer not null default 0,
  created_by      uuid default auth.uid() references auth.users (id) on delete set null
);
drop trigger if exists vitrine_maj on public.vitrine;
create trigger vitrine_maj before update on public.vitrine for each row execute function public.maj_horodatage();
create index if not exists vitrine_publie_idx on public.vitrine (publie, ordre, created_at desc);

alter table public.vitrine enable row level security;
revoke all on public.vitrine from anon, authenticated;
grant select on public.vitrine to anon;
grant select, insert, update, delete on public.vitrine to authenticated;

drop policy if exists "vitrine : lecture publique" on public.vitrine;
create policy "vitrine : lecture publique" on public.vitrine for select to anon, authenticated
  using (publie or public.a_permission('vitrine'));
drop policy if exists "vitrine : gestion" on public.vitrine;
create policy "vitrine : gestion" on public.vitrine for all to authenticated
  using (public.a_permission('vitrine')) with check (public.a_permission('vitrine'));

-- Compteur de vues (public, sans pouvoir modifier autre chose)
create or replace function public.vitrine_vue(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.vitrine set vues = vues + 1 where id = p_id and publie;
$$;
revoke all on function public.vitrine_vue(uuid) from public;
grant execute on function public.vitrine_vue(uuid) to anon, authenticated;

-- ---------- Fichiers de la vitrine (images et vidéos, publics) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vitrine', 'vitrine', true, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "vitrine fichiers : gérer" on storage.objects;
create policy "vitrine fichiers : gérer" on storage.objects for all to authenticated
  using (bucket_id = 'vitrine' and public.a_permission('vitrine'))
  with check (bucket_id = 'vitrine' and public.a_permission('vitrine'));

notify pgrst, 'reload schema';
