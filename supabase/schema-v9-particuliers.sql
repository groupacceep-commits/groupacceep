-- =====================================================================
-- ACCEEP Group – Nouveau type de compte « Particulier »
-- À exécuter UNE FOIS dans Supabase > SQL Editor, APRÈS le script v8.
--
--  • Comptes : client | particulier | partenaire
--  • Inscription : le choix « Particulier » est enregistré tel quel
--  • Cartes : carte « particulier » possible (et e-mail d'envoi adapté)
-- =====================================================================

-- ---------- 1. Profils ----------
alter table public.profils drop constraint if exists profils_type_compte_check;
alter table public.profils add constraint profils_type_compte_check
  check (type_compte in ('client', 'particulier', 'partenaire'));

-- Création du profil à l'inscription (rôle toujours « membre »)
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
    case when m->>'type_compte' in ('particulier', 'partenaire') then m->>'type_compte' else 'client' end
  ) on conflict (id) do nothing;
  return new;
end $$;

-- ---------- 2. Cartes ----------
alter table public.cartes drop constraint if exists cartes_type_check;
alter table public.cartes add constraint cartes_type_check
  check (type in ('client', 'particulier', 'partenaire'));

-- Envoi de la carte par e-mail : le type (client, particulier, partenaire) est repris tel quel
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
      'subject', 'Votre carte ' || c.type || ' ACCEEP Group – ' || c.numero,
      'html', prive.gabarit(
        'Votre carte ACCEEP Group',
        '<p>Bonjour ' || prive.esc(coalesce(c.prenom, c.nom)) || ',</p>'
        || '<p>Vous trouverez en pièce jointe votre carte <b>' || c.type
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

-- ---------- Contrôle ----------
--   select type_compte, count(*) from public.profils group by 1;
