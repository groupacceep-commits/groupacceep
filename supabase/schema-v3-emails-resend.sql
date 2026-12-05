-- =====================================================================
-- ACCEEP Group – E-mails automatiques avec Resend
-- À exécuter UNE FOIS dans Supabase > SQL Editor (après schema-v2-espaces.sql).
--
-- Envoie :
--   • à l'équipe : chaque nouvelle demande et chaque message d'un client ;
--   • au client  : l'accusé de réception, les réponses de l'équipe et
--                  les changements d'étape importants (devis envoyé, accepté…).
--
-- La clé Resend n'est JAMAIS écrite ici : elle est rangée dans le coffre-fort
-- chiffré de Supabase (Vault) par une commande séparée (voir la fin du fichier).
-- =====================================================================

create extension if not exists pg_net with schema extensions;

-- Schéma privé : invisible depuis le site (l'API publique ne l'expose pas)
create schema if not exists prive;
revoke all on schema prive from public, anon, authenticated;

-- ---------- Réglages ----------
create table if not exists prive.reglages (cle text primary key, valeur text);
insert into prive.reglages (cle, valeur) values
  ('expediteur', 'ACCEEP Group <notifications@acceep.group>'),
  ('equipe',     'VOTRE-EMAIL@exemple.com'),   -- adresses de l'équipe, séparées par des virgules
  ('site',       'https://www.acceep.group')
on conflict (cle) do nothing;

create or replace function prive.reglage(k text) returns text
language sql stable as $$ select valeur from prive.reglages where cle = k $$;

create or replace function prive.esc(t text) returns text
language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- ---------- Mise en page des e-mails (charte ACCEEP, sans dégradé) ----------
create or replace function prive.gabarit(titre text, corps text, bouton text default null, lien text default null) returns text
language sql immutable as $$
select
  '<!DOCTYPE html><html><body style="margin:0;background:#f5f8f2;font-family:Arial,Helvetica,sans-serif;color:#2b2b2b">'
  || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f8f2;padding:24px 0"><tr><td align="center">'
  || '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden">'
  || '<tr><td style="padding:22px 28px;border-bottom:4px solid #62A73B;background:#ffffff">'
  || '<img src="https://www.acceep.group/assets/img/logo-acceep-300.png" width="110" alt="ACCEEP Group" style="display:block;border:0"></td></tr>'
  || '<tr><td style="padding:28px;font-size:15px;line-height:1.6">'
  || '<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#002B4F">' || titre || '</h1>' || corps
  || case when bouton is not null then
       '<p style="margin:28px 0 0"><a href="' || lien || '" style="display:inline-block;background:#62A73B;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:999px">' || bouton || '</a></p>'
     else '' end
  || '</td></tr>'
  || '<tr><td style="background:#002B4F;color:#ffffff;padding:18px 28px;font-size:12px;line-height:1.6">'
  || 'ACCEEP Group – American Consortium for Clean Electrical Energy Production<br>'
  || 'Fremont (USA) · Lubumbashi (RDC) · Lomé (Togo) · <a href="https://www.acceep.group" style="color:#F7941D">acceep.group</a></td></tr>'
  || '</table></td></tr></table></body></html>'
$$;

create or replace function prive.bloc_message(t text) returns text
language sql immutable as $$
  select '<div style="background:#f5f8f2;border-left:4px solid #0087CD;padding:14px 16px;border-radius:8px;white-space:pre-wrap;margin:16px 0">' || prive.esc(t) || '</div>'
$$;

create or replace function prive.libelle_type(t text, l text) returns text
language sql immutable as $$
  select case t
    when 'projet'       then case when l = 'en' then 'Project quote' else 'Devis projet' end
    when 'devis-rapide' then case when l = 'en' then 'Quick quote'   else 'Devis rapide' end
    when 'adhesion'     then case when l = 'en' then 'Membership'    else 'Adhésion' end
    when 'partenariat'  then case when l = 'en' then 'Partnership'   else 'Partenariat' end
    else 'Question' end
$$;

create or replace function prive.libelle_statut(s text, l text) returns text
language sql immutable as $$
  select case s
    when 'nouvelle'     then case when l = 'en' then 'Received'     else 'Reçue' end
    when 'en_etude'     then case when l = 'en' then 'Under review' else 'En étude' end
    when 'devis_envoye' then case when l = 'en' then 'Quote sent'   else 'Devis envoyé' end
    when 'accepte'      then case when l = 'en' then 'Accepted'     else 'Acceptée' end
    when 'en_cours'     then case when l = 'en' then 'In progress'  else 'En cours' end
    when 'termine'      then case when l = 'en' then 'Completed'    else 'Terminée' end
    when 'refuse'       then case when l = 'en' then 'Declined'     else 'Refusée' end
    else s end
$$;

-- ---------- Envoi via l'API Resend ----------
create or replace function prive.envoyer(dest text[], sujet text, html text, repondre_a text default null) returns void
language plpgsql security definer set search_path = prive, public as $$
declare
  cle text;
  liste text[];
begin
  select decrypted_secret into cle from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  select array_agg(distinct lower(trim(x))) into liste
    from unnest(dest) as x where trim(x) ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';
  if cle is null or liste is null then return; end if;
  perform net.http_post(
    url     := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || cle, 'Content-Type', 'application/json'),
    body    := jsonb_build_object('from', prive.reglage('expediteur'), 'to', to_jsonb(liste), 'subject', left(sujet, 250), 'html', html)
               || case when repondre_a is not null and repondre_a <> '' then jsonb_build_object('reply_to', repondre_a) else '{}'::jsonb end
  );
end $$;
revoke all on function prive.envoyer(text[], text, text, text) from public, anon, authenticated;

create or replace function prive.equipe() returns text[]
language sql stable as $$ select string_to_array(coalesce(prive.reglage('equipe'), ''), ',') $$;
create or replace function prive.repondre_equipe() returns text
language sql stable as $$ select trim((prive.equipe())[1]) $$;

-- ---------- 1. Nouvelle demande ----------
create or replace function prive.notifier_demande() returns trigger
language plpgsql security definer set search_path = prive, public as $$
declare
  site   text := coalesce(prive.reglage('site'), 'https://www.acceep.group');
  l      text := case when new.langue = 'en' then 'en' else 'fr' end;
  qui    text := trim(coalesce(new.prenom, '') || ' ' || coalesce(new.nom, ''));
  lignes text := '';
  r      record;
  recents int;
begin
  -- a) Équipe
  for r in
    select k, v from (values
      (1, 'Type', prive.libelle_type(new.type, 'fr')), (2, 'Nom', qui), (3, 'E-mail', new.email), (4, 'Téléphone', new.telephone),
      (5, 'Pays', new.pays), (6, 'Organisation', new.organisation), (7, 'Type d''organisation', new.type_organisation),
      (8, 'Site web', new.site_web), (9, 'Domaine', new.domaine), (10, 'Puissance', new.puissance), (11, 'Sites', new.sites),
      (12, 'Délai', new.delai), (13, 'Sujet', new.sujet), (14, 'Langue', new.langue),
      (15, 'Compte client', case when new.user_id is not null then 'Oui' else 'Non (formulaire public)' end)
    ) as t(o, k, v) where v is not null and v <> '' order by o
  loop
    lignes := lignes || '<tr><td style="padding:5px 14px 5px 0;color:#666b70;white-space:nowrap;vertical-align:top">' || r.k
                     || '</td><td style="padding:5px 0">' || prive.esc(r.v) || '</td></tr>';
  end loop;

  perform prive.envoyer(
    prive.equipe(),
    '[ACCEEP] ' || prive.libelle_type(new.type, 'fr') || ' – ' || coalesce(nullif(qui, ''), new.email, 'nouveau contact'),
    prive.gabarit('Nouvelle demande reçue',
      '<table role="presentation" cellpadding="0" cellspacing="0" style="font-size:14px">' || lignes || '</table>'
      || case when new.message is not null and new.message <> '' then prive.bloc_message(new.message) else '' end,
      'Ouvrir dans le logiciel de gestion',
      site || '/admin#' || case when new.type in ('adhesion', 'partenariat') then 'partenariats' else 'devis' end),
    new.email);

  -- b) Accusé de réception (au plus 3 par heure et par adresse, contre les abus)
  if new.email is not null then
    select count(*) into recents from public.demandes
      where lower(email) = lower(new.email) and created_at > now() - interval '1 hour';
    if recents <= 3 then
      perform prive.envoyer(
        array[new.email],
        case when l = 'en' then 'We have received your request – ACCEEP Group' else 'Nous avons bien reçu votre demande – ACCEEP Group' end,
        prive.gabarit(
          case when l = 'en' then 'Thank you ' else 'Merci ' end || prive.esc(coalesce(new.prenom, '')) || ' !',
          case when l = 'en' then
            '<p>Your request <b>« ' || prive.libelle_type(new.type, 'en') || ' »</b> has been sent to ACCEEP Group. A member of our team will get back to you as soon as possible.</p>'
            || case when new.user_id is null then '<p>Create your free client area to follow its progress, talk with our engineers and share your documents.</p>' else '<p>You can follow its progress at any time in your client area.</p>' end
          else
            '<p>Votre demande <b>« ' || prive.libelle_type(new.type, 'fr') || ' »</b> a bien été transmise à ACCEEP Group. Un membre de notre équipe vous répondra dans les meilleurs délais.</p>'
            || case when new.user_id is null then '<p>Créez votre espace client gratuit pour suivre son avancement, échanger avec nos ingénieurs et partager vos documents.</p>' else '<p>Vous pouvez suivre son avancement à tout moment dans votre espace client.</p>' end
          end,
          case when new.user_id is null
            then case when l = 'en' then 'Create my client area' else 'Créer mon espace client' end
            else case when l = 'en' then 'Track my request' else 'Suivre ma demande' end end,
          case when new.user_id is null then site || '/connexion?mode=inscription&lang=' || l else site || '/espace?lang=' || l || '#demandes' end),
        prive.repondre_equipe());
    end if;
  end if;
  return new;
exception when others then
  raise warning 'notifier_demande : %', sqlerrm;
  return new;
end $$;

drop trigger if exists email_nouvelle_demande on public.demandes;
create trigger email_nouvelle_demande after insert on public.demandes
  for each row execute function prive.notifier_demande();

-- ---------- 2. Étape importante d'une demande ----------
create or replace function prive.notifier_statut() returns trigger
language plpgsql security definer set search_path = prive, public as $$
declare
  site text := coalesce(prive.reglage('site'), 'https://www.acceep.group');
  l    text := case when new.langue = 'en' then 'en' else 'fr' end;
  dest text;
  et   text;
begin
  if new.statut is not distinct from old.statut
     or new.statut not in ('devis_envoye', 'accepte', 'en_cours', 'termine', 'refuse') then
    return new;
  end if;
  dest := coalesce((select email from auth.users where id = new.user_id), new.email);
  if dest is null then return new; end if;
  et := prive.libelle_statut(new.statut, l);
  perform prive.envoyer(
    array[dest],
    case when l = 'en' then 'Your request: ' || et || ' – ACCEEP Group' else 'Votre demande : ' || et || ' – ACCEEP Group' end,
    prive.gabarit(
      case when l = 'en' then 'Your request has moved forward' else 'Votre demande avance' end,
      case when l = 'en'
        then '<p>Hello ' || prive.esc(coalesce(new.prenom, '')) || ',</p><p>Your request <b>« ' || prive.esc(coalesce(new.sujet, prive.libelle_type(new.type, 'en'))) || ' »</b> is now: <b style="color:#002B4F">' || et || '</b>.</p>'
        else '<p>Bonjour ' || prive.esc(coalesce(new.prenom, '')) || ',</p><p>Votre demande <b>« ' || prive.esc(coalesce(new.sujet, prive.libelle_type(new.type, 'fr'))) || ' »</b> est maintenant : <b style="color:#002B4F">' || et || '</b>.</p>'
      end
      || case when new.user_id is null then '' else
           case when l = 'en' then '<p>Details, messages and documents are available in your client area.</p>' else '<p>Le détail, les messages et les documents sont disponibles dans votre espace client.</p>' end
         end,
      case when new.user_id is null then null else case when l = 'en' then 'Open my client area' else 'Ouvrir mon espace' end end,
      site || '/espace?lang=' || l || '#demandes'),
    prive.repondre_equipe());
  return new;
exception when others then
  raise warning 'notifier_statut : %', sqlerrm;
  return new;
end $$;

drop trigger if exists email_statut_demande on public.demandes;
create trigger email_statut_demande after update of statut on public.demandes
  for each row execute function prive.notifier_statut();

-- ---------- 3. Messages ----------
create or replace function prive.notifier_message() returns trigger
language plpgsql security definer set search_path = prive, public as $$
declare
  site text := coalesce(prive.reglage('site'), 'https://www.acceep.group');
  d    public.demandes;
  l    text;
  dest text;
begin
  select * into d from public.demandes where id = new.demande_id;
  if not found then return new; end if;
  l := case when d.langue = 'en' then 'en' else 'fr' end;

  if new.de_staff and not new.interne then
    -- Réponse de l'équipe → client
    dest := coalesce((select email from auth.users where id = d.user_id), d.email);
    perform prive.envoyer(
      array[dest],
      case when l = 'en' then 'New reply from ACCEEP Group' else 'Nouvelle réponse d''ACCEEP Group' end,
      prive.gabarit(
        case when l = 'en' then 'You have a new message' else 'Vous avez un nouveau message' end,
        case when l = 'en'
          then '<p>Our team replied about your request <b>« ' || prive.esc(coalesce(d.sujet, prive.libelle_type(d.type, 'en'))) || ' »</b>:</p>'
          else '<p>Notre équipe a répondu au sujet de votre demande <b>« ' || prive.esc(coalesce(d.sujet, prive.libelle_type(d.type, 'fr'))) || ' »</b> :</p>' end
        || prive.bloc_message(new.contenu)
        || '<p style="color:#666b70;font-size:13px">— ' || prive.esc(coalesce(new.auteur_nom, 'ACCEEP')) || '</p>',
        case when l = 'en' then 'Reply in my client area' else 'Répondre dans mon espace' end,
        site || '/espace?lang=' || l || '#demandes'),
      prive.repondre_equipe());
  elsif not new.de_staff then
    -- Message d'un client → équipe
    perform prive.envoyer(
      prive.equipe(),
      '[ACCEEP] Message de ' || coalesce(nullif(new.auteur_nom, ''), 'un client') || ' – ' || coalesce(d.sujet, prive.libelle_type(d.type, 'fr')),
      prive.gabarit('Nouveau message d''un client',
        '<p><b>' || prive.esc(coalesce(new.auteur_nom, 'Client')) || '</b> a écrit au sujet de « ' || prive.esc(coalesce(d.sujet, prive.libelle_type(d.type, 'fr'))) || ' » :</p>'
        || prive.bloc_message(new.contenu),
        'Répondre dans le logiciel de gestion',
        site || '/admin#' || case when d.type in ('adhesion', 'partenariat') then 'partenariats' else 'devis' end),
      null);
  end if;
  return new;
exception when others then
  raise warning 'notifier_message : %', sqlerrm;
  return new;
end $$;

drop trigger if exists email_nouveau_message on public.messages;
create trigger email_nouveau_message after insert on public.messages
  for each row execute function prive.notifier_message();

-- =====================================================================
-- ÉTAPE SÉPARÉE (ne pas enregistrer dans un fichier) :
-- dans une NOUVELLE requête du SQL Editor, collez votre clé Resend à la place
-- de re_VOTRE_CLE puis cliquez sur Run :
--
--   select vault.create_secret('re_VOTRE_CLE', 'resend_api_key');
--
-- Pour changer de clé plus tard :
--   select vault.update_secret((select id from vault.secrets where name = 'resend_api_key'), 're_NOUVELLE_CLE');
--
-- Pour changer les adresses de l'équipe (séparées par des virgules) :
--   update prive.reglages set valeur = 'dg@acceep.group,devis@acceep.group' where cle = 'equipe';
-- =====================================================================
