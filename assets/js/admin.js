/* =========================================================
   ACCEEP Group – Logiciel de gestion (DG et administrateurs)
   Les droits sont vérifiés deux fois : ici (affichage) et
   dans Supabase (règles RLS), qui fait foi.
   ========================================================= */
import { sb, $, $$, esc, profil, estStaff, aPermission, fmtDate, fmtDateTime, fmtMoney, STATUTS, TYPES, VENTE_STATUTS, badge, toast, listerDocuments, deposerDocument, lienDocument } from "./supa.js";
import { drawRecto, drawVerso, exportImages, exportPDF, pdfBase64, imprimer } from "./carte.js";
import { initVitrine } from "./admin-vitrine.js";
import { initRepertoire } from "./admin-repertoire.js";

const PART_TYPES = ["adhesion", "partenariat"];
const ORDER = Object.keys(STATUTS);
let me = null, user = null;
let demandes = [], ventes = [], profils = [], cartes = [];
const byId = {};            // profils indexés par id
const current = {};         // demande ouverte par écran

/* ---------- Accès ---------- */
const { data: { session } } = await sb.auth.getSession();
if (!session) { location.replace("connexion.html?next=admin"); await new Promise(() => {}); }
user = session.user;
me = await profil();
// Clients et partenaires n'ont rien à faire ici : retour direct à leur espace
if (!estStaff(me)) { location.replace("espace.html"); await new Promise(() => {}); }
$("#appLoading").remove();
$("#app").hidden = false;

const isDG = me.role === "dg";
const can = perm => perm === "dg" ? isDG : aPermission(me, perm);
const PERM_LBL = { devis: "Devis & demandes", partenariats: "Partenariats", ventes: "Ventes", contenu: "Contenu du site", newsletter: "Newsletter", cartes: "Cartes pro", vitrine: "Vitrine vidéo", utilisateurs: "Comptes clients" };
const permList = p => (p.permissions || []).map(k => PERM_LBL[k] || k).join(", ");
// Types de compte des membres
const TYPES_COMPTE = {
  client: { fr: "Client", i: "fa-user", c: "green" },
  particulier: { fr: "Particulier", i: "fa-house-user", c: "orange" },
  partenaire: { fr: "Partenaire", i: "fa-handshake", c: "blue" }
};
const typeKey = t => (TYPES_COMPTE[t] ? t : "client");
const typeOf = t => TYPES_COMPTE[typeKey(t)];
const typeBadge = t => `<span class="badge badge--${typeOf(t).c}">${typeOf(t).fr}</span>`;
const fullName = p => p ? ([p.prenom, p.nom].filter(Boolean).join(" ") || p.email || p.telephone || "—") : "—";

$("#uName").textContent = fullName(me);
$("#helloName").textContent = me.prenom || "";
$("#uAvatar").textContent = (me.prenom || me.nom || "A").charAt(0).toUpperCase();
$("#uRole").textContent = isDG ? "Directeur Général" : "Administrateur";
$("#uRole").className = `role-tag role-tag--${me.role}`;
$$(".app__nav [data-perm]").forEach(a => { a.hidden = !can(a.dataset.perm); });
// Intitulés de section sans rubrique accessible : masqués
$$(".app__nav .sep").forEach(sep => {
  let n = sep.nextElementSibling, any = false;
  while (n && !n.classList.contains("sep") && n.tagName === "A") { if (!n.hidden) any = true; n = n.nextElementSibling; }
  sep.hidden = !any;
});
// Comptes clients : visibles seulement pour le DG et le département « utilisateurs »
$$("[data-need-perm]").forEach(el => { el.hidden = !can(el.dataset.needPerm); });
if (!isDG) $("#helloSub").textContent = "Vos départements : " + (permList(me) || "aucun pour le moment — le Directeur Général vous les attribue.");

async function journal(action, cible, details = null) {
  await sb.from("journal").insert({ action, cible, details, user_id: user.id });
}
const vitrine = can("vitrine") ? initVitrine({ sb, $, $$, esc, toast, journal, fmtDate }) : null;
if (vitrine) vitrine.autoSeed().catch(() => {});
// Répertoire des contacts : DG et département « Comptes clients »
const repertoire = can("utilisateurs")
  ? initRepertoire({ sb, $, $$, esc, toast, journal, can, isDG, getData: () => ({ profils, demandes }), reload: () => loadAll() })
  : null;

/* ---------- Navigation ---------- */
function route() {
  let v = (location.hash || "#tableau").slice(1);
  if (!$$(".view").some(s => s.dataset.view === v)) v = "tableau";
  const link = $(`.app__nav [data-view="${v}"]`);
  if (link && link.dataset.perm && !can(link.dataset.perm)) v = "refuse";
  $$(".view").forEach(s => { s.hidden = s.dataset.view !== v; });
  $$(".app__nav a[data-view]").forEach(a => a.classList.toggle("is-current", a.dataset.view === v));
  if (v === "contenu") cmsInit();
  if (v === "journal") loadJournal();
  if (v === "newsletter" && !newsLoaded) loadNews();
  if (v === "vitrine" && vitrine) vitrine.load();
  if (v === "repertoire" && repertoire) repertoire.load();
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", route);
$("#logout").addEventListener("click", async () => { await sb.auth.signOut(); location.replace("connexion.html"); });

/* ---------- Données ---------- */
async function loadAll() {
  const jobs = [
    sb.from("demandes").select("*").order("created_at", { ascending: false }).limit(1000),
    sb.from("profils").select("*").order("created_at", { ascending: false }).limit(2000),
    can("ventes") ? sb.from("ventes").select("*").order("created_at", { ascending: false }).limit(1000) : Promise.resolve({ data: [] })
  ];
  const [d, p, v] = await Promise.all(jobs);
  if (d.error) toast("Lecture des demandes impossible : " + d.error.message, "err");
  demandes = d.data || [];
  profils = p.data || [];
  ventes = v.data || [];
  profils.forEach(x => { byId[x.id] = x; });
  if (can("cartes")) {
    const k = await sb.from("cartes").select("*").order("created_at", { ascending: false }).limit(2000);
    cartes = k.error ? [] : (k.data || []);
    renderCards();
  }
  renderDashboard();
  renderList("devis");
  renderList("partenariats");
  renderSales();
  renderUsers();
  if (repertoire) repertoire.refresh();
}
$$("[data-refresh]").forEach(b => b.addEventListener("click", async () => { await loadAll(); toast("Données actualisées."); }));

const isPart = d => PART_TYPES.includes(d.type);
const scope = name => demandes.filter(d => name === "partenariats" ? isPart(d) : !isPart(d));
const reqTitle = d => d.sujet || [d.prenom, d.nom].filter(Boolean).join(" ") || TYPES[d.type]?.fr || d.type;
const isOpen = d => !["termine", "refuse"].includes(d.statut);

/* ---------- Tableau de bord ---------- */
function bars(el, rows) {
  const max = Math.max(1, ...rows.map(r => r.n));
  const total = rows.reduce((s, r) => s + r.n, 0) || 1;
  el.innerHTML = rows.map(r => `
    <div class="bar" title="${esc(r.label)} : ${r.n} (${Math.round(r.n / total * 100)} %)">
      <span class="bar__lbl">${esc(r.label)}</span>
      <span class="bar__track"><span class="bar__fill" style="width:${r.n / max * 100}%"></span></span>
      <span class="bar__val">${r.n}</span>
    </div>`).join("");
}
function renderDashboard() {
  $("#kNew").textContent = demandes.filter(d => d.statut === "nouvelle").length;
  $("#kWork").textContent = demandes.filter(d => ["en_etude", "devis_envoye", "accepte", "en_cours"].includes(d.statut)).length;
  if (can("ventes")) {
    const paid = ventes.filter(v => ["payee", "livree"].includes(v.statut) && v.devise === "USD");
    $("#kSales").textContent = fmtMoney(paid.reduce((s, v) => s + +v.montant, 0), "USD");
  } else { $("#kSales").textContent = "—"; }
  $("#kUsers").textContent = profils.filter(p => p.role === "membre").length;
  bars($("#barsStatut"), ORDER.map(k => ({ label: STATUTS[k].fr, n: demandes.filter(d => d.statut === k).length })));
  bars($("#barsType"), Object.keys(TYPES).map(k => ({ label: TYPES[k].fr, n: demandes.filter(d => d.type === k).length })));
  $("#latestAdmin").innerHTML = demandes.length ? demandes.slice(0, 6).map(d => reqRow(d, isPart(d) ? "partenariats" : "devis")).join("") : `<div class="empty"><i class="fa-regular fa-folder-open"></i><p>Aucune demande pour le moment.</p></div>`;
  bindRows($("#latestAdmin"));
  const membres = profils.filter(p => p.role === "membre");
  const recents = membres.filter(p => Date.now() - new Date(p.created_at) < 7 * 864e5).length;
  $("#cntUsers").textContent = recents || "";
  $("#latestUsers").innerHTML = membres.length ? membres.slice(0, 6).map(p => `
    <a href="#utilisateurs" class="req">
      <span class="req__icon"><i class="fa-solid ${typeOf(p.type_compte).i}"></i></span>
      <span class="req__main"><b>${esc(fullName(p))}</b><small>${esc(p.email || p.telephone || "")}${p.organisation ? " · " + esc(p.organisation) : ""} · ${fmtDate(p.created_at, "fr")}</small></span>
      ${typeBadge(p.type_compte)}
    </a>`).join("") : `<div class="empty"><i class="fa-solid fa-user-plus"></i><p>Aucun inscrit pour le moment.</p></div>`;
  $("#cntDevis").textContent = scope("devis").filter(d => d.statut === "nouvelle").length || "";
  $("#cntPart").textContent = scope("partenariats").filter(d => d.statut === "nouvelle").length || "";
}

/* ---------- Listes de demandes ---------- */
const filters = { devis: { q: "", statut: "", type: "" }, partenariats: { q: "", statut: "", type: "" } };
function reqRow(d, view) {
  const who = [d.prenom, d.nom].filter(Boolean).join(" ") || d.email || "—";
  return `<button type="button" class="req" data-id="${d.id}" data-go="${view}">
    <span class="req__icon"><i class="fa-solid ${TYPES[d.type]?.i || "fa-file"}"></i></span>
    <span class="req__main"><b>${esc(reqTitle(d))}</b><small>${esc(who)}${d.organisation ? " · " + esc(d.organisation) : ""} · ${fmtDate(d.created_at)}${d.user_id ? ' · <i class="fa-solid fa-user-check" title="Client avec compte"></i>' : ""}</small></span>
    ${badge(STATUTS, d.statut, "fr")}
  </button>`;
}
function bindRows(box) {
  $$(".req", box).forEach(b => b.addEventListener("click", () => {
    const view = b.dataset.go;
    if (location.hash !== "#" + view) location.hash = "#" + view;
    openDetail(view, b.dataset.id);
  }));
}
function buildFilters(view) {
  const bar = $(`[data-filters="${view}"]`);
  const types = view === "partenariats" ? PART_TYPES : Object.keys(TYPES).filter(k => !PART_TYPES.includes(k));
  bar.innerHTML = `
    <input type="search" placeholder="Rechercher (nom, e-mail, organisation, sujet)…" aria-label="Rechercher" data-f="q">
    <select data-f="statut" aria-label="Statut"><option value="">Tous les statuts</option>${ORDER.map(k => `<option value="${k}">${STATUTS[k].fr}</option>`).join("")}</select>
    <select data-f="type" aria-label="Type"><option value="">Tous les types</option>${types.map(k => `<option value="${k}">${TYPES[k].fr}</option>`).join("")}</select>
    <button type="button" class="btn btn--outline-blue btn--sm" data-csv><i class="fa-solid fa-file-csv"></i> Exporter</button>`;
  $$("[data-f]", bar).forEach(el => el.addEventListener("input", () => { filters[view][el.dataset.f] = el.value.trim().toLowerCase(); renderList(view); }));
  $("[data-csv]", bar).addEventListener("click", () => csv(`acceep-${view}.csv`, filtered(view),
    ["created_at", "type", "statut", "nom", "prenom", "email", "telephone", "pays", "organisation", "type_organisation", "domaine", "puissance", "sites", "delai", "sujet", "message", "montant_estime"]));
}
function filtered(view) {
  const f = filters[view];
  return scope(view).filter(d =>
    (!f.statut || d.statut === f.statut) && (!f.type || d.type === f.type) &&
    (!f.q || [d.nom, d.prenom, d.email, d.organisation, d.sujet, d.telephone, d.message].join(" ").toLowerCase().includes(f.q)));
}
function renderList(view) {
  if (!can(view === "partenariats" ? "partenariats" : "devis")) return;
  const rows = filtered(view);
  const box = $(`[data-list="${view}"]`);
  box.innerHTML = rows.length ? rows.map(d => reqRow(d, view)).join("") : `<div class="empty"><i class="fa-regular fa-folder-open"></i><p>Aucun dossier ne correspond.</p></div>`;
  bindRows(box);
  if (current[view]) openDetail(view, current[view], false);
}

/* ---------- Détail d'une demande ---------- */
function staffOptions(selected) {
  const staff = profils.filter(p => p.role !== "membre" && p.actif);
  return `<option value="">— Personne —</option>` + staff.map(p => `<option value="${p.id}" ${p.id === selected ? "selected" : ""}>${esc(fullName(p))}</option>`).join("");
}
function openDetail(view, id, scroll = true) {
  const d = demandes.find(x => x.id === id);
  const box = $(`[data-detail="${view}"]`);
  if (!d || !box) return;
  current[view] = id;
  $$(`[data-list="${view}"] .req`).forEach(b => b.classList.toggle("is-active", b.dataset.id === id));
  const client = d.user_id ? byId[d.user_id] : null;
  const info = [
    ["Nom", [d.prenom, d.nom].filter(Boolean).join(" ")], ["E-mail", d.email], ["Téléphone", d.telephone], ["Pays", d.pays],
    ["Organisation", d.organisation], ["Type d'organisation", d.type_organisation], ["Site web", d.site_web],
    ["Domaine", d.domaine], ["Puissance", d.puissance], ["Sites", d.sites], ["Délai", d.delai], ["Langue", d.langue],
    ["Compte client", client ? `${fullName(client)} (${typeOf(client.type_compte).fr})` : "Sans compte (formulaire public)"]
  ].filter(([, v]) => v);
  box.innerHTML = `
    <div class="detail__head"><div><small>${esc(TYPES[d.type]?.fr || d.type)} · reçue le ${fmtDateTime(d.created_at)}</small><h2>${esc(reqTitle(d))}</h2></div>${badge(STATUTS, d.statut, "fr")}</div>
    <dl class="dl">${info.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
    ${d.message ? `<p class="detail__msg">${esc(d.message)}</p>` : ""}
    <h3><i class="fa-solid fa-sliders"></i> Traitement</h3>
    <form class="inline-form" data-treat>
      <div class="field"><label>Statut</label><select name="statut">${ORDER.map(k => `<option value="${k}" ${k === d.statut ? "selected" : ""}>${STATUTS[k].fr}</option>`).join("")}</select></div>
      <div class="field"><label>Montant estimé (USD)</label><input name="montant" type="number" min="0" step="0.01" value="${d.montant_estime ?? ""}"></div>
      <div class="field"><label>Responsable</label><select name="assigne">${staffOptions(d.assigne_a)}</select></div>
      <div class="full btn-row" style="margin:0">
        <button type="submit" class="btn btn--green btn--sm"><i class="fa-solid fa-floppy-disk"></i> Enregistrer</button>
        ${d.email ? `<a class="btn btn--outline-blue btn--sm" href="mailto:${esc(d.email)}?subject=${encodeURIComponent("ACCEEP Group – " + reqTitle(d))}"><i class="fa-regular fa-envelope"></i> E-mail</a>` : ""}
        ${d.telephone ? `<a class="btn btn--outline-blue btn--sm" href="https://wa.me/${esc(d.telephone.replace(/[^\d]/g, ""))}" target="_blank" rel="noopener"><i class="fa-brands fa-whatsapp"></i> WhatsApp</a>` : ""}
        ${can("ventes") ? `<button type="button" class="btn btn--outline-blue btn--sm" data-sale><i class="fa-solid fa-cash-register"></i> Créer une vente</button>` : ""}
        ${isDG ? `<button type="button" class="btn btn--danger btn--sm" data-del><i class="fa-solid fa-trash"></i> Supprimer</button>` : ""}
      </div>
    </form>
    <h3><i class="fa-regular fa-comments"></i> Échanges ${d.user_id ? "avec le client" : "(notes internes : le client n'a pas de compte)"}</h3>
    <div class="thread" data-thread><p class="muted">…</p></div>
    <form class="thread__form" data-msg>
      <textarea rows="2" maxlength="5000" placeholder="${d.user_id ? "Réponse visible par le client…" : "Note interne…"}" required></textarea>
      <button type="submit" class="btn btn--green btn--sm"><i class="fa-solid fa-paper-plane"></i> Envoyer</button>
      ${d.user_id ? `<label class="check thread__opts"><input type="checkbox" name="interne"> Note interne (invisible pour le client)</label>` : ""}
    </form>
    <h3><i class="fa-solid fa-folder-open"></i> Documents du dossier</h3>
    <ul class="docs" data-docs><li class="muted">…</li></ul>
    <label class="btn btn--outline-blue btn--sm upload"><i class="fa-solid fa-upload"></i> Ajouter un document (devis PDF, contrat…)<input type="file" hidden data-up accept=".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png"></label>`;
  if (scroll && window.innerWidth < 900) box.scrollIntoView({ behavior: "smooth" });

  $("[data-treat]", box).addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target.elements;
    const patch = { statut: f.statut.value, montant_estime: f.montant.value === "" ? null : +f.montant.value, assigne_a: f.assigne.value || null, traite: ["termine", "refuse"].includes(f.statut.value) };
    const { error } = await sb.from("demandes").update(patch).eq("id", d.id);
    if (error) return toast("Enregistrement impossible : " + error.message, "err");
    if (patch.statut !== d.statut) await journal("statut demande", d.id, { de: d.statut, vers: patch.statut, titre: reqTitle(d) });
    Object.assign(d, patch);
    toast("Dossier mis à jour.");
    renderDashboard(); renderList(view);
  });
  $("[data-msg]", box).addEventListener("submit", async e => {
    e.preventDefault();
    const ta = $("textarea", e.target);
    const contenu = ta.value.trim();
    if (!contenu) return;
    const interne = !d.user_id || !!(e.target.elements.interne && e.target.elements.interne.checked);
    const { error } = await sb.from("messages").insert({ demande_id: d.id, contenu, de_staff: true, interne, auteur: user.id, auteur_nom: fullName(me) });
    if (error) return toast("Envoi impossible : " + error.message, "err");
    ta.value = "";
    if (!interne && d.statut === "nouvelle") { await sb.from("demandes").update({ statut: "en_etude" }).eq("id", d.id); d.statut = "en_etude"; renderList(view); renderDashboard(); }
    loadThread(box, d);
  });
  $("[data-up]", box).addEventListener("change", async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) return toast("Fichier trop lourd (20 Mo max.).", "err");
    const { error } = await deposerDocument(d.id, file);
    if (error) return toast("Dépôt impossible : " + error.message, "err");
    await journal("document ajouté", d.id, { fichier: file.name });
    toast("Document ajouté.");
    loadDocs(box, d);
  });
  const saleBtn = $("[data-sale]", box);
  if (saleBtn) saleBtn.addEventListener("click", () => openSale(null, d));
  const delBtn = $("[data-del]", box);
  if (delBtn) delBtn.addEventListener("click", async () => {
    if (!confirm(`Supprimer définitivement « ${reqTitle(d)} » et ses messages ?`)) return;
    const { error } = await sb.from("demandes").delete().eq("id", d.id);
    if (error) return toast("Suppression impossible : " + error.message, "err");
    await journal("demande supprimée", d.id, { titre: reqTitle(d), email: d.email });
    demandes = demandes.filter(x => x.id !== d.id);
    current[view] = null;
    box.innerHTML = `<p class="empty"><i class="fa-regular fa-hand-pointer"></i> Sélectionnez un dossier.</p>`;
    renderDashboard(); renderList(view);
    toast("Demande supprimée.");
  });
  loadThread(box, d);
  loadDocs(box, d);
}
async function loadThread(box, d) {
  const { data } = await sb.from("messages").select("*").eq("demande_id", d.id).order("created_at");
  const th = $("[data-thread]", box);
  if (!th) return;
  th.innerHTML = (data || []).length ? data.map(m => `
    <div class="bubble ${m.interne ? "bubble--internal" : m.de_staff ? "bubble--me" : "bubble--staff"}">
      <small>${m.interne ? '<i class="fa-solid fa-lock"></i> Note interne · ' : ""}${esc(m.auteur_nom || (m.de_staff ? "ACCEEP" : "Client"))} · ${fmtDateTime(m.created_at, "fr")}</small><p>${esc(m.contenu)}</p></div>`).join("")
    : `<p class="muted">Aucun échange pour le moment.</p>`;
  th.scrollTop = th.scrollHeight;
}
async function loadDocs(box, d) {
  const files = await listerDocuments(d.id);
  const ul = $("[data-docs]", box);
  if (!ul) return;
  ul.innerHTML = files.length ? files.map(f => `<li><i class="fa-regular fa-file-lines"></i> <button type="button" class="link-btn" data-file="${esc(f.name)}">${esc(f.name.replace(/^\d+_/, ""))}</button> <small class="muted">${fmtDate(f.created_at, "fr")}</small></li>`).join("") : `<li class="muted">Aucun document.</li>`;
  $$("[data-file]", ul).forEach(b => b.addEventListener("click", async () => { const url = await lienDocument(d.id, b.dataset.file); if (url) window.open(url, "_blank", "noopener"); }));
}

/* ---------- Export CSV (Excel) ---------- */
function csv(name, rows, cols) {
  const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const text = "﻿" + [cols.join(";"), ...rows.map(r => cols.map(c => cell(r[c])).join(";"))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- Ventes ---------- */
const saleDlg = $("#saleDlg");
let editingSale = null;
$("#sStatut").innerHTML = Object.keys(VENTE_STATUTS).map(k => `<option value="${k}">${VENTE_STATUTS[k].fr}</option>`).join("");
$("#saleStatut").innerHTML += Object.keys(VENTE_STATUTS).map(k => `<option value="${k}">${VENTE_STATUTS[k].fr}</option>`).join("");
$$("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));

function renderSales() {
  if (!can("ventes")) return;
  const q = $("#saleSearch").value.trim().toLowerCase();
  const st = $("#saleStatut").value;
  const rows = ventes.filter(v => (!st || v.statut === st) && (!q || [v.reference, v.client_nom, v.produit].join(" ").toLowerCase().includes(q)));
  const sum = s => ventes.filter(v => s.includes(v.statut) && v.devise === "USD").reduce((a, v) => a + +v.montant, 0);
  $("#salesKpis").innerHTML = `
    <div class="kpi" style="--c:var(--blue)"><i class="fa-solid fa-file-lines"></i><b>${ventes.filter(v => v.statut === "devis").length}</b><small>Devis en attente</small></div>
    <div class="kpi" style="--c:var(--orange)"><i class="fa-solid fa-cart-shopping"></i><b>${fmtMoney(sum(["commande"]), "USD")}</b><small>Commandes à encaisser (USD)</small></div>
    <div class="kpi" style="--c:var(--green)"><i class="fa-solid fa-sack-dollar"></i><b>${fmtMoney(sum(["payee", "livree"]), "USD")}</b><small>Encaissé (USD)</small></div>
    <div class="kpi" style="--c:var(--navy)"><i class="fa-solid fa-truck"></i><b>${ventes.filter(v => v.statut === "livree").length}</b><small>Livrées</small></div>`;
  $("#saleList").innerHTML = rows.length ? `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Réf.</th><th>Client</th><th>Produit</th><th class="num">Qté</th><th class="num">Montant</th><th>Statut</th><th>Date</th><th></th></tr></thead>
      <tbody>${rows.map(v => `<tr>
        <td><b>${esc(v.reference)}</b></td><td>${esc(v.client_nom)}${v.client_id ? ' <i class="fa-solid fa-user-check" title="Client avec compte" style="color:var(--green)"></i>' : ""}</td>
        <td>${esc(v.produit)}</td><td class="num">${+v.quantite}</td><td class="num">${fmtMoney(v.montant, v.devise, "fr")}</td>
        <td>${badge(VENTE_STATUTS, v.statut, "fr")}</td><td>${fmtDate(v.created_at, "fr")}</td>
        <td class="actions"><button type="button" class="icon-act" data-edit="${v.id}" aria-label="Modifier"><i class="fa-solid fa-pen"></i></button></td></tr>`).join("")}</tbody>
    </table></div>` : `<div class="empty"><i class="fa-solid fa-cash-register"></i><p>Aucune vente enregistrée.</p></div>`;
  $$("[data-edit]", $("#saleList")).forEach(b => b.addEventListener("click", () => openSale(ventes.find(v => v.id === b.dataset.edit))));
}
["input", "change"].forEach(ev => { $("#saleSearch").addEventListener(ev, renderSales); $("#saleStatut").addEventListener(ev, renderSales); });
$("#saleCsv").addEventListener("click", () => csv("acceep-ventes.csv", ventes, ["reference", "created_at", "client_nom", "produit", "quantite", "montant", "devise", "statut", "notes"]));
$("#newSale").addEventListener("click", () => openSale(null));

function openSale(v, fromReq = null) {
  editingSale = v;
  const members = profils.filter(p => p.role === "membre");
  $("#sClient").innerHTML = `<option value="">— Sans compte —</option>` + members.map(p => `<option value="${p.id}">${esc(fullName(p))}${p.organisation ? " – " + esc(p.organisation) : ""}</option>`).join("");
  $("#saleDlgTitle").textContent = v ? `Vente ${v.reference}` : "Nouvelle vente";
  $("#sClient").value = v?.client_id || fromReq?.user_id || "";
  $("#sClientNom").value = v?.client_nom || (fromReq ? (fromReq.organisation || [fromReq.prenom, fromReq.nom].filter(Boolean).join(" ")) : "");
  $("#sProduit").value = v?.produit || (fromReq ? reqTitle(fromReq) : "");
  $("#sQte").value = v?.quantite ?? 1;
  $("#sMontant").value = v?.montant ?? fromReq?.montant_estime ?? "";
  $("#sDevise").value = v?.devise || "USD";
  $("#sStatut").value = v?.statut || "devis";
  $("#sNotes").value = v?.notes || "";
  $("#sDemande").value = v?.demande_id || fromReq?.id || "";
  $("#saleDelete").hidden = !v;
  $$("#saleForm .field").forEach(f => { f.classList.remove("is-invalid"); const s = $("small", f); if (s) s.textContent = ""; });
  saleDlg.showModal();
}
$("#sClient").addEventListener("change", e => { const p = byId[e.target.value]; if (p && !$("#sClientNom").value) $("#sClientNom").value = p.organisation || fullName(p); });
const ferr = (el, msg) => { const f = el.closest(".field"); f.classList.toggle("is-invalid", !!msg); $("small", f).textContent = msg || ""; return !msg; };

$("#saleForm").addEventListener("submit", async e => {
  e.preventDefault();
  const ok = [
    ferr($("#sClientNom"), $("#sClientNom").value.trim() ? "" : "Champ obligatoire."),
    ferr($("#sProduit"), $("#sProduit").value.trim() ? "" : "Champ obligatoire."),
    ferr($("#sMontant"), $("#sMontant").value !== "" && +$("#sMontant").value >= 0 ? "" : "Montant obligatoire.")
  ].every(Boolean);
  if (!ok) return;
  const row = {
    client_id: $("#sClient").value || null, client_nom: $("#sClientNom").value.trim(), produit: $("#sProduit").value.trim(),
    quantite: +$("#sQte").value || 1, montant: +$("#sMontant").value, devise: $("#sDevise").value, statut: $("#sStatut").value,
    notes: $("#sNotes").value.trim() || null, demande_id: $("#sDemande").value || null
  };
  const q = editingSale ? sb.from("ventes").update(row).eq("id", editingSale.id) : sb.from("ventes").insert(row);
  const { data, error } = await q.select().single();
  if (error) return toast("Enregistrement impossible : " + error.message, "err");
  await journal(editingSale ? "vente modifiée" : "vente créée", data.reference, { montant: data.montant, devise: data.devise, statut: data.statut });
  if (editingSale) Object.assign(editingSale, data); else ventes.unshift(data);
  saleDlg.close();
  toast(`Vente ${data.reference} enregistrée.`);
  renderSales(); renderDashboard();
});
$("#saleDelete").addEventListener("click", async () => {
  if (!editingSale || !confirm(`Supprimer la vente ${editingSale.reference} ?`)) return;
  const { error } = await sb.from("ventes").delete().eq("id", editingSale.id);
  if (error) return toast("Suppression impossible : " + error.message, "err");
  await journal("vente supprimée", editingSale.reference);
  ventes = ventes.filter(v => v.id !== editingSale.id);
  saleDlg.close();
  renderSales(); renderDashboard();
});

/* ---------- Contenu du site (aperçu modifiable) ---------- */
const frame = $("#cmsFrame");
let cmsReady = false, cmsLang = "fr", picked = null, inventory = [], rowsByKey = {};

async function loadContenus() {
  const { data, error } = await sb.from("contenus").select("*");
  if (error) { toast("Lecture du contenu impossible : " + error.message, "err"); return; }
  rowsByKey = {};
  (data || []).forEach(r => { rowsByKey[r.cle] = r; });
  const n = (data || []).filter(r => r.fr_brouillon != null || r.en_brouillon != null).length;
  $("#pendingCnt").textContent = n ? `(${n})` : "";
  renderInventory();
}
function frameUrl() { return `${$("#cmsPage").value}?edit=1&lang=${cmsLang}`; }
function cmsInit() {
  if (cmsReady) return;
  cmsReady = true;
  frame.src = frameUrl();
  loadContenus();
}
$("#cmsPage").addEventListener("change", () => { picked = null; $("#cmsForm").hidden = true; $("#cmsHint").hidden = false; inventory = []; renderInventory(); frame.src = frameUrl(); });
$("#cmsReload").addEventListener("click", () => { frame.src = frameUrl(); loadContenus(); });
$$("#cmsLang button").forEach(b => b.addEventListener("click", () => {
  cmsLang = b.dataset.l;
  $$("#cmsLang button").forEach(x => x.classList.toggle("is-active", x === b));
  frame.contentWindow.postMessage({ type: "cms-lang", lang: cmsLang }, location.origin);
}));
$$("#cmsDevice button").forEach(b => b.addEventListener("click", () => {
  $$("#cmsDevice button").forEach(x => x.classList.toggle("is-active", x === b));
  frame.classList.toggle("is-mobile", b.dataset.d === "mobile");
}));

window.addEventListener("message", e => {
  if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
  const d = e.data || {};
  if (d.type === "cms-keys") { inventory = d.items || []; renderInventory(); }
  if (d.type === "cms-pick") pick(d.key, d.fr, d.en);
});

function pick(key, fr, en) {
  picked = key;
  $("#cmsHint").hidden = true;
  $("#cmsForm").hidden = false;
  $("#cmsKey").textContent = key;
  const r = rowsByKey[key];
  $("#cmsFr").value = r?.fr_brouillon ?? r?.fr ?? fr ?? "";
  $("#cmsEn").value = r?.en_brouillon ?? r?.en ?? en ?? "";
  $("#cmsRevert").hidden = !r;
  if (window.innerWidth < 1100) $("#cmsEditor").scrollIntoView({ behavior: "smooth" });
  $("#cmsFr").focus();
}
function renderInventory() {
  const q = $("#cmsFilter").value.trim().toLowerCase();
  const strip = s => String(s ?? "").replace(/<[^>]*>/g, "");
  const items = inventory.filter(i => !q || (i.key + " " + strip(i.fr) + " " + strip(i.en)).toLowerCase().includes(q));
  $("#cmsList").innerHTML = items.length ? items.map(i => {
    const r = rowsByKey[i.key];
    const draft = r && (r.fr_brouillon != null || r.en_brouillon != null);
    return `<button type="button" data-k="${esc(i.key)}" class="${draft ? "is-draft" : ""}"><b>${esc(strip(i.fr).slice(0, 80) || "(vide)")}</b><small>${esc(i.key)}</small></button>`;
  }).join("") : `<p class="muted">${inventory.length ? "Aucun texte ne correspond." : "Chargement de l'aperçu…"}</p>`;
  $$("[data-k]", $("#cmsList")).forEach(b => b.addEventListener("click", () => {
    const i = inventory.find(x => x.key === b.dataset.k);
    pick(i.key, i.fr, i.en);
  }));
}
$("#cmsFilter").addEventListener("input", renderInventory);

$("#cmsForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!picked) return;
  const fr = $("#cmsFr").value.trim(), en = $("#cmsEn").value.trim();
  if (!fr) return toast("Le texte français ne peut pas être vide.", "err");
  const { error } = await sb.from("contenus").upsert({ cle: picked, fr_brouillon: fr, en_brouillon: en || null, updated_by: user.id, updated_at: new Date().toISOString() }, { onConflict: "cle" });
  if (error) return toast("Enregistrement impossible : " + error.message, "err");
  frame.contentWindow.postMessage({ type: "cms-update", key: picked, fr, en }, location.origin);
  await journal("texte modifié (brouillon)", picked);
  toast("Brouillon enregistré. Cliquez sur « Publier » pour le mettre en ligne.");
  await loadContenus();
  $("#cmsRevert").hidden = false;
});
$("#cmsRevert").addEventListener("click", async () => {
  if (!picked || !confirm("Revenir au texte d'origine du site pour ce bloc (en ligne et brouillon) ?")) return;
  const { error } = await sb.from("contenus").delete().eq("cle", picked);
  if (error) return toast("Opération impossible : " + error.message, "err");
  await journal("texte rétabli", picked);
  toast("Texte d'origine rétabli.");
  $("#cmsForm").hidden = true; $("#cmsHint").hidden = false; picked = null;
  frame.src = frameUrl();
  loadContenus();
});
$("#publishBtn").addEventListener("click", async () => {
  if (!confirm("Publier toutes les modifications en attente sur le site public ?")) return;
  const { data, error } = await sb.rpc("publier_contenus");
  if (error) return toast("Publication impossible : " + error.message, "err");
  toast(data ? `${data} texte(s) publié(s) sur le site.` : "Aucune modification en attente.");
  loadContenus();
});

/* ---------- Cartes professionnelles ---------- */
const CARD_ST = { active: { fr: "Active", c: "green" }, suspendue: { fr: "Suspendue", c: "orange" }, revoquee: { fr: "Révoquée", c: "red" } };
const cardDlg = $("#cardDlg");
let editingCard = null, cardType = "client", photoUrl = null, photoFile = null, drawTimer = null;
const today = () => new Date().toISOString().slice(0, 10);
const plus2ans = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 2); return d.toISOString().slice(0, 10); };

function renderCards() {
  if (!can("cartes")) return;
  const q = $("#cardSearch").value.trim().toLowerCase(), ty = $("#cardType").value, st = $("#cardStatut").value;
  const rows = cartes.filter(k => (!ty || k.type === ty) && (!st || k.statut === st) &&
    (!q || [k.numero, k.nom, k.prenom, k.organisation, k.email].join(" ").toLowerCase().includes(q)));
  $("#cardList").innerHTML = rows.length ? `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>N°</th><th>Titulaire</th><th>Type</th><th>Statut</th><th>Valide jusqu'au</th><th>Espace</th><th></th></tr></thead>
      <tbody>${rows.map(k => `<tr>
        <td><b>${esc(k.numero)}</b></td>
        <td>${esc([k.prenom, k.nom].filter(Boolean).join(" "))}${k.organisation ? `<br><small class="muted">${esc(k.organisation)}</small>` : ""}</td>
        <td>${typeBadge(k.type)}</td>
        <td>${badge(CARD_ST, k.statut, "fr")}</td>
        <td>${fmtDate(k.expire_le, "fr")}</td>
        <td>${k.visible_client ? '<i class="fa-solid fa-check" style="color:var(--green)" title="Visible dans son espace"></i>' : '<span class="muted">—</span>'}</td>
        <td class="actions"><button type="button" class="icon-act" data-card="${k.id}" aria-label="Ouvrir la carte"><i class="fa-solid fa-pen"></i></button></td></tr>`).join("")}</tbody>
    </table></div>` : `<div class="empty"><i class="fa-solid fa-id-card"></i><p>Aucune carte. Créez-en une, ou depuis « Comptes &amp; accès » (icône carte).</p></div>`;
  $$("[data-card]", $("#cardList")).forEach(b => b.addEventListener("click", () => openCard(cartes.find(k => k.id === b.dataset.card))));
}
["input", "change"].forEach(ev => ["#cardSearch", "#cardType", "#cardStatut"].forEach(s => $(s).addEventListener(ev, renderCards)));
$("#newCard").addEventListener("click", () => openCard(null));

function cardForUser(uid) {
  const existing = cartes.find(k => k.user_id === uid);
  if (existing) return openCard(existing);
  const p = byId[uid];
  openCard(null, p);
}
function setType(t) { cardType = t; $$("#kType button").forEach(b => b.classList.toggle("is-active", b.dataset.t === t)); }
$$("#kType button").forEach(b => b.addEventListener("click", () => { setType(b.dataset.t); redraw(); }));

function cardData() {
  return {
    ...(editingCard || {}),
    type: cardType, prenom: $("#kPrenom").value.trim(), nom: $("#kNom").value.trim(), fonction: $("#kFonction").value.trim(),
    organisation: $("#kOrg").value.trim(), pays: $("#kPays").value.trim(), telephone: $("#kTel").value.trim(), email: $("#kEmail").value.trim(),
    emise_le: $("#kEmise").value || today(), expire_le: $("#kExpire").value || plus2ans(), statut: $("#kStatut").value,
    visible_client: $("#kVisible").checked, user_id: $("#kCompte").value || null
  };
}
function redraw() {
  clearTimeout(drawTimer);
  drawTimer = setTimeout(async () => {
    const d = cardData();
    try { await Promise.all([drawRecto($("#cardRecto"), d, photoUrl), drawVerso($("#cardVerso"), d)]); }
    catch (e) { toast("Aperçu indisponible : " + e.message, "err"); }
  }, 150);
}
$$("#cardForm input, #cardForm select").forEach(el => el.addEventListener("input", redraw));
$("#kCompte").addEventListener("change", e => {
  const p = byId[e.target.value];
  if (!p) return;
  $("#kPrenom").value = p.prenom || ""; $("#kNom").value = p.nom || ""; $("#kOrg").value = p.organisation || "";
  $("#kPays").value = p.pays || ""; $("#kTel").value = p.telephone || ""; $("#kEmail").value = p.email || "";
  setType(typeKey(p.type_compte));
  redraw();
});
$("#kPhoto").addEventListener("change", e => {
  const f = e.target.files[0];
  if (!f) return;
  if (f.size > 5 * 1024 * 1024) { e.target.value = ""; return toast("Photo trop lourde (5 Mo max.).", "err"); }
  photoFile = f;
  photoUrl = URL.createObjectURL(f);
  redraw();
});

async function openCard(k, fromProfile = null) {
  editingCard = k || null; photoFile = null; photoUrl = null;
  $("#kPhoto").value = "";
  const members = profils.filter(p => p.role === "membre");
  $("#kCompte").innerHTML = `<option value="">— Sans compte —</option>` + members.map(p => `<option value="${p.id}">${esc(fullName(p))}${p.organisation ? " – " + esc(p.organisation) : ""}</option>`).join("");
  const src = k || {
    user_id: fromProfile?.id || "", prenom: fromProfile?.prenom, nom: fromProfile?.nom, organisation: fromProfile?.organisation,
    pays: fromProfile?.pays, telephone: fromProfile?.telephone, email: fromProfile?.email, type: typeKey(fromProfile?.type_compte),
    emise_le: today(), expire_le: plus2ans(), statut: "active", visible_client: !!fromProfile
  };
  $("#kCompte").value = src.user_id || "";
  setType(src.type || "client");
  $("#kPrenom").value = src.prenom || ""; $("#kNom").value = src.nom || ""; $("#kFonction").value = src.fonction || "";
  $("#kOrg").value = src.organisation || ""; $("#kPays").value = src.pays || ""; $("#kTel").value = src.telephone || ""; $("#kEmail").value = src.email || "";
  $("#kEmise").value = src.emise_le || today(); $("#kExpire").value = src.expire_le || plus2ans();
  $("#kStatut").value = src.statut || "active"; $("#kVisible").checked = !!src.visible_client;
  $("#cardDlgTitle").textContent = k ? `Carte ${k.numero}` : "Nouvelle carte";
  $("#cardDelete").hidden = !k;
  $("#cardHint").hidden = !!k;
  $$("#cardForm .field").forEach(f => { f.classList.remove("is-invalid"); const s = $("small", f); if (s) s.textContent = ""; });
  if (k?.photo) {
    const { data } = await sb.storage.from("photos-cartes").createSignedUrl(k.photo, 600);
    photoUrl = data?.signedUrl || null;
  }
  cardDlg.showModal();
  redraw();
}

async function saveCard() {
  const d = cardData();
  const ok = [
    ferr($("#kNom"), d.nom ? "" : "Champ obligatoire."),
    ferr($("#kEmail"), !d.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) ? "" : "Adresse invalide.")
  ].every(Boolean);
  if (!ok) return null;
  const row = { type: d.type, prenom: d.prenom || null, nom: d.nom, fonction: d.fonction || null, organisation: d.organisation || null, pays: d.pays || null,
    telephone: d.telephone || null, email: d.email || null, emise_le: d.emise_le, expire_le: d.expire_le, statut: d.statut, visible_client: d.visible_client, user_id: d.user_id };
  const q = editingCard ? sb.from("cartes").update(row).eq("id", editingCard.id) : sb.from("cartes").insert(row);
  let { data, error } = await q.select().single();
  if (error) { toast("Enregistrement impossible : " + error.message, "err"); return null; }
  if (photoFile) {
    const path = `${data.id}/${Date.now()}.${(photoFile.type.split("/")[1] || "jpg").replace("jpeg", "jpg")}`;
    const up = await sb.storage.from("photos-cartes").upload(path, photoFile, { upsert: true, contentType: photoFile.type });
    if (up.error) toast("Photo non enregistrée : " + up.error.message, "err");
    else {
      if (data.photo) await sb.storage.from("photos-cartes").remove([data.photo]);
      const r = await sb.from("cartes").update({ photo: path }).eq("id", data.id).select().single();
      if (!r.error) data = r.data;
      photoFile = null;
    }
  }
  await journal(editingCard ? "carte modifiée" : "carte créée", data.numero, { titulaire: [data.prenom, data.nom].filter(Boolean).join(" "), statut: data.statut });
  if (editingCard) { Object.assign(editingCard, data); } else { cartes.unshift(data); editingCard = data; }
  $("#cardDlgTitle").textContent = `Carte ${data.numero}`;
  $("#cardDelete").hidden = false; $("#cardHint").hidden = true;
  renderCards();
  redraw();
  return data;
}
$("#cardForm").addEventListener("submit", async e => { e.preventDefault(); if (await saveCard()) toast("Carte enregistrée."); });

// Exports : la carte est enregistrée d'abord, pour que numéro et QR code soient définitifs
$$("[data-exp]", cardDlg).forEach(b => b.addEventListener("click", async () => {
  const k = await saveCard();
  if (!k) return;
  await new Promise(r => setTimeout(r, 400));
  const recto = $("#cardRecto"), verso = $("#cardVerso"), t = b.dataset.exp;
  try {
    if (t === "png" || t === "jpeg") exportImages(recto, verso, k, t);
    if (t === "pdf") await exportPDF(recto, verso, k);
    if (t === "print" && !imprimer(recto, verso, k)) toast("Autorisez les fenêtres pop-up pour imprimer.", "err");
  } catch (e) { toast("Export impossible : " + e.message, "err"); }
}));
$("#cardMail").addEventListener("click", async () => {
  const k = await saveCard();
  if (!k) return;
  const dest = k.email || byId[k.user_id]?.email;
  if (!dest) return toast("Renseignez l'e-mail du titulaire.", "err");
  if (!confirm(`Envoyer la carte ${k.numero} (PDF) à ${dest} ?`)) return;
  await new Promise(r => setTimeout(r, 400));
  try {
    const pdf = await pdfBase64($("#cardRecto"), $("#cardVerso"));
    const { error } = await sb.rpc("envoyer_carte", { p_carte: k.id, p_pdf: pdf });
    if (error) throw error;
    toast(`Carte envoyée à ${dest}.`);
  } catch (e) { toast("Envoi impossible : " + e.message, "err"); }
});
$("#cardDelete").addEventListener("click", async () => {
  if (!editingCard || !confirm(`Supprimer définitivement la carte ${editingCard.numero} ? (Pour l'invalider sans la supprimer, choisissez le statut « Révoquée ».)`)) return;
  const { error } = await sb.from("cartes").delete().eq("id", editingCard.id);
  if (error) return toast("Suppression impossible : " + error.message, "err");
  if (editingCard.photo) await sb.storage.from("photos-cartes").remove([editingCard.photo]);
  await journal("carte supprimée", editingCard.numero);
  cartes = cartes.filter(k => k.id !== editingCard.id);
  cardDlg.close();
  renderCards();
});

/* ---------- Newsletter ---------- */
const NEWS_ST = { actif: { fr: "Actif", c: "green" }, en_attente: { fr: "À confirmer", c: "orange" }, desabonne: { fr: "Désabonné", c: "red" } };
let abonnes = [], campagnes = [], newsLoaded = false, editingCamp = null;
const campDlg = $("#campDlg");

async function loadNews() {
  if (!can("newsletter")) return;
  const [a, c] = await Promise.all([
    sb.from("abonnes").select("*").order("created_at", { ascending: false }).limit(5000),
    sb.from("campagnes").select("*").order("created_at", { ascending: false }).limit(200)
  ]);
  if (a.error) return toast("Newsletter indisponible : exécutez schema-v4-newsletter.sql dans Supabase.", "err");
  abonnes = a.data || []; campagnes = c.data || [];
  newsLoaded = true;
  renderNews();
}
function renderNews() {
  const cnt = s => abonnes.filter(a => a.statut === s).length;
  $("#newsKpis").innerHTML = `
    <div class="kpi" style="--c:var(--green)"><i class="fa-solid fa-user-check"></i><b>${cnt("actif")}</b><small>Abonnés actifs</small></div>
    <div class="kpi" style="--c:var(--orange)"><i class="fa-solid fa-hourglass-half"></i><b>${cnt("en_attente")}</b><small>En attente de confirmation</small></div>
    <div class="kpi" style="--c:var(--navy)"><i class="fa-solid fa-paper-plane"></i><b>${campagnes.filter(c => c.envoye_at).length}</b><small>Campagnes envoyées</small></div>
    <div class="kpi" style="--c:var(--blue)"><i class="fa-solid fa-user-xmark"></i><b>${cnt("desabonne")}</b><small>Désabonnés</small></div>`;
  $("#campList").innerHTML = campagnes.length ? campagnes.map(c => `
    <button type="button" class="req" data-camp="${c.id}">
      <span class="req__icon"><i class="fa-solid ${c.envoye_at ? "fa-envelope-circle-check" : "fa-pen-to-square"}"></i></span>
      <span class="req__main"><b>${esc(c.sujet_fr)}</b><small>${c.envoye_at ? `Envoyée le ${fmtDateTime(c.envoye_at, "fr")} · ${c.destinataires} destinataire(s)` : `Brouillon · ${fmtDate(c.created_at, "fr")}`}</small></span>
      <span class="badge badge--${c.envoye_at ? "green" : "orange"}">${c.envoye_at ? "Envoyée" : "Brouillon"}</span>
    </button>`).join("") : `<div class="empty"><i class="fa-solid fa-envelope-open-text"></i><p>Aucune campagne. Cliquez sur « Nouvelle campagne ».</p></div>`;
  $$("[data-camp]", $("#campList")).forEach(b => b.addEventListener("click", () => openCamp(campagnes.find(c => c.id === b.dataset.camp))));
  const q = $("#subSearch").value.trim().toLowerCase(), st = $("#subStatut").value;
  const rows = abonnes.filter(a => (!st || a.statut === st) && (!q || a.email.includes(q)));
  $("#subList").innerHTML = rows.length ? `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>E-mail</th><th>Langue</th><th>Statut</th><th>Inscrit le</th><th></th></tr></thead>
      <tbody>${rows.slice(0, 300).map(a => `<tr><td>${esc(a.email)}</td><td>${a.langue.toUpperCase()}</td><td>${badge(NEWS_ST, a.statut, "fr")}</td><td>${fmtDate(a.created_at, "fr")}</td>
        <td class="actions"><button type="button" class="icon-act icon-act--red" data-unsub="${a.id}" aria-label="Retirer"><i class="fa-solid fa-user-minus"></i></button></td></tr>`).join("")}</tbody>
    </table></div>${rows.length > 300 ? `<p class="muted">300 premiers résultats affichés sur ${rows.length}. Utilisez la recherche ou l'export.</p>` : ""}`
    : `<div class="empty"><i class="fa-solid fa-users"></i><p>Aucun abonné pour le moment.</p></div>`;
  $$("[data-unsub]", $("#subList")).forEach(b => b.addEventListener("click", async () => {
    const a = abonnes.find(x => x.id === b.dataset.unsub);
    if (!confirm(`Supprimer définitivement ${a.email} de la liste ?`)) return;
    const { error } = await sb.from("abonnes").delete().eq("id", a.id);
    if (error) return toast("Suppression impossible : " + error.message, "err");
    await journal("abonné supprimé", a.email);
    abonnes = abonnes.filter(x => x.id !== a.id);
    renderNews();
  }));
}
["input", "change"].forEach(ev => { $("#subSearch").addEventListener(ev, renderNews); $("#subStatut").addEventListener(ev, renderNews); });
$("#subCsv").addEventListener("click", () => csv("acceep-abonnes.csv", abonnes, ["email", "langue", "statut", "source", "created_at", "confirme_at", "desabonne_at"]));

$$("#campLang button").forEach(b => b.addEventListener("click", () => {
  $$("#campLang button").forEach(x => x.classList.toggle("is-active", x === b));
  $$("[data-cl]", campDlg).forEach(d => { d.hidden = d.dataset.cl !== b.dataset.l; });
}));
function openCamp(c) {
  editingCamp = c || null;
  const sent = !!c?.envoye_at;
  $("#campDlgTitle").textContent = c ? (sent ? "Campagne envoyée" : "Modifier la campagne") : "Nouvelle campagne";
  $("#cSujetFr").value = c?.sujet_fr || ""; $("#cTexteFr").value = c?.contenu_fr || ""; $("#cBtnFr").value = c?.lien_texte_fr || "";
  $("#cSujetEn").value = c?.sujet_en || ""; $("#cTexteEn").value = c?.contenu_en || ""; $("#cBtnEn").value = c?.lien_texte_en || "";
  $("#cLien").value = c?.lien || "";
  $$("#campForm input, #campForm textarea").forEach(el => { el.disabled = sent; });
  $('#campForm button[type="submit"]').hidden = sent;
  $("#campSend").hidden = sent;
  $("#campDelete").hidden = !c;
  $$("#campForm .field").forEach(f => { f.classList.remove("is-invalid"); const s = $("small", f); if (s) s.textContent = ""; });
  $("#campLang button").click();
  campDlg.showModal();
}
$("#newCampaign").addEventListener("click", () => openCamp(null));

async function saveCamp() {
  const lien = $("#cLien").value.trim();
  const ok = [
    ferr($("#cSujetFr"), $("#cSujetFr").value.trim() ? "" : "Champ obligatoire."),
    ferr($("#cTexteFr"), $("#cTexteFr").value.trim() ? "" : "Champ obligatoire."),
    ferr($("#cLien"), !lien || /^https?:\/\//.test(lien) ? "" : "L'adresse doit commencer par https://")
  ].every(Boolean);
  if (!ok) { $("#campLang button").click(); return null; }
  const row = {
    sujet_fr: $("#cSujetFr").value.trim(), contenu_fr: $("#cTexteFr").value.trim(), lien_texte_fr: $("#cBtnFr").value.trim() || null,
    sujet_en: $("#cSujetEn").value.trim() || null, contenu_en: $("#cTexteEn").value.trim() || null, lien_texte_en: $("#cBtnEn").value.trim() || null,
    lien: lien || null
  };
  const q = editingCamp ? sb.from("campagnes").update(row).eq("id", editingCamp.id) : sb.from("campagnes").insert(row);
  const { data, error } = await q.select().single();
  if (error) { toast("Enregistrement impossible : " + error.message, "err"); return null; }
  if (editingCamp) Object.assign(editingCamp, data); else { campagnes.unshift(data); editingCamp = data; }
  $("#campDelete").hidden = false;
  renderNews();
  return data;
}
$("#campForm").addEventListener("submit", async e => { e.preventDefault(); if (await saveCamp()) toast("Brouillon enregistré."); });
$("#campTest").addEventListener("click", async () => {
  const c = editingCamp?.envoye_at ? editingCamp : await saveCamp();
  if (!c) return;
  const { error } = await sb.rpc("envoyer_newsletter", { p_campagne: c.id, p_test: true });
  if (error) return toast("Test impossible : " + error.message, "err");
  toast(`Test envoyé à ${user.email}.`);
});
$("#campSend").addEventListener("click", async () => {
  const c = await saveCamp();
  if (!c) return;
  const n = abonnes.filter(a => a.statut === "actif").length;
  if (!n) return toast("Aucun abonné actif pour le moment.", "err");
  if (!confirm(`Envoyer « ${c.sujet_fr} » à ${n} abonné(s) ? Cette action est définitive.`)) return;
  const { data, error } = await sb.rpc("envoyer_newsletter", { p_campagne: c.id, p_test: false });
  if (error) return toast("Envoi impossible : " + error.message, "err");
  campDlg.close();
  toast(`Campagne envoyée à ${data} abonné(s).`);
  loadNews();
});
$("#campDelete").addEventListener("click", async () => {
  if (!editingCamp || !confirm("Supprimer cette campagne ?")) return;
  const { error } = await sb.from("campagnes").delete().eq("id", editingCamp.id);
  if (error) return toast("Suppression impossible : " + error.message, "err");
  campagnes = campagnes.filter(c => c.id !== editingCamp.id);
  campDlg.close();
  renderNews();
});

/* ---------- Utilisateurs ---------- */
let userRole = "";
function renderUsers() {
  if (!can("utilisateurs")) return;
  $("#usersSub").textContent = isDG ? "Vous seul attribuez les rôles : ouvrez à chaque administrateur les départements dont il a la charge." : "Consultation uniquement : seul le Directeur Général modifie les accès.";
  const q = $("#userSearch").value.trim().toLowerCase();
  const rows = profils.filter(p =>
    (!userRole || (userRole === "staff" ? p.role !== "membre" : p.role === "membre" && p.type_compte === userRole)) &&
    (!q || [p.nom, p.prenom, p.email, p.organisation, p.telephone].join(" ").toLowerCase().includes(q)));
  const roleLbl = { dg: "Directeur Général", admin: "Admin", membre: "Membre" };
  $("#userList").innerHTML = rows.length ? `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Nom</th><th>Contact</th><th>Compte</th><th>Rôle</th><th>Rubriques</th><th>Inscrit le</th><th></th></tr></thead>
      <tbody>${rows.map(p => `<tr${p.actif ? "" : ' style="opacity:.55"'}>
        <td><b>${esc(fullName(p))}</b>${p.organisation ? `<br><small class="muted">${esc(p.organisation)}</small>` : ""}</td>
        <td>${esc(p.email || "")}${p.telephone ? `<br><small class="muted">${esc(p.telephone)}</small>` : ""}</td>
        <td>${typeOf(p.type_compte).fr}${p.pays ? `<br><small class="muted">${esc(p.pays)}</small>` : ""}</td>
        <td><span class="role-tag role-tag--${p.role}">${roleLbl[p.role]}</span>${p.actif ? "" : ' <span class="badge badge--red">Désactivé</span>'}</td>
        <td><small>${p.role === "dg" ? "Toutes" : p.role === "admin" ? esc(permList(p) || "Aucune") : "—"}</small></td>
        <td>${fmtDate(p.created_at, "fr")}</td>
        <td class="actions">${can("cartes") && p.role === "membre" ? `<button type="button" class="icon-act" data-card-user="${p.id}" aria-label="Carte professionnelle" title="Carte professionnelle"><i class="fa-solid fa-id-card"></i></button> ` : ""}${isDG && p.role !== "dg" ? `<button type="button" class="icon-act" data-user="${p.id}" aria-label="Modifier les droits" title="Droits"><i class="fa-solid fa-user-shield"></i></button>` : ""}</td></tr>`).join("")}</tbody>
    </table></div>` : `<div class="empty"><i class="fa-solid fa-users"></i><p>Aucun utilisateur.</p></div>`;
  $$("[data-user]", $("#userList")).forEach(b => b.addEventListener("click", () => openUser(byId[b.dataset.user])));
  $$("[data-card-user]", $("#userList")).forEach(b => b.addEventListener("click", () => cardForUser(b.dataset.cardUser)));
}
$("#userSearch").addEventListener("input", renderUsers);
$$("#userRole button").forEach(b => b.addEventListener("click", () => {
  userRole = b.dataset.r;
  $$("#userRole button").forEach(x => x.classList.toggle("is-active", x === b));
  renderUsers();
}));

const userDlg = $("#userDlg");
let editingUser = null;
const syncPerm = () => { $("#permBox").hidden = $("#uRoleSel").value !== "admin"; };
$("#uRoleSel").addEventListener("change", syncPerm);
function openUser(p) {
  if (!p || p.role === "dg") return;   // le compte du directeur n'est pas modifiable
  editingUser = p;
  $("#userDlgTitle").textContent = `Droits de ${fullName(p)}`;
  $("#userDlgInfo").textContent = [p.email, p.telephone, p.organisation].filter(Boolean).join(" · ");
  $("#uRoleSel").value = p.role === "admin" ? "admin" : "membre";
  $$("#permBox input").forEach(c => { c.checked = (p.permissions || []).includes(c.value); });
  $("#uActif").checked = p.actif;
  syncPerm();
  userDlg.showModal();
}
$("#userForm").addEventListener("submit", async e => {
  e.preventDefault();
  const p = editingUser;
  const role = $("#uRoleSel").value === "admin" ? "admin" : "membre";
  const permissions = role === "admin" ? $$("#permBox input:checked").map(c => c.value) : [];
  if (role === "admin" && !permissions.length) return toast("Cochez au moins un département pour cet administrateur.", "err");
  const patch = { role, permissions, actif: $("#uActif").checked };
  const { data, error } = await sb.from("profils").update(patch).eq("id", p.id).select().single();
  if (error) return toast("Modification impossible : " + error.message, "err");
  await journal("droits modifiés", fullName(p), { email: p.email, role: data.role, permissions: data.permissions, actif: data.actif });
  Object.assign(p, data);
  userDlg.close();
  toast("Droits enregistrés.");
  renderUsers();
});

/* ---------- Journal ---------- */
async function loadJournal() {
  if (!isDG) return;
  const { data, error } = await sb.from("journal").select("*").order("created_at", { ascending: false }).limit(200);
  if (error) return toast("Lecture du journal impossible : " + error.message, "err");
  $("#journalList").innerHTML = (data || []).length ? `
    <div class="table-wrap"><table class="table">
      <thead><tr><th>Date</th><th>Par</th><th>Action</th><th>Cible</th><th>Détails</th></tr></thead>
      <tbody>${data.map(j => `<tr><td>${fmtDateTime(j.created_at, "fr")}</td><td>${esc(fullName(byId[j.user_id]))}</td><td><b>${esc(j.action)}</b></td><td><small>${esc(j.cible || "")}</small></td>
        <td><small class="muted">${j.details ? esc(Object.entries(j.details).map(([k, v]) => `${k} : ${Array.isArray(v) ? v.join(", ") : v}`).join(" · ")) : ""}</small></td></tr>`).join("")}</tbody>
    </table></div>` : `<div class="empty"><i class="fa-solid fa-clock-rotate-left"></i><p>Aucune action enregistrée.</p></div>`;
}

/* ---------- Démarrage ---------- */
buildFilters("devis");
buildFilters("partenariats");
route();
await loadAll();
