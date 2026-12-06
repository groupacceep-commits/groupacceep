/* =========================================================
   ACCEEP Group – Espace client / partenaire
   ========================================================= */
import { sb, $, $$, esc, lang, profil, estStaff, fmtDate, fmtDateTime, fmtMoney, STATUTS, TYPES, VENTE_STATUTS, badge, toast, listerDocuments, deposerDocument, lienDocument } from "./supa.js";

const M = {
  fr: {
    client: "Compte client", particulier: "Compte particulier", partenaire: "Compte partenaire", staff: "Équipe ACCEEP", none: "Aucune demande pour le moment.",
    noneCta: "Faire une première demande", noOrders: "Aucune commande pour le moment.", progress: "Avancement",
    messages: "Échanges avec ACCEEP", noMsg: "Aucun message. Posez votre question ci-dessous.", write: "Votre message…",
    send: "Envoyer", docs: "Documents", noDocs: "Aucun document.", upload: "Ajouter un document", you: "Vous", acceep: "ACCEEP",
    sent: "Demande envoyée ! Notre équipe vous répond rapidement.", saved: "Profil enregistré.", passSaved: "Mot de passe modifié.",
    required: "Champ obligatoire.", tel: "Numéro invalide (avec indicatif, ex. +228…).", pass: "8 caractères minimum.",
    error: "Une erreur est survenue. Réessayez.", uploaded: "Document ajouté.", tooBig: "Fichier trop lourd (20 Mo max.).",
    declined: "Cette demande n'a pas pu aboutir. Écrivez-nous pour en savoir plus.", ref: "Réf.", qty: "Qté", estimate: "Montant estimé",
    steps: ["Reçue", "En étude", "Devis", "Acceptée", "En cours", "Terminée"]
  },
  en: {
    client: "Client account", particulier: "Individual account", partenaire: "Partner account", staff: "ACCEEP team", none: "No requests yet.",
    noneCta: "Make your first request", noOrders: "No orders yet.", progress: "Progress",
    messages: "Messages with ACCEEP", noMsg: "No messages yet. Ask your question below.", write: "Your message…",
    send: "Send", docs: "Documents", noDocs: "No documents.", upload: "Add a document", you: "You", acceep: "ACCEEP",
    sent: "Request sent! Our team will reply shortly.", saved: "Profile saved.", passSaved: "Password changed.",
    required: "Required field.", tel: "Invalid number (with country code, e.g. +1…).", pass: "At least 8 characters.",
    error: "Something went wrong. Please try again.", uploaded: "Document added.", tooBig: "File too large (20 MB max).",
    declined: "This request could not proceed. Write to us to learn more.", ref: "Ref.", qty: "Qty", estimate: "Estimated amount",
    steps: ["Received", "Under review", "Quote", "Accepted", "In progress", "Completed"]
  }
};
const t = k => M[lang()][k];
const FLOW = ["nouvelle", "en_etude", "devis_envoye", "accepte", "en_cours", "termine"];

let me = null, user = null, demandes = [], ventes = [], current = null;

/* ---------- Accès ---------- */
const { data: { session } } = await sb.auth.getSession();
if (!session) { location.replace(`connexion.html?lang=${lang()}`); await new Promise(() => {}); }
user = session.user;
me = await profil();
$("#appLoading").remove();
$("#app").hidden = false;

/* ---------- Navigation interne ---------- */
function route() {
  const v = (location.hash || "#accueil").slice(1);
  const name = $$(".view").some(s => s.dataset.view === v) ? v : "accueil";
  $$(".view").forEach(s => { s.hidden = s.dataset.view !== name; });
  $$(".app__nav a[data-view]").forEach(a => a.classList.toggle("is-current", a.dataset.view === name));
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", route);

/* ---------- Identité ---------- */
function renderUser() {
  const name = [me?.prenom, me?.nom].filter(Boolean).join(" ") || user.email || user.phone || "";
  $("#uName").textContent = name;
  $("#helloName").textContent = me?.prenom || "";
  $("#uAvatar").textContent = (me?.prenom || name || "A").charAt(0).toUpperCase();
  $("#uType").textContent = estStaff(me) ? t("staff") : t(me?.type_compte || "client");
  $("#toAdmin").hidden = !estStaff(me);
  $("#profileBanner").hidden = !!(me?.nom && me?.telephone && me?.pays);
  $("#pEmail").textContent = user.email || user.phone || "";
  if (me) {
    $("#pNom").value = me.nom || ""; $("#pPrenom").value = me.prenom || ""; $("#pTel").value = me.telephone || "";
    $("#pOrg").value = me.organisation || ""; $("#pPays").value = me.pays || ""; $("#pType").value = me.type_compte || "client";
  }
}

/* ---------- Données ---------- */
async function load() {
  const [d, v] = await Promise.all([
    sb.from("demandes").select("*").eq("user_id", user.id).order("created_at", { ascending: false }),
    sb.from("ventes").select("*").eq("client_id", user.id).order("created_at", { ascending: false })
  ]);
  demandes = d.data || [];
  ventes = v.data || [];
  render();
}

const title = d => d.sujet || (d.domaine && window.ACCEEP_I18N.js[lang()].services[d.domaine]?.titre) || TYPES[d.type]?.[lang()] || d.type;
const row = d => `
  <button type="button" class="req" data-id="${d.id}">
    <span class="req__icon"><i class="fa-solid ${TYPES[d.type]?.i || "fa-file"}"></i></span>
    <span class="req__main"><b>${esc(title(d))}</b><small>${esc(TYPES[d.type]?.[lang()] || d.type)} · ${fmtDate(d.created_at)}</small></span>
    ${badge(STATUTS, d.statut)}
  </button>`;
const emptyReq = () => `<div class="empty"><i class="fa-regular fa-folder-open"></i><p>${t("none")}</p><a href="#nouvelle" class="btn btn--green btn--sm">${t("noneCta")}</a></div>`;

function render() {
  const open = demandes.filter(d => !["termine", "refuse"].includes(d.statut));
  $("#kOpen").textContent = open.length;
  $("#kQuote").textContent = demandes.filter(d => ["devis_envoye", "accepte", "en_cours", "termine"].includes(d.statut)).length;
  $("#kDone").textContent = demandes.filter(d => d.statut === "termine").length;
  $("#kOrders").textContent = ventes.length;
  $("#cntReq").textContent = open.length || "";
  $("#latestList").innerHTML = demandes.length ? demandes.slice(0, 4).map(row).join("") : emptyReq();
  $("#reqList").innerHTML = demandes.length ? demandes.map(row).join("") : emptyReq();
  $$(".req").forEach(b => b.addEventListener("click", () => { location.hash = "#demandes"; openDetail(b.dataset.id); }));
  $("#orderList").innerHTML = ventes.length ? `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>${t("ref")}</th><th>${lang() === "en" ? "Product" : "Produit"}</th><th>${t("qty")}</th><th>${lang() === "en" ? "Amount" : "Montant"}</th><th>${lang() === "en" ? "Status" : "Statut"}</th><th>Date</th></tr></thead>
      <tbody>${ventes.map(v => `<tr><td><b>${esc(v.reference)}</b></td><td>${esc(v.produit)}</td><td>${+v.quantite}</td><td>${fmtMoney(v.montant, v.devise)}</td><td>${badge(VENTE_STATUTS, v.statut)}</td><td>${fmtDate(v.created_at)}</td></tr>`).join("")}</tbody>
    </table></div>` : `<div class="empty"><i class="fa-solid fa-receipt"></i><p>${t("noOrders")}</p></div>`;
  if (current) openDetail(current, false);
}

/* ---------- Détail d'une demande ---------- */
async function openDetail(id, scroll = true) {
  const d = demandes.find(x => x.id === id);
  if (!d) return;
  current = id;
  $$(".req").forEach(b => b.classList.toggle("is-active", b.dataset.id === id));
  const step = FLOW.indexOf(d.statut);
  const box = $("#reqDetail");
  box.innerHTML = `
    <div class="detail__head"><div><small>${esc(TYPES[d.type]?.[lang()] || d.type)} · ${fmtDate(d.created_at)}</small><h2>${esc(title(d))}</h2></div>${badge(STATUTS, d.statut)}</div>
    ${d.statut === "refuse" ? `<div class="banner banner--red"><i class="fa-solid fa-circle-xmark"></i> ${t("declined")}</div>` : `
    <h3>${t("progress")}</h3>
    <ol class="timeline">${t("steps").map((s, i) => `<li class="${i < step ? "is-done" : i === step ? "is-current" : ""}"><span>${i < step ? '<i class="fa-solid fa-check"></i>' : i + 1}</span><small>${s}</small></li>`).join("")}</ol>`}
    ${d.montant_estime ? `<p class="detail__amount">${t("estimate")} : <b>${fmtMoney(d.montant_estime)}</b></p>` : ""}
    ${d.message ? `<p class="detail__msg">${esc(d.message)}</p>` : ""}
    <h3><i class="fa-regular fa-comments"></i> ${t("messages")}</h3>
    <div class="thread" id="thread"><p class="muted">…</p></div>
    <form class="thread__form" id="msgForm"><textarea rows="2" maxlength="5000" placeholder="${t("write")}" required></textarea><button type="submit" class="btn btn--green btn--sm"><i class="fa-solid fa-paper-plane"></i> ${t("send")}</button></form>
    <h3><i class="fa-solid fa-folder-open"></i> ${t("docs")}</h3>
    <ul class="docs" id="docs"><li class="muted">…</li></ul>
    <label class="btn btn--outline-blue btn--sm upload"><i class="fa-solid fa-upload"></i> ${t("upload")}<input type="file" id="docInput" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"></label>`;
  if (scroll && window.innerWidth < 900) box.scrollIntoView({ behavior: "smooth" });
  loadThread(d);
  loadDocs(d);
  $("#msgForm").addEventListener("submit", async e => {
    e.preventDefault();
    const ta = $("textarea", e.target);
    const contenu = ta.value.trim();
    if (!contenu) return;
    const { error } = await sb.from("messages").insert({ demande_id: d.id, contenu, auteur: user.id, auteur_nom: [me?.prenom, me?.nom].filter(Boolean).join(" ") });
    if (error) return toast(t("error"), "err");
    ta.value = "";
    loadThread(d);
  });
  $("#docInput").addEventListener("change", async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) return toast(t("tooBig"), "err");
    const { error } = await deposerDocument(d.id, f);
    if (error) return toast(t("error"), "err");
    toast(t("uploaded"));
    loadDocs(d);
  });
}

async function loadThread(d) {
  const { data } = await sb.from("messages").select("*").eq("demande_id", d.id).order("created_at");
  const th = $("#thread");
  if (!th) return;
  th.innerHTML = (data || []).length ? data.map(m => `
    <div class="bubble ${m.de_staff ? "bubble--staff" : "bubble--me"}"><small>${m.de_staff ? t("acceep") : t("you")} · ${fmtDateTime(m.created_at)}</small><p>${esc(m.contenu)}</p></div>`).join("")
    : `<p class="muted">${t("noMsg")}</p>`;
  th.scrollTop = th.scrollHeight;
}

async function loadDocs(d) {
  const files = await listerDocuments(d.id);
  const ul = $("#docs");
  if (!ul) return;
  ul.innerHTML = files.length ? files.map(f => `<li><i class="fa-regular fa-file-lines"></i> <button type="button" class="link-btn" data-file="${esc(f.name)}">${esc(f.name.replace(/^\d+_/, ""))}</button></li>`).join("") : `<li class="muted">${t("noDocs")}</li>`;
  $$("[data-file]", ul).forEach(b => b.addEventListener("click", async () => { const url = await lienDocument(d.id, b.dataset.file); if (url) window.open(url, "_blank", "noopener"); }));
}

/* ---------- Nouvelle demande ---------- */
const nForm = $("#newReq");
const nType = () => $('input[name="nType"]:checked', nForm).value;
const syncType = () => $$("[data-show-type]", nForm).forEach(el => { el.hidden = !el.dataset.showType.split(" ").includes(nType()); });
$$('input[name="nType"]', nForm).forEach(r => r.addEventListener("change", syncType));
syncType();
const err = (el, msg) => { const f = el.closest(".field"); f.classList.toggle("is-invalid", !!msg); $("small", f).textContent = msg || ""; return !msg; };

nForm.addEventListener("submit", async e => {
  e.preventDefault();
  const type = nType();
  const ok = [
    err($("#nSujet"), $("#nSujet").value.trim().length >= 3 ? "" : t("required")),
    type !== "projet" || err($("#nDomaine"), $("#nDomaine").value ? "" : t("required"))
  ].every(Boolean);
  if (!ok) return;
  if (!me?.nom || !me?.telephone) { toast(t("required"), "err"); location.hash = "#profil"; return; }
  const btn = $('button[type="submit"]', nForm); btn.disabled = true;
  const { data, error } = await sb.from("demandes").insert({
    user_id: user.id, type, nom: me.nom, prenom: me.prenom || me.nom, email: user.email || null, telephone: me.telephone,
    pays: me.pays || null, organisation: me.organisation || null,
    domaine: type === "projet" ? $("#nDomaine").value : null,
    puissance: type === "projet" ? ($("#nPuissance").value.trim() || null) : null,
    sujet: $("#nSujet").value.trim(), message: $("#nMsg").value.trim() || null, langue: lang()
  }).select("id").single();
  if (error) { btn.disabled = false; return toast(t("error"), "err"); }
  for (const f of $("#nFiles").files) { if (f.size <= 20 * 1024 * 1024) await deposerDocument(data.id, f); }
  btn.disabled = false;
  nForm.reset(); syncType();
  toast(t("sent"));
  await load();
  location.hash = "#demandes";
  openDetail(data.id);
});

/* ---------- Profil ---------- */
$("#profileForm").addEventListener("submit", async e => {
  e.preventDefault();
  const ok = [
    err($("#pNom"), $("#pNom").value.trim().length >= 2 ? "" : t("required")),
    err($("#pPrenom"), $("#pPrenom").value.trim().length >= 2 ? "" : t("required")),
    err($("#pTel"), /^\+?[\d\s().-]{8,}$/.test($("#pTel").value.trim()) ? "" : t("tel")),
    err($("#pPays"), $("#pPays").value ? "" : t("required"))
  ].every(Boolean);
  if (!ok) return;
  const patch = { nom: $("#pNom").value.trim(), prenom: $("#pPrenom").value.trim(), telephone: $("#pTel").value.trim(), organisation: $("#pOrg").value.trim() || null, pays: $("#pPays").value, type_compte: $("#pType").value };
  const { data, error } = await sb.from("profils").update(patch).eq("id", user.id).select().single();
  if (error) return toast(t("error"), "err");
  me = data; renderUser(); toast(t("saved"));
});
$("#passForm").addEventListener("submit", async e => {
  e.preventDefault();
  const p = $("#pPass");
  if (!err(p, p.value.length >= 8 ? "" : t("pass"))) return;
  const { error } = await sb.auth.updateUser({ password: p.value });
  if (error) return toast(t("error"), "err");
  p.value = ""; toast(t("passSaved"));
});

$("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.replace(`index.html?lang=${lang()}`); });

/* ---------- Ma carte (si ACCEEP l'a mise à disposition) ---------- */
let myCard = null, myPhoto = null;
async function loadCard() {
  const { data } = await sb.from("cartes").select("*").eq("user_id", user.id).eq("visible_client", true).order("created_at", { ascending: false }).limit(1);
  myCard = (data || [])[0] || null;
  $("#navCard").hidden = !myCard;
  if (!myCard) { if (location.hash === "#carte") location.hash = "#accueil"; return; }
  if (myCard.photo) {
    const s = await sb.storage.from("photos-cartes").createSignedUrl(myCard.photo, 600);
    myPhoto = s.data?.signedUrl || null;
  }
  const { drawRecto, drawVerso } = await import("./carte.js");
  await Promise.all([drawRecto($("#myRecto"), myCard, myPhoto), drawVerso($("#myVerso"), myCard)]);
}
$$("[data-my]").forEach(b => b.addEventListener("click", async () => {
  if (!myCard) return;
  const m = await import("./carte.js");
  const r = $("#myRecto"), v = $("#myVerso"), kind = b.dataset.my;
  try {
    if (kind === "pdf") await m.exportPDF(r, v, myCard);
    else if (kind === "print") m.imprimer(r, v, myCard);
    else m.exportImages(r, v, myCard, kind);
  } catch (e) { toast(t("error"), "err"); }
}));

document.addEventListener("acceep:lang", () => { renderUser(); render(); });

renderUser();
route();
await load();
loadCard().catch(() => {});
