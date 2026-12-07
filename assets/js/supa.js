/* =========================================================
   ACCEEP Group – Client Supabase partagé (espace client, gestion)
   Module ES : import { sb, session, profil, ... } from "./supa.js"
   ========================================================= */
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const CFG = window.ACCEEP_CONFIG || {};
export const sb = createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

export const $ = (s, ctx = document) => ctx.querySelector(s);
export const $$ = (s, ctx = document) => [...ctx.querySelectorAll(s)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const lang = () => (document.documentElement.lang === "en" ? "en" : "fr");

export async function session() {
  const { data } = await sb.auth.getSession();
  return data.session;
}

export async function profil() {
  const s = await session();
  if (!s) return null;
  const [{ data }, r] = await Promise.all([
    sb.from("profils").select("*").eq("id", s.user.id).maybeSingle(),
    sb.rpc("mon_role")
  ]);
  // Le rôle effectif est calculé par la base : seul le compte du directeur est « dg »
  if (data && !r.error && typeof r.data === "string") {
    data.role = r.data;
    if (r.data === "dg") data.actif = true;
    if (r.data !== "admin") data.permissions = [];
  }
  return data;
}

export const estStaff = p => !!p && p.actif && (p.role === "admin" || p.role === "dg");
export const aPermission = (p, perm) => !!p && p.actif && (p.role === "dg" || (p.role === "admin" && (p.permissions || []).includes(perm)));

export const fmtDate = (d, l = lang()) => new Date(d).toLocaleDateString(l === "en" ? "en-US" : "fr-FR", { day: "2-digit", month: "short", year: "numeric" });
export const fmtDateTime = (d, l = lang()) => new Date(d).toLocaleString(l === "en" ? "en-US" : "fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
export const fmtMoney = (n, cur = "USD", l = lang()) => new Intl.NumberFormat(l === "en" ? "en-US" : "fr-FR", { style: "currency", currency: cur, maximumFractionDigits: cur === "XOF" || cur === "CDF" ? 0 : 2 }).format(+n || 0);

/* Libellés partagés (FR / EN) */
export const STATUTS = {
  nouvelle: { fr: "Nouvelle", en: "New", c: "blue" },
  en_etude: { fr: "En étude", en: "Under review", c: "orange" },
  devis_envoye: { fr: "Devis envoyé", en: "Quote sent", c: "navy" },
  accepte: { fr: "Acceptée", en: "Accepted", c: "green" },
  en_cours: { fr: "En cours", en: "In progress", c: "orange" },
  termine: { fr: "Terminée", en: "Completed", c: "green" },
  refuse: { fr: "Refusée", en: "Declined", c: "red" }
};
export const TYPES = {
  projet: { fr: "Devis projet", en: "Project quote", i: "fa-solar-panel" },
  "devis-rapide": { fr: "Devis rapide", en: "Quick quote", i: "fa-bolt" },
  adhesion: { fr: "Adhésion", en: "Membership", i: "fa-handshake" },
  partenariat: { fr: "Partenariat", en: "Partnership", i: "fa-hand-holding-dollar" },
  message: { fr: "Question", en: "Question", i: "fa-envelope" }
};
export const VENTE_STATUTS = {
  devis: { fr: "Devis", en: "Quote", c: "blue" },
  commande: { fr: "Commandée", en: "Ordered", c: "orange" },
  payee: { fr: "Payée", en: "Paid", c: "green" },
  livree: { fr: "Livrée", en: "Delivered", c: "navy" },
  annulee: { fr: "Annulée", en: "Cancelled", c: "red" }
};
export const badge = (map, key, l = lang()) => {
  const v = map[key] || { fr: key, en: key, c: "blue" };
  return `<span class="badge badge--${v.c}">${esc(v[l])}</span>`;
};

/* Petite notification en bas d'écran */
export function toast(msg, type = "ok") {
  let box = $("#toasts");
  if (!box) { box = document.createElement("div"); box.id = "toasts"; box.setAttribute("role", "status"); document.body.appendChild(box); }
  const t = document.createElement("div");
  t.className = `toast toast--${type}`;
  t.innerHTML = `<i class="fa-solid ${type === "ok" ? "fa-circle-check" : "fa-triangle-exclamation"}"></i> ${esc(msg)}`;
  box.appendChild(t);
  setTimeout(() => t.classList.add("is-out"), 3600);
  setTimeout(() => t.remove(), 4200);
}

/* Documents d'une demande (bucket privé « dossiers ») */
export async function listerDocuments(demandeId) {
  const { data } = await sb.storage.from("dossiers").list(demandeId, { sortBy: { column: "created_at", order: "desc" } });
  return (data || []).filter(f => f.name !== ".emptyFolderPlaceholder");
}
export async function deposerDocument(demandeId, file) {
  const safe = file.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "_").slice(-120);
  return sb.storage.from("dossiers").upload(`${demandeId}/${Date.now()}_${safe}`, file, { upsert: false });
}
export async function lienDocument(demandeId, name) {
  const { data } = await sb.storage.from("dossiers").createSignedUrl(`${demandeId}/${name}`, 300);
  return data && data.signedUrl;
}
