-- ACCEEP Group – Diagnostic des e-mails (ne modifie rien, n'affiche pas la clé)
select 1 as n, 'Expéditeur' as controle, (select valeur from prive.reglages where cle = 'expediteur') as resultat
union all select 2, 'Adresse équipe', (select valeur from prive.reglages where cle = 'equipe')
union all select 3, 'Clé Resend', coalesce((
  select case
    when decrypted_secret like 're_VOTRE%' then 'PROBLÈME : texte d''exemple, pas la vraie clé'
    when decrypted_secret like 're\_%' then 'OK (commence par re_, ' || length(decrypted_secret) || ' caractères)'
    else 'PROBLÈME : ne commence pas par re_' end
  from vault.decrypted_secrets where name = 'resend_api_key' limit 1), 'PROBLÈME : clé absente')
union all select 4, 'Extension pg_net', coalesce((select 'OK version ' || extversion from pg_extension where extname = 'pg_net'), 'PROBLÈME : absente')
union all select 5, 'Déclencheurs e-mails', (select count(*)::text || ' / 3' from pg_trigger where tgname like 'email_%')
union all select 6, 'Abonnés', coalesce((select string_agg(statut || ' : ' || n, ', ') from (select statut, count(*) n from public.abonnes group by statut) s), 'aucun')
union all select 7, 'Envois en attente', (select count(*)::text from net.http_request_queue)
union all select * from (
  select 10 + row_number() over (order by created desc), 'Envoi du ' || to_char(created, 'DD/MM HH24:MI'),
         coalesce(status_code::text, 'sans réponse') || ' – ' || left(coalesce(error_msg, content::text, ''), 200)
  from net._http_response order by created desc limit 8) r
order by 1;
