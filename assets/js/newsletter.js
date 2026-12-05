/* =========================================================
   ACCEEP Group – Lettre d'information : confirmation et désabonnement
   Liens reçus par e-mail : newsletter.html?confirmer=JETON
                            newsletter.html?desabonner=JETON
   ========================================================= */
(function () {
  "use strict";
  const CFG = window.ACCEEP_CONFIG || {};
  const q = new URLSearchParams(location.search);
  const action = q.get("confirmer") ? "confirmer" : q.get("desabonner") ? "desabonner" : null;
  if (!action) return;
  const jeton = q.get(action);

  const TXT = {
    fr: {
      confirmer: ["Inscription confirmée !", "Merci ! Vous recevrez désormais la lettre d'information ACCEEP."],
      desabonner: ["Vous êtes désabonné(e)", "Vous ne recevrez plus la lettre d'information. Vous pouvez vous réabonner à tout moment."],
      invalide: ["Lien expiré ou invalide", "Ce lien n'est plus valable. Vous pouvez vous abonner à nouveau ci-dessous."]
    },
    en: {
      confirmer: ["Subscription confirmed!", "Thank you! You will now receive the ACCEEP newsletter."],
      desabonner: ["You have unsubscribed", "You will no longer receive the newsletter. You can subscribe again at any time."],
      invalide: ["Expired or invalid link", "This link is no longer valid. You can subscribe again below."]
    }
  };
  let etat = null;
  const show = () => {
    if (!etat) return;
    const l = document.documentElement.lang === "en" ? "en" : "fr";
    const [titre, texte] = TXT[l][etat];
    document.getElementById("newsStateTitle").textContent = titre;
    document.getElementById("newsStateText").textContent = texte;
    const icon = document.getElementById("newsStateIcon");
    icon.innerHTML = etat === "invalide" ? '<i class="fa-solid fa-circle-exclamation"></i>' : etat === "desabonner" ? '<i class="fa-solid fa-envelope-circle-check"></i>' : '<i class="fa-solid fa-circle-check"></i>';
    icon.classList.toggle("is-warn", etat === "invalide");
    document.getElementById("newsState").hidden = false;
    document.getElementById("newsJoin").hidden = etat === "confirmer";
  };
  document.addEventListener("acceep:lang", show);

  fetch(`${CFG.supabaseUrl}/rest/v1/rpc/${action}_newsletter`, {
    method: "POST",
    headers: { apikey: CFG.supabaseAnonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_jeton: jeton })
  })
    .then(r => r.ok ? r.json() : false)
    .then(ok => { etat = ok === true ? action : "invalide"; show(); })
    .catch(() => { etat = "invalide"; show(); });
  // Le jeton ne reste pas dans l'adresse (historique, partage)
  history.replaceState(null, "", location.pathname + (q.get("lang") ? `?lang=${q.get("lang")}` : ""));
})();
