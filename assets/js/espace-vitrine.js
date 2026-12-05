/* =========================================================
   ACCEEP Group – Espace membre : proposer une vidéo pour la Vitrine
   La proposition arrive en brouillon dans le logiciel de gestion ;
   l'équipe la valide avant publication.
   ========================================================= */
import { sb, $, $$, esc, lang, profil, fmtDate, toast } from "./supa.js";
import { MotionPlayer, autoScenes } from "./motion.js";

const M = {
  fr: {
    pending: "En attente de validation", accepted: "Publiée", refused: "Non retenue", none: "Aucune proposition pour le moment.",
    sent: "Merci ! Votre proposition a été envoyée à l'équipe ACCEEP.", req: "Champ obligatoire.", rights: "Merci de cocher cette case.",
    imgs: "Ajoutez au moins une photo.", tooMany: "8 photos au maximum.", imgBig: "Photo trop lourde (15 Mo max.).",
    vid: "Choisissez un fichier vidéo.", vidBig: "Vidéo trop lourde : 50 Mo maximum. Vous pouvez aussi la publier sur YouTube et coller le lien.",
    yt: "Lien YouTube non reconnu.", up: "Envoi en cours…", see: "Voir", remove: "Retirer", confirm: "Retirer cette proposition ?",
    kinds: { motion: "Vidéo animée", video: "Fichier vidéo", youtube: "YouTube" }, error: "Envoi impossible : ",
    fin: "Merci ACCEEP Group", note: "Message de l'équipe"
  },
  en: {
    pending: "Awaiting review", accepted: "Published", refused: "Not selected", none: "No proposals yet.",
    sent: "Thank you! Your proposal has been sent to the ACCEEP team.", req: "Required field.", rights: "Please tick this box.",
    imgs: "Add at least one photo.", tooMany: "8 photos maximum.", imgBig: "Photo too large (15 MB max).",
    vid: "Choose a video file.", vidBig: "Video too large: 50 MB maximum. You can also publish it on YouTube and paste the link.",
    yt: "YouTube link not recognised.", up: "Uploading…", see: "Watch", remove: "Remove", confirm: "Remove this proposal?",
    kinds: { motion: "Animated video", video: "Video file", youtube: "YouTube" }, error: "Could not send: ",
    fin: "Thank you ACCEEP Group", note: "Message from the team"
  }
};
const t = k => M[lang()][k];
const ytId = url => { const m = String(url || "").match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : ""; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

const { data: { session } } = await sb.auth.getSession();
if (session) start(session.user);

async function start(user) {
  const form = $("#svForm");
  if (!form) return;
  const me = await profil();
  let rows = [], prev = null, prevUrls = [];

  const kind = () => (form.querySelector('input[name="svKind"]:checked') || {}).value || "motion";
  const showKind = () => {
    $$("[data-sv]", form).forEach(el => { el.hidden = el.dataset.sv !== kind(); });
    if (kind() !== "motion" && prev) prev.pause();
  };
  $$('input[name="svKind"]', form).forEach(r => r.addEventListener("change", showKind));
  showKind();

  const ferr = (el, msg) => {
    const f = el.closest(".field");
    if (f) { f.classList.toggle("is-invalid", !!msg); const s = f.querySelector("small"); if (s) s.textContent = msg || ""; }
    return !msg;
  };

  /* ---------- Liste de mes propositions ---------- */
  async function load() {
    const r = await sb.from("vitrine").select("id,titre_fr,titre_en,type,soumission,publie,note_equipe,created_at").eq("soumis_par", user.id).order("created_at", { ascending: false });
    if (r.error) { form.hidden = true; $("#svSoon").hidden = false; $("#svList").innerHTML = ""; return; }
    rows = r.data || [];
    render();
  }
  function render() {
    const el = $("#svList");
    if (!rows.length) { el.innerHTML = `<p class="empty"><i class="fa-regular fa-circle-play"></i> ${t("none")}</p>`; return; }
    el.innerHTML = rows.map(v => {
      const st = v.soumission === "acceptee" && v.publie ? ["green", t("accepted")] : v.soumission === "refusee" ? ["red", t("refused")] : ["orange", t("pending")];
      return `<div class="req sv-item">
        <span class="req__icon"><i class="fa-solid ${v.type === "youtube" ? "fa-brands fa-youtube" : v.type === "video" ? "fa-file-video" : "fa-wand-magic-sparkles"}"></i></span>
        <span class="req__main"><b>${esc((lang() === "en" && v.titre_en) || v.titre_fr)}</b><small>${M[lang()].kinds[v.type] || ""} · ${fmtDate(v.created_at)}</small>
          ${v.note_equipe ? `<small class="sv-note"><i class="fa-regular fa-comment"></i> ${t("note")} : ${esc(v.note_equipe)}</small>` : ""}</span>
        <span class="badge badge--${st[0]}">${st[1]}</span>
        ${st[0] === "green" ? `<a class="btn btn--outline-blue btn--sm" href="vitrine.html#v=${v.id}">${t("see")}</a>` : ""}
        ${v.soumission === "proposee" ? `<button type="button" class="icon-act icon-act--red" data-svdel="${v.id}" aria-label="${t("remove")}" title="${t("remove")}"><i class="fa-solid fa-trash"></i></button>` : ""}
      </div>`;
    }).join("");
    $$("[data-svdel]", el).forEach(b => b.addEventListener("click", async () => {
      if (!confirm(t("confirm"))) return;
      const { error } = await sb.from("vitrine").delete().eq("id", b.dataset.svdel);
      if (error) return toast(t("error") + error.message, "err");
      load();
    }));
  }

  /* ---------- Fichiers ---------- */
  async function shrink(file, max = 1920) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return await new Promise(res => c.toBlob(res, "image/jpeg", .86));
    } finally { URL.revokeObjectURL(url); }
  }
  async function upload(blob, ext, type) {
    const path = `soumissions/${user.id}/${uid()}.${ext}`;
    const { error } = await sb.storage.from("vitrine").upload(path, blob, { contentType: type, upsert: false });
    if (error) throw new Error(error.message);
    return sb.storage.from("vitrine").getPublicUrl(path).data.publicUrl;
  }

  /* ---------- Fabrication de la vidéo animée ---------- */
  function buildSpec(urls) {
    const L = lang();
    const both = s => ({ fr: s, en: L === "en" ? s : "" });
    const scenes = autoScenes($("#svText").value, urls).map(s => ({
      ...s, titre: both(s.titre.fr), texte: both(s.texte.fr), badge: both($("#svCat").selectedOptions[0].textContent.trim())
    }));
    const who = [me?.organisation, [me?.prenom, me?.nom].filter(Boolean).join(" ")].filter(Boolean)[0] || "";
    return {
      theme: "nuit", duree: 4.5, lien: "www.acceep.group",
      titre: both($("#svTitre").value.trim()),
      accroche: both($("#svDesc").value.trim().slice(0, 140)),
      fin: both(t("fin")),
      signature: both(who ? `${who} × ACCEEP Group` : "ACCEEP Group"),
      scenes
    };
  }
  $("#svPrevBtn").addEventListener("click", () => {
    const files = [...$("#svImgs").files].slice(0, 8);
    if (!files.length) return ferr($("#svImgs"), t("imgs"));
    if (!$("#svText").value.trim()) return ferr($("#svText"), t("req"));
    ferr($("#svImgs"), ""); ferr($("#svText"), "");
    prevUrls.forEach(u => URL.revokeObjectURL(u));
    prevUrls = files.map(f => URL.createObjectURL(f));
    $("#svPrev").hidden = false;
    const spec = buildSpec(prevUrls);
    if (!prev) prev = new MotionPlayer($("#svCanvas"), spec, { lang: lang(), loop: true });
    else prev.setSpec(spec, true);
    prev.setLang(lang());
    prev.ready.then(() => { prev.seek(0); prev.play(); });
    $("#svPrev").scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
  $("#svCanvas").addEventListener("click", () => prev && prev.toggle());
  document.addEventListener("acceep:lang", () => { if (prev) prev.setLang(lang()); render(); });

  /* ---------- Envoi ---------- */
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const k = kind();
    let ok = ferr($("#svTitre"), $("#svTitre").value.trim() ? "" : t("req"));
    const files = [...$("#svImgs").files];
    if (k === "motion") {
      ok = ferr($("#svText"), $("#svText").value.trim() ? "" : t("req")) && ok;
      ok = ferr($("#svImgs"), !files.length ? t("imgs") : files.length > 8 ? t("tooMany") : files.some(f => f.size > 15 * 1048576) ? t("imgBig") : "") && ok;
    } else if (k === "video") {
      const f = $("#svFile").files[0];
      ok = ferr($("#svFile"), !f ? t("vid") : f.size > 50 * 1048576 ? t("vidBig") : "") && ok;
    } else {
      ok = ferr($("#svYt"), ytId($("#svYt").value) ? "" : t("yt")) && ok;
    }
    const rightsOk = $("#svRights").checked;
    $("#svRightsErr").textContent = rightsOk ? "" : t("rights");
    $("#svRightsErr").style.color = "var(--danger, #c0392b)";
    if (!ok || !rightsOk) return;

    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true; $("#svBusy").textContent = t("up");
    try {
      const L = lang();
      const titre = $("#svTitre").value.trim(), desc = $("#svDesc").value.trim();
      const row = {
        type: k, categorie: $("#svCat").value, format: "16:9",
        titre_fr: titre, titre_en: L === "en" ? titre : null,
        description_fr: desc || null, description_en: L === "en" && desc ? desc : null,
        soumis_par: user.id, soumission: "proposee", publie: false, vedette: false, langue: L,
        auteur: [[me?.prenom, me?.nom].filter(Boolean).join(" "), me?.organisation].filter(Boolean).join(" – ") || user.email || null,
        spec: {}
      };
      if (k === "motion") {
        const urls = [];
        for (const f of files.slice(0, 8)) urls.push(await upload(await shrink(f), "jpg", "image/jpeg"));
        row.spec = buildSpec(urls);
      } else if (k === "video") {
        const f = $("#svFile").files[0];
        const ext = (f.name.split(".").pop() || "mp4").toLowerCase().replace(/[^a-z0-9]/g, "") || "mp4";
        row.video_url = await upload(f, ext, f.type || "video/mp4");
      } else {
        row.video_url = $("#svYt").value.trim();
      }
      const { error } = await sb.from("vitrine").insert(row);
      if (error) throw new Error(error.message);
      toast(t("sent"));
      form.reset(); showKind();
      if (prev) prev.pause();
      $("#svPrev").hidden = true;
      load();
    } catch (err) {
      toast(t("error") + err.message, "err");
    }
    btn.disabled = false; $("#svBusy").textContent = "";
  });

  load();
}
