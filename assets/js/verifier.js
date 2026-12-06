/* =========================================================
   ACCEEP Group – Vérification d'une carte (QR code)
   verifier.html?c=JETON → statut, titulaire, validité
   ========================================================= */
(function () {
  "use strict";
  const CFG = window.ACCEEP_CONFIG || {};
  const jeton = new URLSearchParams(location.search).get("c");
  const T = {
    fr: {
      ok: ["Carte valide", "Cette carte a bien été émise par ACCEEP Group et elle est en cours de validité."],
      expiree: ["Carte expirée", "Cette carte a été émise par ACCEEP Group mais sa date de validité est dépassée."],
      suspendue: ["Carte suspendue", "Cette carte est temporairement suspendue par ACCEEP Group."],
      revoquee: ["Carte révoquée", "Cette carte n'est plus valable."],
      inconnue: ["Carte introuvable", "Ce QR code ne correspond à aucune carte émise par ACCEEP Group."],
      lbl: { numero: "N°", titulaire: "Titulaire", organisation: "Organisation", type: "Type", expire: "Valide jusqu'au" },
      client: "Client", particulier: "Particulier", partenaire: "Partenaire"
    },
    en: {
      ok: ["Valid card", "This card was issued by ACCEEP Group and is currently valid."],
      expiree: ["Expired card", "This card was issued by ACCEEP Group but its validity date has passed."],
      suspendue: ["Suspended card", "This card is temporarily suspended by ACCEEP Group."],
      revoquee: ["Revoked card", "This card is no longer valid."],
      inconnue: ["Card not found", "This QR code does not match any card issued by ACCEEP Group."],
      lbl: { numero: "No.", titulaire: "Holder", organisation: "Organization", type: "Type", expire: "Valid until" },
      client: "Client", particulier: "Individual", partenaire: "Partner"
    }
  };
  let res = null, etat = null;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function show() {
    if (!etat) return;
    const l = document.documentElement.lang === "en" ? "en" : "fr";
    const t = T[l];
    const [titre, texte] = t[etat === "active" ? "ok" : etat];
    document.getElementById("vTitle").textContent = titre;
    document.getElementById("vText").textContent = texte;
    const good = etat === "active";
    const icon = document.getElementById("vIcon");
    icon.innerHTML = `<i class="fa-solid ${good ? "fa-circle-check" : etat === "inconnue" ? "fa-circle-question" : "fa-circle-xmark"}"></i>`;
    icon.className = "news-card__icon" + (good ? "" : " is-warn");
    document.getElementById("verif").classList.toggle("verif--bad", !good);
    const dl = document.getElementById("vInfo");
    if (res) {
      const date = new Date(res.expire_le + "T00:00:00").toLocaleDateString(l === "en" ? "en-US" : "fr-FR", { day: "2-digit", month: "long", year: "numeric" });
      dl.innerHTML = [
        [t.lbl.numero, res.numero], [t.lbl.titulaire, [res.prenom, res.nom].filter(Boolean).join(" ")],
        [t.lbl.organisation, res.organisation], [t.lbl.type, t[res.type]], [t.lbl.expire, date]
      ].filter(([, v]) => v).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
      dl.hidden = false;
    }
  }
  document.addEventListener("acceep:lang", show);

  if (!jeton || !/^[0-9a-f-]{36}$/i.test(jeton)) { etat = "inconnue"; show(); return; }
  fetch(`${CFG.supabaseUrl}/rest/v1/rpc/verifier_carte`, {
    method: "POST",
    headers: { apikey: CFG.supabaseAnonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ p_jeton: jeton })
  })
    .then(r => r.ok ? r.json() : [])
    .then(rows => { res = (rows || [])[0] || null; etat = res ? res.statut : "inconnue"; show(); })
    .catch(() => { etat = "inconnue"; show(); });
})();
