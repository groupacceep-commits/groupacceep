/* =========================================================
   ACCEEP Group – Logiciel de gestion : Vitrine vidéo
   Fabrique de publicités animées (textes + images → vidéo FR/EN),
   publication de fichiers vidéo ou de liens YouTube.
   ========================================================= */
import { MotionPlayer, poster, DEMOS, autoScenes, timeline } from "./motion.js";

const SITE_IMAGES = [
  ["solaire-eolien.jpg", "Solaire et éolien"], ["ferme-solaire.jpg", "Ferme solaire"], ["solaire-technicien.jpg", "Technicien solaire"],
  ["parc-eolien.jpg", "Parc éolien"], ["solaire-eolien-ciel.jpg", "Solaire et éolien (ciel)"], ["equipements-panneau-onduleur.jpg", "Panneau et onduleur ACCEEP"],
  ["equipements-terrain.jpg", "Objets publicitaires ACCEEP"], ["machine-cm2816.jpg", "Machine CM-2816"], ["machine-portique.jpg", "Centre d'usinage à portique"],
  ["machines-vm650-vmc4024.jpg", "VM650 FX & VMC-4024"], ["machine-tour-jhl3020.jpg", "Tour CNC JHL-3020MYS"], ["machine-vm650fx.jpg", "VM650 FX"],
  ["decoupe-laser.jpg", "Découpe laser"], ["usinage-precision.jpg", "Usinage de précision"], ["ingenieur-conception.jpg", "Ingénieur conception"],
  ["ingenieurs-site.jpg", "Ingénieurs sur site"], ["equipe-experts.jpg", "Équipe d'experts"], ["equipe-polos.jpg", "Équipe ACCEEP"],
  ["vehicules.jpg", "Véhicules ACCEEP (habillage)"], ["menu-enfance.jpg", "Développement de l'enfant"]
].map(([f, l]) => ({ url: `/assets/img/${f}`, label: l }));
const CATS = { projets: "Projets", machines: "Machines", energie: "Énergie", realisations: "Réalisations", evenements: "Événements" };
const KINDS = { motion: "Publicité animée", video: "Fichier vidéo", youtube: "YouTube" };
const ytId = url => { const m = String(url || "").match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : ""; };
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export function initVitrine({ sb, $, $$, esc, toast, journal, fmtDate }) {
  let rows = [], loaded = false, editing = null, kind = "motion", scenes = [], prevLang = "fr";
  let videoFile = null, posterFile = null, localUrl = "";
  const dlg = $("#vtDlg");
  const seek = $("#vPrevSeek");

  const pl = new MotionPlayer($("#vPrevCanvas"), { scenes: [] }, {
    onTime: (t, T) => { seek.value = Math.round(t / T * 1000); $("#vPrevTime").textContent = `${fmt(t)} / ${fmt(T)}`; },
    onState: on => { $("#vPrevPlay").innerHTML = `<i class="fa-solid ${on ? "fa-pause" : "fa-play"}"></i>`; }
  });

  /* ---------- Liste ---------- */
  async function load() {
    const r = await sb.from("vitrine").select("*").order("vedette", { ascending: false }).order("ordre").order("created_at", { ascending: false });
    $("#vtSetup").hidden = !r.error;
    if (r.error) { rows = []; $("#vtAdminList").innerHTML = ""; return; }
    rows = (r.data || []).sort((a, b) => (b.soumission === "proposee") - (a.soumission === "proposee"));
    loaded = true;
    setCount(rows.filter(v => v.soumission === "proposee").length);
    render();
  }
  function render() {
    const el = $("#vtAdminList");
    if (!rows.length) {
      el.innerHTML = `<div class="empty"><i class="fa-solid fa-clapperboard"></i>
        <p>Aucune vidéo pour le moment. La page Vitrine affiche en attendant 3 vidéos de démonstration.</p>
        <button type="button" class="btn btn--blue btn--sm" id="vtImportDemos"><i class="fa-solid fa-file-import"></i> Importer les 3 vidéos de démonstration (modifiables)</button></div>`;
      $("#vtImportDemos").addEventListener("click", importDemos);
      return;
    }
    el.innerHTML = `<div class="table-wrap"><table class="table">
      <thead><tr><th></th><th>Titre</th><th>Sorte</th><th>Catégorie</th><th>État</th><th class="num">Vues</th><th>Modifiée</th><th></th></tr></thead>
      <tbody>${rows.map(v => `<tr class="${v.soumission === "proposee" ? "vt-wait" : ""}">
        <td><span class="vt-thumb"><img alt="" data-vthumb="${v.id}"></span></td>
        <td><b>${esc(v.titre_fr)}</b>${v.vedette ? ` <span class="badge badge--orange">Vedette</span>` : ""}<br><small class="muted">${esc(v.titre_en || "")} · ${esc(v.format)}</small>${v.auteur ? `<br><small><i class="fa-solid fa-user"></i> Proposée par <b>${esc(v.auteur)}</b></small>` : ""}</td>
        <td>${KINDS[v.type] || v.type}</td>
        <td>${esc(CATS[v.categorie] || v.categorie)}</td>
        <td>${v.soumission === "proposee" ? `<span class="badge badge--orange">À valider</span>` : v.publie ? `<span class="badge badge--green">Publiée</span>` : v.soumission === "refusee" ? `<span class="badge badge--red">Refusée</span>` : `<span class="badge">Brouillon</span>`}</td>
        <td class="num">${v.vues || 0}</td>
        <td>${fmtDate(v.updated_at, "fr")}</td>
        <td class="actions">
          ${v.soumission === "proposee" ? `<button type="button" class="icon-act" data-vok="${v.id}" title="Accepter et publier" aria-label="Accepter et publier" style="color:var(--green)"><i class="fa-solid fa-check"></i></button>
          <button type="button" class="icon-act icon-act--red" data-vno="${v.id}" title="Refuser" aria-label="Refuser"><i class="fa-solid fa-xmark"></i></button>` : ""}
          <button type="button" class="icon-act" data-vpub="${v.id}" title="${v.publie ? "Retirer du site" : "Publier sur le site"}" aria-label="${v.publie ? "Retirer du site" : "Publier sur le site"}"><i class="fa-solid ${v.publie ? "fa-eye-slash" : "fa-eye"}"></i></button>
          <a class="icon-act" href="vitrine.html#v=${v.id}" target="_blank" rel="noopener" title="Voir sur le site" aria-label="Voir sur le site"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
          <button type="button" class="icon-act" data-vedit="${v.id}" title="Modifier" aria-label="Modifier"><i class="fa-solid fa-pen"></i></button>
        </td></tr>`).join("")}</tbody></table></div>`;
    $$("[data-vedit]", el).forEach(b => b.addEventListener("click", () => openEditor(rows.find(r => r.id === b.dataset.vedit))));
    $$("[data-vpub]", el).forEach(b => b.addEventListener("click", async () => {
      const v = rows.find(r => r.id === b.dataset.vpub);
      const ch = { publie: !v.publie };
      if (v.soumis_par && ch.publie) ch.soumission = "acceptee";
      const { error } = await sb.from("vitrine").update(ch).eq("id", v.id);
      if (error) return toast("Modification impossible : " + error.message, "err");
      Object.assign(v, ch);
      setCount(rows.filter(x => x.soumission === "proposee").length);
      journal(v.publie ? "vidéo publiée sur la vitrine" : "vidéo retirée de la vitrine", v.titre_fr);
      toast(v.publie ? "Vidéo publiée sur le site." : "Vidéo retirée du site.");
      render();
    }));
    $$("[data-vok]", el).forEach(b => b.addEventListener("click", () => decide(b.dataset.vok, true)));
    $$("[data-vno]", el).forEach(b => b.addEventListener("click", () => decide(b.dataset.vno, false)));
    (async () => {
      for (const v of rows) {
        const img = el.querySelector(`[data-vthumb="${v.id}"]`);
        if (!img) continue;
        let src = v.poster || "";
        if (!src && v.type === "youtube" && ytId(v.video_url)) src = `https://i.ytimg.com/vi/${ytId(v.video_url)}/default.jpg`;
        if (!src && v.type === "motion") src = await poster(v.spec || { scenes: [] }, { width: 240 }).catch(() => "");
        if (src) img.src = src;
      }
    })();
  }
  function setCount(n) { const c = $("#cntVitrine"); if (c) c.textContent = n || ""; }
  async function decide(id, ok) {
    const v = rows.find(r => r.id === id);
    if (!v) return;
    let note = null;
    if (!ok) { note = prompt("Refuser cette vidéo. Message pour son auteur (facultatif) :", ""); if (note === null) return; }
    const ch = ok ? { publie: true, soumission: "acceptee" } : { publie: false, soumission: "refusee", note_equipe: note || null };
    const { error } = await sb.from("vitrine").update(ch).eq("id", id);
    if (error) return toast("Modification impossible : " + error.message, "err");
    journal(ok ? "vidéo proposée acceptée" : "vidéo proposée refusée", v.titre_fr);
    toast(ok ? "Vidéo acceptée et publiée. Son auteur est prévenu par e-mail." : "Proposition refusée. Son auteur est prévenu par e-mail.");
    load();
  }
  async function importDemos() {
    const data = DEMOS.map((d, k) => ({ type: "motion", categorie: d.categorie, titre_fr: d.titre_fr, titre_en: d.titre_en, spec: d.spec, format: "16:9", publie: true, vedette: !!d.vedette, ordre: k }));
    const { error } = await sb.from("vitrine").insert(data);
    if (error) return toast("Import impossible : " + error.message, "err");
    journal("vidéos de démonstration importées", "vitrine");
    toast("Les 3 vidéos ont été importées. Vous pouvez les modifier.");
    load();
  }

  /* ---------- Envoi de fichiers ---------- */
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
  async function uploadImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Format d'image non accepté (JPEG, PNG ou WebP).");
    if (file.size > 15 * 1024 * 1024) throw new Error("Image trop lourde (15 Mo max.).");
    const blob = await shrink(file);
    const path = `images/${uid()}.jpg`;
    const { error } = await sb.storage.from("vitrine").upload(path, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error(error.message);
    return sb.storage.from("vitrine").getPublicUrl(path).data.publicUrl;
  }
  async function uploadFile(file, folder) {
    const ext = (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = `${folder}/${uid()}.${ext}`;
    const { error } = await sb.storage.from("vitrine").upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw new Error(error.message);
    return sb.storage.from("vitrine").getPublicUrl(path).data.publicUrl;
  }
  const busy = msg => { $("#vBusy").textContent = msg || ""; };

  /* ---------- Éditeur ---------- */
  const val = id => $("#" + id).value.trim();
  const setVal = (id, v) => { $("#" + id).value = v ?? ""; };
  function buildSpec() {
    return {
      theme: $("#vTheme").value, duree: +$("#vDuree").value, lien: val("vLien") || "www.acceep.group",
      titre: { fr: val("vOuvFr"), en: val("vOuvEn") },
      accroche: { fr: val("vAccFr"), en: val("vAccEn") },
      fin: { fr: val("vFinFr"), en: val("vFinEn") },
      signature: { fr: val("vSigFr"), en: val("vSigEn") },
      scenes: scenes.map(s => ({ image: s.image, badge: { ...s.badge }, titre: { ...s.titre }, texte: { ...s.texte } }))
    };
  }
  let tmr = 0;
  function refreshPreview(now) {
    clearTimeout(tmr);
    tmr = setTimeout(() => {
      if (kind !== "motion") return;
      const keep = pl.t;
      pl.setSpec(buildSpec(), true);
      pl.ready.then(() => { pl.seek(Math.min(keep, pl.duration - .05)); });
      $("#vScnCount").textContent = `(${scenes.length} · durée ${fmt(timeline(buildSpec()).total)})`;
    }, now ? 0 : 250);
  }
  const blank = img => ({ image: img || "", badge: { fr: "", en: "" }, titre: { fr: "", en: "" }, texte: { fr: "", en: "" } });

  function renderScenes() {
    const box = $("#vScenes");
    box.innerHTML = scenes.map((s, i) => `
      <div class="vt-scene" data-i="${i}">
        <div class="vt-scene__img">
          ${s.image ? `<img src="${esc(s.image)}" alt="">` : `<span><i class="fa-regular fa-image"></i></span>`}
          <b>${i + 1}</b>
        </div>
        <div class="vt-scene__fields">
          <div class="vt-scene__imgpick">
            <label class="btn btn--outline-blue btn--sm"><i class="fa-solid fa-upload"></i> Mon image<input type="file" accept="image/jpeg,image/png,image/webp" data-f="file" hidden></label>
            <select data-f="lib" aria-label="Choisir une image du site"><option value="">ou une image du site…</option>${SITE_IMAGES.map(im => `<option value="${im.url}"${im.url === s.image ? " selected" : ""}>${esc(im.label)}</option>`).join("")}</select>
          </div>
          <div class="form__row"><input type="text" maxlength="40" data-f="badge.fr" placeholder="Étiquette (FR) ex. Énergie solaire" value="${esc(s.badge.fr)}"><input type="text" maxlength="40" data-f="badge.en" placeholder="Label (EN)" value="${esc(s.badge.en)}"></div>
          <div class="form__row"><input type="text" maxlength="90" data-f="titre.fr" placeholder="Titre de la scène (FR)" value="${esc(s.titre.fr)}"><input type="text" maxlength="90" data-f="titre.en" placeholder="Scene title (EN)" value="${esc(s.titre.en)}"></div>
          <div class="form__row"><textarea rows="2" maxlength="220" data-f="texte.fr" placeholder="Texte (FR)">${esc(s.texte.fr)}</textarea><textarea rows="2" maxlength="220" data-f="texte.en" placeholder="Text (EN)">${esc(s.texte.en)}</textarea></div>
        </div>
        <div class="vt-scene__tools">
          <button type="button" class="icon-act" data-a="see" title="Voir cette scène" aria-label="Voir cette scène"><i class="fa-solid fa-eye"></i></button>
          <button type="button" class="icon-act" data-a="up" title="Monter" aria-label="Monter"${i === 0 ? " disabled" : ""}><i class="fa-solid fa-arrow-up"></i></button>
          <button type="button" class="icon-act" data-a="down" title="Descendre" aria-label="Descendre"${i === scenes.length - 1 ? " disabled" : ""}><i class="fa-solid fa-arrow-down"></i></button>
          <button type="button" class="icon-act icon-act--red" data-a="del" title="Supprimer la scène" aria-label="Supprimer la scène"><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>`).join("");
    refreshPreview();
  }
  $("#vScenes").addEventListener("input", e => {
    const f = e.target.dataset.f;
    const card = e.target.closest("[data-i]");
    if (!f || !card || f === "file" || f === "lib") return;
    const [a, b] = f.split(".");
    scenes[+card.dataset.i][a][b] = e.target.value;
    refreshPreview();
  });
  $("#vScenes").addEventListener("change", async e => {
    const f = e.target.dataset.f;
    const card = e.target.closest("[data-i]");
    if (!card) return;
    const i = +card.dataset.i;
    if (f === "lib" && e.target.value) { scenes[i].image = e.target.value; renderScenes(); }
    if (f === "file" && e.target.files[0]) {
      busy("Envoi de l'image…");
      try { scenes[i].image = await uploadImage(e.target.files[0]); renderScenes(); busy(""); }
      catch (err) { busy(""); toast("Envoi impossible : " + err.message, "err"); }
    }
  });
  $("#vScenes").addEventListener("click", e => {
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const i = +b.closest("[data-i]").dataset.i;
    const a = b.dataset.a;
    if (a === "see") {
      const seg = timeline(buildSpec()).segs.find(s => s.k === "scene" && s.i === i);
      if (seg) { pl.pause(); pl.seek(seg.start + 1.8); }
      return;
    }
    if (a === "del") { if (scenes.length <= 1) return toast("Gardez au moins une scène.", "err"); scenes.splice(i, 1); }
    if (a === "up" && i > 0) [scenes[i - 1], scenes[i]] = [scenes[i], scenes[i - 1]];
    if (a === "down" && i < scenes.length - 1) [scenes[i + 1], scenes[i]] = [scenes[i], scenes[i + 1]];
    renderScenes();
  });
  $("#vAddScene").addEventListener("click", () => {
    if (scenes.length >= 12) return toast("12 scènes au maximum.", "err");
    scenes.push(blank(SITE_IMAGES[scenes.length % SITE_IMAGES.length].url));
    renderScenes();
  });
  ["vOuvFr", "vOuvEn", "vAccFr", "vAccEn", "vFinFr", "vFinEn", "vSigFr", "vSigEn", "vLien", "vTheme"].forEach(id => $("#" + id).addEventListener("input", () => refreshPreview()));
  $("#vDuree").addEventListener("input", () => { $("#vDureeLbl").textContent = `${String($("#vDuree").value).replace(".", ",")} s`; refreshPreview(); });
  $("#vFormat").addEventListener("change", () => { pl.setFormat($("#vFormat").value); $("#vPrevStage").dataset.format = $("#vFormat").value; });

  // Fabrication automatique
  $("#vAutoGo").addEventListener("click", async () => {
    const text = $("#vAutoText").value.trim();
    const files = [...$("#vAutoImgs").files];
    if (!text && !files.length) return toast("Écrivez un texte ou choisissez des images.", "err");
    let urls = [];
    if (files.length) {
      try {
        for (let k = 0; k < files.length; k++) { busy(`Envoi des images… ${k + 1}/${files.length}`); urls.push(await uploadImage(files[k])); }
      } catch (err) { busy(""); return toast("Envoi impossible : " + err.message, "err"); }
      busy("");
    }
    if (!urls.length) urls = ["/assets/img/solaire-eolien.jpg", "/assets/img/machine-portique.jpg", "/assets/img/ingenieurs-site.jpg", "/assets/img/solaire-eolien-ciel.jpg", "/assets/img/equipe-polos.jpg"];
    const made = text ? autoScenes(text, urls) : urls.map(u => blank(u));
    if (!made.length) return toast("Aucune scène n'a pu être créée.", "err");
    scenes = made.map(s => ({ ...blank(s.image), ...s }));
    if (!val("vOuvFr")) setVal("vOuvFr", val("vTitreFr") || "ACCEEP Group");
    if (!val("vOuvEn") && val("vTitreEn")) setVal("vOuvEn", val("vTitreEn"));
    if (!val("vAccFr") && val("vDescFr")) setVal("vAccFr", val("vDescFr").slice(0, 140));
    if (!val("vAccEn") && val("vDescEn")) setVal("vAccEn", val("vDescEn").slice(0, 140));
    renderScenes();
    refreshPreview(true);
    setTimeout(() => { pl.seek(0); pl.play(); }, 120);
    toast(`${scenes.length} scène(s) créée(s). Ajoutez la version anglaise si vous le souhaitez, puis enregistrez.`);
  });

  // Sorte de vidéo
  function setKind(k) {
    kind = k;
    $$("#vtKind button").forEach(b => b.classList.toggle("is-active", b.dataset.k === k));
    $$("#vtDlg [data-kind]").forEach(el => { el.hidden = el.dataset.kind !== k; });
    $("#vPrevCanvas").hidden = k !== "motion";
    $("#vPrevVideo").hidden = k !== "video";
    $("#vPrevYt").hidden = k !== "youtube";
    $("#vPrevSeek").hidden = k !== "motion";
    $$("#vPrevPlay, #vPrevSound, #vPrevLang, #vPrevTime").forEach(el => { el.hidden = k !== "motion"; });
    if (k !== "motion") pl.pause();
    if (k === "youtube") showYt();
    if (k === "motion") refreshPreview(true);
  }
  $$("#vtKind button").forEach(b => b.addEventListener("click", () => setKind(b.dataset.k)));
  function showYt() {
    const id = ytId(val("vYt"));
    $("#vPrevYt").innerHTML = id ? `<iframe src="https://www.youtube-nocookie.com/embed/${id}" title="Aperçu YouTube" allowfullscreen></iframe>` : `<p class="muted" style="padding:1rem">Collez un lien YouTube pour voir l'aperçu.</p>`;
  }
  $("#vYt").addEventListener("change", showYt);
  $("#vFile").addEventListener("change", e => {
    videoFile = e.target.files[0] || null;
    if (localUrl) URL.revokeObjectURL(localUrl);
    if (videoFile) {
      if (videoFile.size > 50 * 1024 * 1024) { toast("Vidéo trop lourde : 50 Mo maximum. Compressez-la (par ex. avec HandBrake) ou publiez-la sur YouTube.", "err"); videoFile = null; e.target.value = ""; return; }
      localUrl = URL.createObjectURL(videoFile);
      $("#vPrevVideo").src = localUrl;
      $("#vFileInfo").textContent = `${videoFile.name} · ${(videoFile.size / 1048576).toFixed(1)} Mo`;
    }
  });
  $("#vPoster").addEventListener("change", e => { posterFile = e.target.files[0] || null; });

  // Commandes de l'aperçu
  $("#vPrevPlay").addEventListener("click", () => pl.toggle());
  $("#vPrevCanvas").addEventListener("click", () => pl.toggle());
  seek.addEventListener("input", () => pl.seek(seek.value / 1000 * pl.duration));
  $("#vPrevSound").addEventListener("click", () => {
    pl.setSound(!pl.sound);
    $("#vPrevSound").innerHTML = `<i class="fa-solid ${pl.sound ? "fa-volume-high" : "fa-volume-xmark"}"></i>`;
  });
  $$("#vPrevLang button").forEach(b => b.addEventListener("click", () => {
    prevLang = b.dataset.l;
    $$("#vPrevLang button").forEach(x => x.classList.toggle("is-active", x === b));
    pl.setLang(prevLang);
  }));

  // Export en fichier vidéo
  $$("[data-export]").forEach(b => b.addEventListener("click", async () => {
    if (!scenes.length) return toast("Ajoutez au moins une scène.", "err");
    const lang = b.dataset.export;
    const btns = $$("[data-export]"); btns.forEach(x => { x.disabled = true; });
    const bar = $("#vExpBar"); bar.hidden = false;
    pl.setSpec(buildSpec(), true);
    pl.setFormat($("#vFormat").value, true);
    pl.setLang(lang);
    try {
      const blob = await pl.record({ onProgress: p => { bar.firstElementChild.style.width = `${Math.round(p * 100)}%`; } });
      const ext = blob.type.includes("mp4") ? "mp4" : "webm";
      const name = `acceep-${(val("vTitreFr") || "video").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "video"}-${lang}-${$("#vFormat").value.replace(":", "x")}.${ext}`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      toast(ext === "mp4" ? "Vidéo MP4 téléchargée." : "Vidéo téléchargée au format WebM (lisible sur YouTube, Facebook, Chrome). Pour WhatsApp, convertissez-la en MP4 ou utilisez un Chrome récent.");
      journal("vidéo vitrine exportée", `${val("vTitreFr")} (${lang})`);
    } catch (err) {
      toast(err.message || "Export impossible.", "err");
    }
    btns.forEach(x => { x.disabled = false; });
    bar.hidden = true; bar.firstElementChild.style.width = "0";
    pl.setLang(prevLang);
  }));

  function openEditor(row, k = "motion") {
    editing = row || null;
    videoFile = null; posterFile = null;
    $("#vFile").value = ""; $("#vPoster").value = ""; $("#vAutoImgs").value = ""; $("#vAutoText").value = ""; $("#vFileInfo").textContent = "";
    $("#vtDlgTitle").textContent = row ? "Modifier la vidéo" : (k === "motion" ? "Fabriquer une vidéo publicitaire" : "Publier une vidéo");
    $("#vDelete").hidden = !row;
    setVal("vTitreFr", row?.titre_fr); setVal("vTitreEn", row?.titre_en);
    setVal("vDescFr", row?.description_fr); setVal("vDescEn", row?.description_en);
    $("#vCat").value = row?.categorie || "projets";
    $("#vFormat").value = row?.format || "16:9";
    $("#vPrevStage").dataset.format = $("#vFormat").value;
    $("#vPublie").checked = row ? row.publie : true;
    $("#vVedette").checked = !!row?.vedette;
    setVal("vOrdre", row?.ordre ?? 0);
    const s = row?.spec || {};
    $("#vTheme").value = s.theme || "nuit";
    $("#vDuree").value = s.duree || 4.5; $("#vDureeLbl").textContent = `${String(s.duree || 4.5).replace(".", ",")} s`;
    setVal("vOuvFr", s.titre?.fr ?? (row ? "" : "ACCEEP Group")); setVal("vOuvEn", s.titre?.en);
    setVal("vAccFr", s.accroche?.fr); setVal("vAccEn", s.accroche?.en);
    setVal("vFinFr", s.fin?.fr); setVal("vFinEn", s.fin?.en);
    setVal("vSigFr", s.signature?.fr); setVal("vSigEn", s.signature?.en);
    setVal("vLien", s.lien || "www.acceep.group");
    scenes = (s.scenes && s.scenes.length ? s.scenes : [blank("/assets/img/solaire-eolien.jpg"), blank("/assets/img/machine-portique.jpg"), blank("/assets/img/ingenieurs-site.jpg")])
      .map(x => ({ image: x.image || "", badge: { fr: x.badge?.fr || "", en: x.badge?.en || "" }, titre: { fr: x.titre?.fr || "", en: x.titre?.en || "" }, texte: { fr: x.texte?.fr || "", en: x.texte?.en || "" } }));
    setVal("vYt", row?.type === "youtube" ? row.video_url : "");
    $("#vPrevVideo").src = row?.type === "video" ? row.video_url : "";
    pl.setFormat($("#vFormat").value, true);
    renderScenes();
    setKind(row?.type || k);
    pl.seek(0);
    dlg.showModal();
    $(".vt-auto").open = !row;
  }
  dlg.addEventListener("close", () => { pl.pause(); $("#vPrevVideo").pause(); $("#vPrevYt").innerHTML = ""; });
  $("#vtNewMotion").addEventListener("click", () => openEditor(null, "motion"));
  $("#vtNewUpload").addEventListener("click", () => openEditor(null, "video"));

  $("#vtForm").addEventListener("submit", async e => {
    e.preventDefault();
    const titre = val("vTitreFr");
    const fld = $("#vTitreFr").closest(".field");
    fld.classList.toggle("is-invalid", !titre);
    fld.querySelector("small").textContent = titre ? "" : "Indiquez un titre.";
    if (!titre) return $("#vTitreFr").focus();
    const row = {
      type: kind, categorie: $("#vCat").value, titre_fr: titre, titre_en: val("vTitreEn") || null,
      description_fr: val("vDescFr") || null, description_en: val("vDescEn") || null,
      format: $("#vFormat").value, publie: $("#vPublie").checked, vedette: $("#vVedette").checked, ordre: parseInt($("#vOrdre").value, 10) || 0,
      spec: kind === "motion" ? buildSpec() : {}
    };
    if (editing?.soumission === "proposee" && row.publie) row.soumission = "acceptee";
    try {
      if (kind === "motion") {
        if (!scenes.length) throw new Error("Ajoutez au moins une scène.");
        row.video_url = null;
      } else if (kind === "youtube") {
        if (!ytId(val("vYt"))) throw new Error("Lien YouTube non reconnu.");
        row.video_url = val("vYt");
      } else {
        if (videoFile) { busy("Envoi de la vidéo… (cela peut prendre un moment)"); row.video_url = await uploadFile(videoFile, "videos"); }
        else if (editing?.type === "video") row.video_url = editing.video_url;
        else throw new Error("Choisissez un fichier vidéo.");
      }
      if (posterFile && kind === "video") { busy("Envoi de l'image d'aperçu…"); row.poster = await uploadImage(posterFile); }
      else if (kind !== "video") row.poster = null;
      busy("Enregistrement…");
      const q = editing ? sb.from("vitrine").update(row).eq("id", editing.id).select().single() : sb.from("vitrine").insert(row).select().single();
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      journal(editing ? "vidéo vitrine modifiée" : "vidéo vitrine créée", titre);
      editing = data;
      $("#vDelete").hidden = false;
      busy("");
      toast(row.publie ? "Vidéo enregistrée et publiée sur la Vitrine." : "Vidéo enregistrée (brouillon).");
      load();
    } catch (err) {
      busy("");
      toast(err.message, "err");
    }
  });
  $("#vDelete").addEventListener("click", async () => {
    if (!editing || !confirm(`Supprimer définitivement « ${editing.titre_fr} » ?`)) return;
    const { error } = await sb.from("vitrine").delete().eq("id", editing.id);
    if (error) return toast("Suppression impossible : " + error.message, "err");
    const m = String(editing.video_url || "").match(/\/storage\/v1\/object\/public\/vitrine\/(.+)$/);
    if (m) await sb.storage.from("vitrine").remove([decodeURIComponent(m[1])]);
    journal("vidéo vitrine supprimée", editing.titre_fr);
    dlg.close();
    toast("Vidéo supprimée.");
    load();
  });

  // Publication automatique des vidéos de démonstration : une seule fois, quand la vitrine est vide
  async function autoSeed() {
    const c = await sb.from("vitrine").select("id", { count: "exact", head: true });
    const p = await sb.from("vitrine").select("id", { count: "exact", head: true }).eq("soumission", "proposee");
    if (!p.error) setCount(p.count);
    if (c.error || c.count > 0) return;
    const j = await sb.from("journal").select("id").eq("action", "vidéos de démonstration importées").limit(1);
    if (j.error || (j.data && j.data.length)) return;     // déjà fait une fois (puis supprimées volontairement)
    const data = DEMOS.map((d, k) => ({ type: "motion", categorie: d.categorie, titre_fr: d.titre_fr, titre_en: d.titre_en, spec: d.spec, format: "16:9", publie: true, vedette: !!d.vedette, ordre: k }));
    const { error } = await sb.from("vitrine").insert(data);
    if (error) return;
    await journal("vidéos de démonstration importées", "vitrine");
    toast("Vitrine : les 3 vidéos publicitaires ont été publiées automatiquement sur le site.");
    if (loaded) load();
  }

  return { load: () => { if (!loaded) load(); }, reload: load, autoSeed };
}
