-- =====================================================================
-- ACCEEP Group – Espace membre sans production vidéo
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS le script v9.
--
--  • Clients, particuliers et partenaires ne proposent plus de vidéos :
--    la Vitrine est produite uniquement par l'équipe (département Vitrine).
--  • Les propositions déjà reçues restent visibles dans la gestion.
--  • Le répertoire des contacts n'a besoin d'aucune nouvelle table :
--    il lit les comptes, les demandes et la newsletter selon les droits.
-- =====================================================================

-- Plus aucun envoi de vidéo ni de fichier depuis l'espace membre
drop policy if exists "vitrine : les membres proposent" on public.vitrine;
drop policy if exists "vitrine : le membre retire sa proposition" on public.vitrine;
drop policy if exists "vitrine : le membre voit ses propositions" on public.vitrine;
drop policy if exists "vitrine fichiers : les membres proposent" on storage.objects;

notify pgrst, 'reload schema';

-- ---------- Contrôle ----------
-- Ne doit plus afficher de règle « membre » :
--   select policyname from pg_policies where tablename in ('vitrine', 'objects') and policyname ilike '%membre%';
