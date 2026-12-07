-- =====================================================================
-- ACCEEP Group – Sécurisation des rôles : la gestion est réservée au DG
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS les scripts v2 à v7.
--
--  • Le rôle « Directeur Général » est verrouillé sur UNE adresse e-mail
--    (réglage « directeur ») : aucun autre compte ne peut le recevoir,
--    même en modifiant la base depuis le site.
--  • Le DG a toujours tous les droits ; il ne peut pas être rétrogradé.
--  • Tout nouvel inscrit est « membre » : il ne voit que son espace.
--  • Les administrateurs n'ont que les départements (rubriques) que le DG
--    leur ouvre, et ne voient les comptes clients que si leur département
--    en a besoin (utilisateurs, cartes, ventes, ou demandes qu'ils traitent).
--  • Remise à zéro : tous les comptes autres que le DG redeviennent
--    « membre » ; le DG réattribue ensuite les rôles depuis
--    Gestion > Comptes & accès.
-- =====================================================================

-- ---------- 1. Adresse du Directeur Général ----------
insert into prive.reglages (cle, valeur) values ('directeur', 'groupacceep@gmail.com')
on conflict (cle) do update set valeur = excluded.valeur;
-- Pour changer de directeur plus tard :
--   update prive.reglages set valeur = 'nouvelle-adresse@exemple.com' where cle = 'directeur';
--   update public.profils set role = role;   -- recalcule les rôles

-- Vrai si le compte est celui du directeur (adresse confirmée, comparée sans casse)
create or replace function public.est_directeur(uid uuid default auth.uid()) returns boolean
language sql stable security definer set search_path = public, prive as $$
  select coalesce((
    select u.email_confirmed_at is not null
       and lower(trim(u.email)) = lower(trim(prive.reglage('directeur')))
    from auth.users u where u.id = uid
  ), false)
$$;
revoke all on function public.est_directeur(uuid) from public, anon;
grant execute on function public.est_directeur(uuid) to authenticated;

-- ---------- 2. Fonctions de contrôle d'accès (remplacent celles de la v2) ----------
-- Rôle effectif : « dg » uniquement pour le directeur, quoi qu'indique la table
create or replace function public.mon_role() returns text
language sql stable security definer set search_path = public as $$
  select case
    when public.est_directeur() then 'dg'
    else coalesce((select case when actif and role = 'admin' then 'admin' else 'membre' end
                   from public.profils where id = auth.uid()), 'membre')
  end
$$;

create or replace function public.est_dg() returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_directeur()
$$;

create or replace function public.est_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.mon_role() in ('admin', 'dg')
$$;

create or replace function public.a_permission(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.est_directeur() or coalesce((
    select actif and role = 'admin' and p = any (permissions)
    from public.profils where id = auth.uid()
  ), false)
$$;

grant execute on function public.mon_role() to authenticated;

-- ---------- 3. Protection des profils ----------
create or replace function public.proteger_profil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    -- Seul le DG change le rôle, les départements et le statut d'un compte ;
    -- l'adresse e-mail suit celle du compte de connexion
    -- (auth.uid() est vide dans le SQL Editor de Supabase)
    if auth.uid() is not null and not public.est_dg() then
      new.role := old.role;
      new.permissions := old.permissions;
      new.actif := old.actif;
      new.email := old.email;
    end if;
    new.id := old.id;
  end if;

  -- Le rôle de DG est réservé au compte du directeur, qui ne peut pas être rétrogradé
  if public.est_directeur(new.id) then
    new.role := 'dg';
    new.actif := true;
  elsif new.role = 'dg' then
    new.role := 'membre';
  end if;
  -- Les départements ne concernent que les administrateurs
  if new.role <> 'admin' then new.permissions := '{}'; end if;
  return new;
end $$;

drop trigger if exists proteger_profil on public.profils;
create trigger proteger_profil before insert or update on public.profils
  for each row execute function public.proteger_profil();

-- Lecture des comptes : chacun le sien ; l'équipe selon son département
create or replace function public.peut_voir_profil(pid uuid, prole text) returns boolean
language sql stable security definer set search_path = public as $$
  select pid = auth.uid()
      or public.a_permission('utilisateurs')
      or public.a_permission('cartes')
      or public.a_permission('ventes')
      or (public.est_staff() and prole <> 'membre')
      or exists (select 1 from public.demandes d
                 where d.user_id = pid and public.peut_gerer_demande(d.type))
$$;

drop policy if exists "profil : lire le sien ou staff" on public.profils;
drop policy if exists "profil : lire le sien ou selon département" on public.profils;
create policy "profil : lire le sien ou selon département" on public.profils for select to authenticated
  using (public.peut_voir_profil(id, role));

-- ---------- 4. Remise à zéro des accès ----------
-- Tous les comptes redeviennent « membre », sauf le directeur (DG).
update public.profils
   set role = 'membre', permissions = '{}'
 where role <> 'membre' and not public.est_directeur(id);
-- Recalcule chaque profil (le directeur passe « dg » et actif)
update public.profils set role = role;

insert into public.journal (action, cible, details)
values ('sécurisation des rôles', 'profils', jsonb_build_object('directeur', prive.reglage('directeur')));

notify pgrst, 'reload schema';

-- ---------- Contrôle ----------
-- Doit afficher une seule ligne : le directeur, rôle « dg ».
--   select email, role, permissions, actif from public.profils where role <> 'membre';
