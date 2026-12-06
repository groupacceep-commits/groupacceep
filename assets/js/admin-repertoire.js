/* =========================================================
   ACCEEP Group – Répertoire des contacts (gestion)
   Une ligne par personne, alimentée automatiquement :
     • comptes inscrits (profils) – dès l'inscription
     • personnes ayant écrit via les formulaires du site sans compte
     • abonnés à la newsletter (si le département Newsletter est ouvert)
   Tri, recherche, sélection, copie des e-mails / numéros, e-mail groupé,
   modification, export Excel, Word, PDF, JPEG, texte et CSV.
   ========================================================= */

const TYPES = {
  client: { l: "Client", c: "green" },
  particulier: { l: "Particulier", c: "orange" },
  partenaire: { l: "Partenaire", c: "blue" }
};
const SOURCES = { compte: "Compte inscrit", formulaire: "Formulaire (sans compte)", newsletter: "Newsletter seule" };
const SOURCES_COURT = { compte: "Compte", formulaire: "Formulaire", newsletter: "Newsletter" };
const ROLES = { dg: "Directeur Général", admin: "Administrateur", membre: "Membre" };
const NEWS = { actif: "Abonné", en_attente: "En attente", desabonne: "Désabonné" };

// Colonnes du tableau et des exports
const COLS = [
  { k: "n", l: "N°" },
  { k: "inscrit", l: "Inscrit le" },
  { k: "sourceL", l: "Origine" },
  { k: "typeL", l: "Type" },
  { k: "nom", l: "Nom" },
  { k: "prenom", l: "Prénom(s)" },
  { k: "email", l: "E-mail" },
  { k: "telephone", l: "Téléphone" },
  { k: "organisation", l: "Organisation" },
  { k: "pays", l: "Pays" },
  { k: "roleL", l: "Rôle" },
  { k: "statut", l: "Statut" },
  { k: "nbDemandes", l: "Demandes" },
  { k: "newsL", l: "Newsletter" }
];

const lib = {};
function loadScript(src) {
  if (!lib[src]) lib[src] = new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => { delete lib[src]; ko(new Error("Chargement impossible : " + src)); };
    document.head.appendChild(s);
  });
  return lib[src];
}
const XLSX_SRC = "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js";
const PDF_SRC = "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js";
const PDF_TABLE_SRC = "https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js";

const dt = d => d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
const normMail = e => String(e || "").trim().toLowerCase();
const normTel = t => String(t || "").replace(/[^\d+]/g, "");

function download(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

export function initRepertoire(ctx) {
  const { sb, $, $$, esc, toast, journal, can, isDG, getData, reload } = ctx;
  let contacts = [], abonnes = [], newsLoaded = false;
  const st = { q: "", type: "", sort: "inscrit_at", dir: -1, sel: new Set() };

  /* ---------- Construction de la liste ---------- */
  function build() {
    const { profils, demandes } = getData();
    const list = [];
    const byMail = new Map(), byTel = new Map();
    const index = c => {
      if (c.email) byMail.set(normMail(c.email), c);
      if (c.telephone) byTel.set(normTel(c.telephone), c);
    };
    const find = (email, tel) => (email && byMail.get(normMail(email))) || (tel && normTel(tel).length >= 6 && byTel.get(normTel(tel))) || null;

    // 1. Comptes inscrits
    profils.forEach(p => {
      const c = {
        key: "p:" + p.id, source: "compte", profil: p, demandeIds: [],
        inscrit_at: p.created_at, type: p.type_compte, nom: p.nom || "", prenom: p.prenom || "",
        email: p.email || "", telephone: p.telephone || "", organisation: p.organisation || "", pays: p.pays || "",
        role: p.role, actif: p.actif, nbDemandes: 0, news: ""
      };
      list.push(c); index(c);
    });
    const byUser = new Map(list.map(c => [c.profil.id, c]));

    // 2. Demandes : rattachées au compte, sinon contact « formulaire »
    [...demandes].sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).forEach(d => {
      let c = d.user_id ? byUser.get(d.user_id) : find(d.email, d.telephone);
      if (!c) {
        c = {
          key: "d:" + d.id, source: "formulaire", profil: null, demandeIds: [],
          inscrit_at: d.created_at, type: ["adhesion", "partenariat"].includes(d.type) ? "partenaire" : "client",
          nom: d.nom || "", prenom: d.prenom || "", email: d.email || "", telephone: d.telephone || "",
          organisation: d.organisation || "", pays: d.pays || "", role: "", actif: true, nbDemandes: 0, news: ""
        };
        list.push(c); index(c);
      }
      c.nbDemandes++;
      if (c.source === "formulaire") c.demandeIds.push(d.id);
      // Compléter ce qui manque avec les informations des formulaires
      ["telephone", "organisation", "pays", "email"].forEach(k => { if (!c[k] && d[k]) c[k] = d[k]; });
    });

    // 3. Newsletter
    abonnes.forEach(a => {
      let c = find(a.email);
      if (!c) {
        c = {
          key: "n:" + a.id, source: "newsletter", profil: null, demandeIds: [], inscrit_at: a.created_at, type: "",
          nom: "", prenom: "", email: a.email, telephone: "", organisation: "", pays: "", role: "", actif: true, nbDemandes: 0, news: ""
        };
        list.push(c); index(c);
      }
      c.news = a.statut;
    });

    // Champs d'affichage
    list.forEach(c => {
      c.inscrit = dt(c.inscrit_at);
      c.sourceL = SOURCES[c.source];
      c.typeL = TYPES[c.type]?.l || "—";
      c.roleL = c.source === "compte" ? (ROLES[c.role] || c.role) : "—";
      c.statut = c.source === "compte" ? (c.actif ? "Actif" : "Désactivé") : "—";
      c.newsL = NEWS[c.news] || (newsLoaded ? "Non" : "—");
    });
    // N° d'ordre d'arrivée (le plus ancien = 1)
    [...list].sort((a, b) => new Date(a.inscrit_at) - new Date(b.inscrit_at)).forEach((c, i) => { c.n = i + 1; });
    contacts = list;
  }

  async function load() {
    if (can("newsletter")) {
      const { data, error } = await sb.from("abonnes").select("id, created_at, email, statut").order("created_at", { ascending: false }).limit(5000);
      if (!error) { abonnes = data || []; newsLoaded = true; }
    }
    build();
    render();
  }

  /* ---------- Filtre, tri, rendu ---------- */
  function visible() {
    const q = st.q.toLowerCase();
    const rows = contacts.filter(c => {
      if (st.type === "equipe") { if (!(c.source === "compte" && c.role !== "membre")) return false; }
      else if (st.type === "formulaire" || st.type === "newsletter") { if (c.source !== st.type) return false; }
      else if (st.type) { if (!(c.source === "compte" && c.role === "membre" && c.type === st.type)) return false; }
      return !q || [c.nom, c.prenom, c.email, c.telephone, c.organisation, c.pays, c.typeL].join(" ").toLowerCase().includes(q);
    });
    const k = st.sort, dir = st.dir;
    rows.sort((a, b) => {
      const va = k === "inscrit_at" ? new Date(a[k]) : (typeof a[k] === "number" ? a[k] : String(a[k] || "").toLowerCase());
      const vb = k === "inscrit_at" ? new Date(b[k]) : (typeof b[k] === "number" ? b[k] : String(b[k] || "").toLowerCase());
      return va < vb ? -dir : va > vb ? dir : 0;
    });
    return rows;
  }
  // Lignes concernées par une action : la sélection, sinon toute la liste affichée
  function targets() {
    const rows = visible();
    const chosen = rows.filter(c => st.sel.has(c.key));
    return chosen.length ? chosen : rows;
  }

  const SORTABLE = { n: "n", inscrit: "inscrit_at", typeL: "typeL", nom: "nom", prenom: "prenom", email: "email", organisation: "organisation", pays: "pays", nbDemandes: "nbDemandes" };
  const waLink = tel => { const d = normTel(tel).replace(/^\+/, "").replace(/^00/, ""); return d.length >= 8 ? `https://wa.me/${d}` : ""; };

  function render() {
    const rows = visible();
    const box = $("#repList");
    $("#repCount").textContent = `${rows.length} contact${rows.length > 1 ? "s" : ""}` + (st.sel.size ? ` · ${st.sel.size} sélectionné${st.sel.size > 1 ? "s" : ""}` : "");
    const cnt = { all: contacts.length, recents: contacts.filter(c => Date.now() - new Date(c.inscrit_at) < 7 * 864e5).length };
    $("#repStats").textContent = `${cnt.all} au total · ${cnt.recents} nouveau${cnt.recents > 1 ? "x" : ""} cette semaine`;
    if (!rows.length) { box.innerHTML = `<div class="empty"><i class="fa-solid fa-address-book"></i><p>Aucun contact.</p></div>`; return; }
    const arrow = k => SORTABLE[k] === st.sort ? (st.dir > 0 ? " ▲" : " ▼") : "";
    const allOn = rows.every(c => st.sel.has(c.key));
    box.innerHTML = `<div class="table-wrap"><table class="table rep-table">
      <thead><tr><th><input type="checkbox" id="repAll" aria-label="Tout sélectionner" ${allOn ? "checked" : ""}></th>
        ${COLS.map(c => `<th${SORTABLE[c.k] ? ` class="sortable" data-sort="${SORTABLE[c.k]}"` : ""}>${esc(c.l)}${arrow(c.k)}</th>`).join("")}<th></th></tr></thead>
      <tbody>${rows.map(c => `<tr data-key="${esc(c.key)}" class="${st.sel.has(c.key) ? "is-sel" : ""}${c.source === "compte" && !c.actif ? " is-off" : ""}">
        <td><input type="checkbox" data-sel aria-label="Sélectionner" ${st.sel.has(c.key) ? "checked" : ""}></td>
        <td>${c.n}</td>
        <td class="nowrap">${esc(c.inscrit)}</td>
        <td title="${esc(SOURCES[c.source])}">${esc(SOURCES_COURT[c.source])}</td>
        <td>${c.type ? `<span class="badge badge--${TYPES[c.type]?.c || "blue"}">${esc(c.typeL)}</span>` : "—"}</td>
        <td><b>${esc(c.nom)}</b></td>
        <td>${esc(c.prenom)}</td>
        <td>${c.email ? `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : "—"}</td>
        <td class="nowrap">${c.telephone ? `<a href="tel:${esc(normTel(c.telephone))}">${esc(c.telephone)}</a>` : "—"}</td>
        <td>${esc(c.organisation) || "—"}</td>
        <td>${esc(c.pays) || "—"}</td>
        <td>${esc(c.roleL)}</td>
        <td>${esc(c.statut)}</td>
        <td>${c.nbDemandes}</td>
        <td>${esc(c.newsL)}</td>
        <td class="actions nowrap">
          ${c.email ? `<a class="icon-act" href="mailto:${esc(c.email)}" title="Écrire un e-mail" aria-label="Écrire un e-mail"><i class="fa-regular fa-envelope"></i></a>` : ""}
          ${waLink(c.telephone) ? `<a class="icon-act" href="${waLink(c.telephone)}" target="_blank" rel="noopener" title="WhatsApp" aria-label="WhatsApp"><i class="fa-brands fa-whatsapp"></i></a>` : ""}
          ${editable(c) ? `<button type="button" class="icon-act" data-edit title="Modifier" aria-label="Modifier"><i class="fa-solid fa-pen"></i></button>` : ""}
        </td></tr>`).join("")}</tbody></table></div>`;
    $("#repAll").addEventListener("change", e => { rows.forEach(c => e.target.checked ? st.sel.add(c.key) : st.sel.delete(c.key)); render(); });
    $$("[data-sel]", box).forEach(cb => cb.addEventListener("change", () => {
      const k = cb.closest("tr").dataset.key;
      cb.checked ? st.sel.add(k) : st.sel.delete(k);
      render();
    }));
    $$("th.sortable", box).forEach(th => th.addEventListener("click", () => {
      const k = th.dataset.sort;
      st.dir = st.sort === k ? -st.dir : (k === "inscrit_at" || k === "nbDemandes" || k === "n" ? -1 : 1);
      st.sort = k;
      render();
    }));
    $$("[data-edit]", box).forEach(b => b.addEventListener("click", () => openEdit(contacts.find(c => c.key === b.closest("tr").dataset.key))));
  }

  /* ---------- Modification ---------- */
  // Comptes : le DG seul (règle Supabase). Contacts de formulaire : l'équipe qui traite ces demandes.
  const editable = c => (c.source === "compte" && isDG) || (c.source === "formulaire" && c.demandeIds.length > 0);
  const dlg = $("#repDlg");
  let editing = null;
  function openEdit(c) {
    if (!c || !editable(c)) return;
    editing = c;
    $("#repDlgTitle").textContent = `Modifier : ${[c.prenom, c.nom].filter(Boolean).join(" ") || c.email || "contact"}`;
    $("#repDlgInfo").textContent = c.source === "compte"
      ? `Compte inscrit le ${c.inscrit}. L'adresse e-mail de connexion ne se modifie pas ici.`
      : `Contact venu des formulaires (${c.demandeIds.length} demande${c.demandeIds.length > 1 ? "s" : ""}) : la modification s'applique à ses demandes.`;
    $("#rNom").value = c.nom; $("#rPrenom").value = c.prenom; $("#rEmail").value = c.email;
    $("#rTel").value = c.telephone; $("#rOrg").value = c.organisation; $("#rPays").value = c.pays;
    $("#rType").value = c.type || "client";
    $("#rEmail").disabled = c.source === "compte";
    $("#rTypeField").hidden = c.source !== "compte";
    dlg.showModal();
  }
  $("#repForm").addEventListener("submit", async e => {
    e.preventDefault();
    const c = editing;
    if (!c) return;
    const v = id => $(id).value.trim();
    if (v("#rNom").length < 2 || v("#rPrenom").length < 2) return toast("Nom et prénom : 2 caractères minimum.", "err");
    let error, data;
    if (c.source === "compte") {
      ({ error, data } = await sb.from("profils").update({
        nom: v("#rNom"), prenom: v("#rPrenom"), telephone: v("#rTel") || null, organisation: v("#rOrg") || null,
        pays: v("#rPays") || null, type_compte: $("#rType").value
      }).eq("id", c.profil.id).select("id"));
    } else {
      if (!v("#rTel")) return toast("Le téléphone est obligatoire pour un contact de formulaire.", "err");
      ({ error, data } = await sb.from("demandes").update({
        nom: v("#rNom"), prenom: v("#rPrenom"), email: v("#rEmail") || null, telephone: v("#rTel"),
        organisation: v("#rOrg") || null, pays: v("#rPays") || null
      }).in("id", c.demandeIds).select("id"));
    }
    if (error) return toast("Modification impossible : " + error.message, "err");
    // Aucune ligne modifiée : la base a refusé (droits insuffisants)
    if (!data || !data.length) return toast("Modification refusée : ce contact relève d'un département qui ne vous est pas ouvert.", "err");
    await journal("contact modifié", [v("#rPrenom"), v("#rNom")].join(" "), { origine: SOURCES[c.source] });
    dlg.close();
    toast("Contact mis à jour.");
    await reload();
  });

  /* ---------- Copier, écrire ---------- */
  async function copy(text, what) {
    if (!text) return toast(`Aucun ${what} dans la liste.`, "err");
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand("copy"); ta.remove();
    }
    toast(`${text.split(/[,\n]/).filter(Boolean).length} ${what}${text.includes(",") || text.includes("\n") ? "s" : ""} copié(s).`);
  }
  const uniq = a => [...new Set(a.filter(Boolean))];
  $("#repCopyMail").addEventListener("click", () => copy(uniq(targets().map(c => c.email.trim())).join(", "), "e-mail"));
  $("#repCopyTel").addEventListener("click", () => copy(uniq(targets().map(c => c.telephone.trim())).join("\n"), "numéro"));
  $("#repMail").addEventListener("click", () => {
    const mails = uniq(targets().map(c => c.email.trim()));
    if (!mails.length) return toast("Aucune adresse e-mail dans la liste.", "err");
    const href = `mailto:?bcc=${mails.map(encodeURIComponent).join(",")}`;
    if (href.length > 1900) {
      copy(mails.join(", "), "e-mail");
      toast("Liste trop longue pour la messagerie : les adresses sont copiées, collez-les en Cci.");
      return;
    }
    location.href = href;
  });

  /* ---------- Exports ---------- */
  const table = rows => rows.map(c => COLS.map(col => c[col.k] ?? ""));
  const title = () => `Répertoire des contacts ACCEEP Group – ${dt(new Date())}`;

  async function exportXlsx(rows) {
    await loadScript(XLSX_SRC);
    const X = window.XLSX;
    const ws = X.utils.aoa_to_sheet([COLS.map(c => c.l), ...table(rows)]);
    ws["!cols"] = COLS.map(c => ({ wch: { n: 5, inscrit: 17, email: 30, nom: 18, prenom: 18, organisation: 24, sourceL: 24 }[c.k] || 13 }));
    ws["!autofilter"] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: COLS.length - 1 } }) };
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, ws, "Contacts");
    X.writeFile(wb, `acceep-contacts-${stamp()}.xlsx`);
  }
  function exportWord(rows) {
    const th = COLS.map(c => `<th>${esc(c.l)}</th>`).join("");
    const tr = table(rows).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join("")}</tr>`).join("");
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8">
      <style>@page{size:29.7cm 21cm;mso-page-orientation:landscape;margin:1.2cm}body{font-family:Calibri,Arial,sans-serif;font-size:9pt}
      h1{font-size:14pt;color:#002B4F}table{border-collapse:collapse;width:100%}th{background:#002B4F;color:#fff;text-align:left}
      th,td{border:1px solid #c9d1d9;padding:3px 5px;vertical-align:top}tr:nth-child(even) td{background:#f5f8f2}</style></head>
      <body><h1>${esc(title())}</h1><p>${rows.length} contact(s)</p><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></body></html>`;
    download(`acceep-contacts-${stamp()}.doc`, new Blob(["﻿" + html], { type: "application/msword" }));
  }
  function exportTxt(rows) {
    const lines = [title(), `${rows.length} contact(s)`, ""];
    rows.forEach(c => {
      lines.push("------------------------------------------------------------");
      COLS.forEach(col => { const v = c[col.k]; if (v !== "" && v != null && v !== "—") lines.push(`${col.l.padEnd(14)}: ${v}`); });
    });
    download(`acceep-contacts-${stamp()}.txt`, new Blob(["﻿" + lines.join("\r\n")], { type: "text/plain;charset=utf-8" }));
  }
  function exportCsv(rows) {
    const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const text = "﻿" + [COLS.map(c => cell(c.l)).join(";"), ...table(rows).map(r => r.map(cell).join(";"))].join("\r\n");
    download(`acceep-contacts-${stamp()}.csv`, new Blob([text], { type: "text/csv;charset=utf-8" }));
  }
  async function exportPdf(rows) {
    await loadScript(PDF_SRC);
    await loadScript(PDF_TABLE_SRC);
    const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    doc.setFontSize(13); doc.setTextColor(0, 43, 79);
    doc.text(title(), 10, 12);
    doc.setFontSize(9); doc.setTextColor(100);
    doc.text(`${rows.length} contact(s)`, 10, 17);
    doc.autoTable({
      head: [COLS.map(c => c.l)], body: table(rows).map(r => r.map(String)), startY: 21, margin: { left: 8, right: 8 },
      styles: { fontSize: 6.5, cellPadding: 1.2, overflow: "linebreak" },
      headStyles: { fillColor: [0, 43, 79], textColor: 255 }, alternateRowStyles: { fillColor: [245, 248, 242] },
      didDrawPage: d => { doc.setFontSize(7); doc.setTextColor(150); doc.text(`ACCEEP Group – page ${d.pageNumber}`, 287, 205, { align: "right" }); }
    });
    doc.save(`acceep-contacts-${stamp()}.pdf`);
  }
  async function exportJpeg(rows) {
    const MAX = 600;
    if (rows.length > MAX) { toast(`Image limitée aux ${MAX} premières lignes : utilisez le PDF ou Excel pour la liste complète.`, "err"); rows = rows.slice(0, MAX); }
    await (document.fonts ? document.fonts.ready : Promise.resolve());
    const cols = COLS.map(c => ({ ...c, w: { n: 44, inscrit: 140, sourceL: 170, typeL: 96, nom: 150, prenom: 150, email: 250, telephone: 150, organisation: 190, pays: 110, roleL: 140, statut: 90, nbDemandes: 86, newsL: 100 }[c.k] || 110 }));
    const W = cols.reduce((s, c) => s + c.w, 0) + 40, RH = 30, HEAD = 90;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = HEAD + RH * (rows.length + 1) + 30;
    const g = cv.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = "#002B4F"; g.font = "700 22px Montserrat, Arial, sans-serif"; g.fillText(title(), 20, 40);
    g.fillStyle = "#666b70"; g.font = "400 14px 'Open Sans', Arial, sans-serif"; g.fillText(`${rows.length} contact(s)`, 20, 66);
    const fit = (txt, w) => { let s = String(txt ?? ""); if (g.measureText(s).width <= w) return s; while (s && g.measureText(s + "…").width > w) s = s.slice(0, -1); return s + "…"; };
    let y = HEAD;
    g.fillStyle = "#002B4F"; g.fillRect(20, y, W - 40, RH);
    g.fillStyle = "#fff"; g.font = "700 13px 'Open Sans', Arial, sans-serif";
    let x = 20; cols.forEach(c => { g.fillText(fit(c.l, c.w - 10), x + 6, y + 20); x += c.w; });
    g.font = "400 13px 'Open Sans', Arial, sans-serif";
    table(rows).forEach((r, i) => {
      y += RH;
      g.fillStyle = i % 2 ? "#f5f8f2" : "#fff"; g.fillRect(20, y, W - 40, RH);
      g.fillStyle = "#1d2430";
      x = 20; r.forEach((v, j) => { g.fillText(fit(v, cols[j].w - 10), x + 6, y + 20); x += cols[j].w; });
    });
    g.strokeStyle = "#e4e8e2"; g.strokeRect(20, HEAD, W - 40, RH * (rows.length + 1));
    cv.toBlob(b => download(`acceep-contacts-${stamp()}.jpg`, b), "image/jpeg", 0.92);
  }
  const EXPORTS = { xlsx: exportXlsx, doc: exportWord, pdf: exportPdf, jpg: exportJpeg, txt: exportTxt, csv: exportCsv };
  $$("[data-rep-export]").forEach(b => b.addEventListener("click", async () => {
    const rows = targets();
    if (!rows.length) return toast("Aucun contact à exporter.", "err");
    b.closest("details")?.removeAttribute("open");
    try {
      await EXPORTS[b.dataset.repExport](rows);
      await journal("répertoire exporté", b.dataset.repExport.toUpperCase(), { contacts: rows.length });
    } catch (e) { toast("Export impossible : " + e.message, "err"); }
  }));

  /* ---------- Filtres ---------- */
  $("#repSearch").addEventListener("input", e => { st.q = e.target.value.trim(); render(); });
  $$("#repType button").forEach(b => b.addEventListener("click", () => {
    st.type = b.dataset.r;
    $$("#repType button").forEach(x => x.classList.toggle("is-active", x === b));
    render();
  }));
  $("#repClear").addEventListener("click", () => { st.sel.clear(); render(); });
  $("#repRefresh").addEventListener("click", async () => { await reload(); toast("Répertoire actualisé."); });

  return {
    load,                    // à l'ouverture de l'écran (relit la newsletter)
    refresh() { build(); if (!$("#repList").closest(".view").hidden) render(); }   // après rechargement des données
  };
}
