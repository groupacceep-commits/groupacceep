/* =========================================================
   ACCEEP Group – Vitrine vidéo (page publique)
   Les vidéos publiées viennent de Supabase (table « vitrine ») ;
   sans vidéo publiée, la vitrine présente les vidéos de démonstration.
   ========================================================= */
import { MotionPlayer, poster, DEMOS, timeline } from "./motion.js";

const CFG = window.ACCEEP_CONFIG || {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const L = () => (document.documentElement.lang === "en" ? "en" : "fr");
const T = {
  fr: { all: "Toutes", sound: "Activer le son", mute: "Couper le son", play: "Lire la vidéo", pause: "Pause", copied: "Lien copié !", empty: "Aucune vidéo dans cette catégorie pour le moment.", views: "vues", now: "En lecture", by: "Proposé par" },
  en: { all: "All", sound: "Turn sound on", mute: "Mute", play: "Play video", pause: "Pause", copied: "Link copied!", empty: "No video in this category yet.", views: "views", now: "Now playing", by: "Proposed by" }
};
export const CATS = {
  projets: { fr: "Projets", en: "Projects" },
  machines: { fr: "Machines", en: "Machines" },
  energie: { fr: "Énergie", en: "Energy" },
  realisations: { fr: "Réalisations", en: "Achievements" },
  evenements: { fr: "Événements", en: "Events" }
};
const t = k => T[L()][k];
const title = it => (L() === "en" && it.titre_en) || it.titre_fr || "";
const desc = it => (L() === "en" && it.description_en) || it.description_fr || "";
const ytId = url => { const m = String(url || "").match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : ""; };
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const canvas = $("#vtCanvas"), video = $("#vtVideo"), yt = $("#vtYt"), stage = $("#vtStage");
let items = [], current = null, cat = "", soundOn = false;
const thumbs = new Map();

const player = new MotionPlayer(canvas, { scenes: [] }, {
  lang: L(), loop: true,
  onTime: (tt, total) => { $("#vtSeek").value = Math.round(tt / total * 1000); $("#vtTime").textContent = `${fmt(tt)} / ${fmt(total)}`; },
  onState: on => {
    $("#vtPlay").innerHTML = `<i class="fa-solid ${on ? "fa-pause" : "fa-play"}"></i>`;
    $("#vtPlay").setAttribute("aria-label", on ? t("pause") : t("play"));
    stage.classList.toggle("is-playing", on);
  }
});

async function fetchItems() {
  try {
    const r = await fetch(`${CFG.supabaseUrl}/rest/v1/vitrine?select=*&publie=eq.true&order=vedette.desc,ordre.asc,created_at.desc`, { headers: { apikey: CFG.supabaseAnonKey } });
    if (r.ok) { const d = await r.json(); if (Array.isArray(d) && d.length) return d; }
  } catch (e) { /* hors ligne ou table pas encore créée */ }
  return DEMOS.map(d => ({ ...d, type: "motion", format: "16:9", publie: true, demo: true }));
}

function countView(it) {
  if (it.demo || it._counted) return;
  it._counted = true;
  fetch(`${CFG.supabaseUrl}/rest/v1/rpc/vitrine_vue`, { method: "POST", headers: { apikey: CFG.supabaseAnonKey, "Content-Type": "application/json" }, body: JSON.stringify({ p_id: it.id }) }).catch(() => {});
}

function stopAll() {
  player.pause();
  video.pause();
  yt.innerHTML = "";
}

function select(it, { autoplay = true, scroll = false } = {}) {
  stopAll();
  current = it;
  // Sur téléphone, une publicité animée 16:9 est redessinée en carré : textes plus grands, plus lisibles
  const shown = it.type === "motion" && (it.format || "16:9") === "16:9" && matchMedia("(max-width: 600px)").matches ? "1:1" : (it.format || "16:9");
  const fmtCls = shown === "9:16" ? "is-portrait" : shown === "1:1" ? "is-square" : "";
  stage.className = `vt-stage ${fmtCls}`;
  canvas.hidden = it.type !== "motion";
  video.hidden = it.type !== "video";
  yt.hidden = it.type !== "youtube";
  $("#vtCtrl").hidden = it.type !== "motion";
  $("#vtBig").hidden = it.type !== "motion";
  if (it.type === "motion") {
    player.setFormat(shown, true);
    player.setSpec(it.spec || { scenes: [] }, true);
    player.setLang(L());
    player.seek(0);
    player.ready.then(() => { player.render(); if (autoplay) player.play(); });
  } else if (it.type === "video") {
    video.src = it.video_url;
    if (it.poster) video.poster = it.poster; else video.removeAttribute("poster");
    if (autoplay) { video.muted = true; video.play().catch(() => {}); }
  } else {
    const id = ytId(it.video_url);
    yt.innerHTML = id ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1${autoplay ? "&autoplay=1&mute=1" : ""}" title="${esc(title(it))}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="lazy"></iframe>` : "";
  }
  renderInfo();
  renderGrid();
  if (scroll) document.getElementById("vtPlayer").scrollIntoView({ behavior: "smooth", block: "start" });
  if (it.id && history.replaceState) history.replaceState(null, "", `#v=${encodeURIComponent(it.id)}`);
}

function renderInfo() {
  if (!current) return;
  $("#vtTitle").textContent = title(current);
  $("#vtDesc").textContent = desc(current);
  $("#vtBy").hidden = !current.auteur;
  $("#vtBy").innerHTML = current.auteur ? `<i class="fa-solid fa-user-check"></i> ${t("by")} <b>${esc(current.auteur)}</b>` : "";
  $("#vtCat").textContent = CATS[current.categorie] ? CATS[current.categorie][L()] : (current.categorie || "");
}

function renderFilters() {
  const used = [...new Set(items.map(i => i.categorie).filter(Boolean))];
  const list = [["", t("all")], ...used.map(c => [c, CATS[c] ? CATS[c][L()] : c])];
  $("#vtFilters").innerHTML = list.map(([k, lbl]) => `<button type="button" role="tab" aria-selected="${k === cat}" class="${k === cat ? "is-active" : ""}" data-cat="${esc(k)}">${esc(lbl)}</button>`).join("");
}

async function thumbOf(it) {
  const key = `${it.id}|${L()}`;
  if (thumbs.has(key)) return thumbs.get(key);
  let src = it.poster || "";
  if (!src && it.type === "youtube") { const id = ytId(it.video_url); if (id) src = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`; }
  if (!src && it.type === "motion") src = await poster(it.spec || { scenes: [] }, { lang: L(), format: "16:9", width: 480 }).catch(() => "");
  thumbs.set(key, src);
  return src;
}

function renderGrid() {
  const list = items.filter(i => !cat || i.categorie === cat);
  const grid = $("#vtGrid");
  if (!list.length) { grid.innerHTML = `<p class="vt-empty"><i class="fa-regular fa-circle-play"></i> ${t("empty")}</p>`; return; }
  grid.innerHTML = list.map(it => {
    const dur = it.type === "motion" ? fmt(timeline(it.spec || { scenes: [] }).total) : (it.type === "youtube" ? "YouTube" : "");
    const on = current && current.id === it.id;
    return `<button type="button" class="vt-card${on ? " is-current" : ""}" data-id="${esc(it.id)}">
      <span class="vt-card__img"><img alt="" data-thumb="${esc(it.id)}"><span class="vt-card__play"><i class="fa-solid ${on ? "fa-volume-high" : "fa-play"}"></i></span>${dur ? `<span class="vt-card__dur">${dur}</span>` : ""}</span>
      <span class="vt-card__body">${CATS[it.categorie] ? `<small>${esc(CATS[it.categorie][L()])}</small>` : ""}<strong>${esc(title(it))}</strong>${on ? `<em>${t("now")}</em>` : ""}</span>
    </button>`;
  }).join("");
  // Vignettes générées l'une après l'autre (fluide sur téléphone)
  (async () => {
    for (const it of list) {
      const src = await thumbOf(it);
      const img = grid.querySelector(`img[data-thumb="${CSS.escape(String(it.id))}"]`);
      if (img && src) img.src = src;
    }
  })();
}

/* ---------- Commandes ---------- */
$("#vtGrid").addEventListener("click", e => {
  const b = e.target.closest("[data-id]");
  if (!b) return;
  const it = items.find(i => String(i.id) === b.dataset.id);
  if (it) { select(it, { autoplay: true, scroll: true }); countView(it); }
});
$("#vtFilters").addEventListener("click", e => {
  const b = e.target.closest("[data-cat]");
  if (!b) return;
  cat = b.dataset.cat;
  renderFilters(); renderGrid();
});
const togglePlay = () => { player.toggle(); if (current) countView(current); };
$("#vtPlay").addEventListener("click", togglePlay);
$("#vtBig").addEventListener("click", () => {
  if (!soundOn) setSound(true);
  player.seek(0); player.play();
  if (current) countView(current);
});
canvas.addEventListener("click", togglePlay);
$("#vtSeek").addEventListener("input", e => player.seek(e.target.value / 1000 * player.duration));
function setSound(on) {
  soundOn = on;
  player.setSound(on);
  stage.classList.toggle("has-sound", on);
  $("#vtSound").innerHTML = `<i class="fa-solid ${on ? "fa-volume-high" : "fa-volume-xmark"}"></i>`;
  $("#vtSound").setAttribute("aria-label", on ? t("mute") : t("sound"));
}
$("#vtSound").addEventListener("click", () => setSound(!soundOn));
$("#vtFull").addEventListener("click", () => {
  const el = stage;
  if (document.fullscreenElement) document.exitFullscreen();
  else (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
});
$("#vtShare").addEventListener("click", async () => {
  const url = location.href.split("#")[0] + (current && current.id ? `#v=${encodeURIComponent(current.id)}` : "");
  const data = { title: current ? title(current) : "ACCEEP Group", url };
  try {
    if (navigator.share) { await navigator.share(data); return; }
    await navigator.clipboard.writeText(url);
    const s = $("#vtShare span"); const old = s.textContent; s.textContent = t("copied"); setTimeout(() => { s.textContent = old; }, 2000);
  } catch (e) { /* partage annulé */ }
});
// Lecture automatique seulement quand le lecteur est visible
new IntersectionObserver(es => es.forEach(en => {
  if (!current || current.type !== "motion") return;
  if (en.isIntersecting) { if (!player.playing && !stage.dataset.paused) player.play(); }
  else if (player.playing) player.pause();
}), { threshold: .35 }).observe(stage);
$("#vtPlay").addEventListener("click", () => { stage.dataset.paused = player.playing ? "" : "1"; });
document.addEventListener("acceep:lang", () => {
  player.setLang(L());
  renderInfo(); renderFilters(); renderGrid();
  setSound(soundOn);
});

/* ---------- Démarrage ---------- */
items = await fetchItems();
const wanted = decodeURIComponent((location.hash.match(/v=([^&]+)/) || [])[1] || "");
renderFilters();
select(items.find(i => String(i.id) === wanted) || items[0], { autoplay: !matchMedia("(prefers-reduced-motion: reduce)").matches });
