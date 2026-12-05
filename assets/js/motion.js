/* =========================================================
   ACCEEP Motion – fabrique de vidéos publicitaires animées
   Une « vidéo » est une description (spec) : titres, scènes
   (image + textes FR/EN), thème. Elle est dessinée image par
   image dans un <canvas> : nette sur tous les écrans, bilingue
   en direct, et exportable en fichier vidéo (MP4 ou WebM).

   spec = {
     titre:{fr,en}, accroche:{fr,en}, fin:{fr,en}, signature:{fr,en},
     lien:"www.acceep.group", theme:"nuit"|"energie"|"solaire",
     duree: 4.5,                      // secondes par scène
     scenes:[{ image, badge:{fr,en}, titre:{fr,en}, texte:{fr,en} }]
   }
   ========================================================= */

export const FORMATS = {
  "16:9": { w: 1280, h: 720, label: "Paysage 16:9 (site, YouTube, Facebook)" },
  "9:16": { w: 720, h: 1280, label: "Vertical 9:16 (Stories, Reels, TikTok, statut WhatsApp)" },
  "1:1": { w: 1080, h: 1080, label: "Carré 1:1 (publication Instagram, LinkedIn)" }
};

export const THEMES = {
  nuit:    { label: "Bleu nuit technologique", bg1: "#00111f", bg2: "#003a68", accent: "#F47B20", accent2: "#8CC63F", ink: "#ffffff", soft: "#cfe3f5" },
  energie: { label: "Vert énergie",            bg1: "#04140a", bg2: "#13562a", accent: "#8CC63F", accent2: "#F9B233", ink: "#ffffff", soft: "#dcefd0" },
  solaire: { label: "Orange solaire",          bg1: "#1a0a02", bg2: "#7a3206", accent: "#FFB627", accent2: "#F47B20", ink: "#ffffff", soft: "#ffe6c7" }
};

const LOGO = "/assets/img/logo-acceep-800.png";
const INTRO = 3.4, OUTRO = 4.8, TR = 0.75;

/* ---------- Outils ---------- */
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const eo = t => 1 - Math.pow(1 - clamp(t), 3);
const eio = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const eback = t => { t = clamp(t); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const rnd = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const hexA = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const TXT = (o, lang) => (o && (o[lang] || o.fr || o.en)) || "";

const imgCache = new Map();
export function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise(res => {
    const im = new Image();
    try { if (new URL(src, location.href).origin !== location.origin) im.crossOrigin = "anonymous"; } catch (e) { /* chemin relatif */ }
    im.decoding = "async";
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = src;
  });
  imgCache.set(src, p);
  return p;
}
// Version très réduite d'une image : agrandie, elle donne un flou doux (fonctionne aussi sur Safari)
const blurCache = new WeakMap();
function tinyOf(img) {
  if (blurCache.has(img)) return blurCache.get(img);
  const c = document.createElement("canvas");
  c.width = 24; c.height = Math.max(8, Math.round(24 * img.naturalHeight / img.naturalWidth));
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  blurCache.set(img, c);
  return c;
}

export function timeline(spec) {
  const per = clamp(+spec.duree || 4.5, 2.5, 12);
  const segs = [{ k: "intro", start: 0, dur: INTRO }];
  let s = INTRO;
  (spec.scenes || []).forEach((sc, i) => { segs.push({ k: "scene", i, start: s, dur: per }); s += per; });
  segs.push({ k: "outro", start: s, dur: OUTRO });
  return { segs, total: s + OUTRO };
}

/* ---------- Bande-son générée (aucun fichier audio) ---------- */
let noiseBuf = null;
function noise(ac) {
  if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function playScore(ac, out, from, total, cuts) {
  const now = ac.currentTime + 0.06;
  const t0 = now - from;                 // instant audio correspondant au début de la vidéo
  const srcs = [];
  const master = ac.createGain();
  master.gain.setValueAtTime(0, now);
  master.gain.linearRampToValueAtTime(.6, now + .35);
  const endAt = t0 + total;
  if (endAt - 1.6 > now) { master.gain.setValueAtTime(.6, endAt - 1.6); master.gain.linearRampToValueAtTime(0, endAt); }
  const comp = ac.createDynamicsCompressor();
  master.connect(comp); comp.connect(out);

  const at = v => t0 + v;
  const keep = v => at(v) >= now - .01 && v < total;
  const env = (g, s, a, peak, r, len) => {
    g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(peak, s + a);
    g.gain.setValueAtTime(peak, s + Math.max(a, len - r)); g.gain.linearRampToValueAtTime(0, s + len);
  };
  const osc = (type, f, s, len, peak, a, r, dest = master, filt) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, s);
    env(g, s, a, peak, r, len);
    if (filt) { o.connect(filt); filt.connect(g); } else o.connect(g);
    g.connect(dest); o.start(s); o.stop(s + len + .05); srcs.push(o);
    return o;
  };
  const bpm = 112, beat = 60 / bpm, bar = beat * 4;
  const prog4 = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
  for (let b = 0; b * bar < total; b++) {
    const ch = prog4[b % 4], vb = b * bar;
    // Nappe
    if (keep(vb) || (at(vb + bar) > now && at(vb) < now)) {
      const s = Math.max(at(vb), now), len = at(vb + bar) - s;
      if (len > .1) ch.forEach((f, k) => {
        const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1100; lp.Q.value = .7;
        osc("sawtooth", f * (k === 0 ? .5 : 1) * (1 + (k - 1) * .003), s, len, .045, .25, .3, master, lp);
      });
    }
    for (let q = 0; q < 4; q++) {
      const v = vb + q * beat;
      if (!keep(v)) continue;
      const s = at(v);
      // Basse
      osc("sine", ch[0] / 2, s, beat * .9, .22, .01, .3);
      // Grosse caisse (après l'intro)
      if (v > 1.6) {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.setValueAtTime(150, s); o.frequency.exponentialRampToValueAtTime(42, s + .22);
        g.gain.setValueAtTime(.75, s); g.gain.exponentialRampToValueAtTime(.001, s + .28);
        o.connect(g); g.connect(master); o.start(s); o.stop(s + .3); srcs.push(o);
      }
      // Charleston sur les contretemps
      const h = s + beat / 2;
      if (v > 1.6 && h < endAt) {
        const n = ac.createBufferSource(), hp = ac.createBiquadFilter(), g = ac.createGain();
        n.buffer = noise(ac); hp.type = "highpass"; hp.frequency.value = 7500;
        g.gain.setValueAtTime(.11, h); g.gain.exponentialRampToValueAtTime(.001, h + .06);
        n.connect(hp); hp.connect(g); g.connect(master); n.start(h); n.stop(h + .08); srcs.push(n);
      }
      // Arpège
      for (let e = 0; e < 2; e++) {
        const sa = s + e * beat / 2;
        if (sa < endAt) osc("triangle", ch[(q * 2 + e) % 3] * 2, sa, beat * .45, .05, .005, .2);
      }
    }
  }
  // Souffle sur chaque transition
  cuts.forEach(c => {
    if (!keep(c - .35)) return;
    const s = at(c - .35);
    const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    n.buffer = noise(ac); bp.type = "bandpass"; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, s); bp.frequency.exponentialRampToValueAtTime(5000, s + .7);
    g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.32, s + .35); g.gain.linearRampToValueAtTime(0, s + .75);
    n.connect(bp); bp.connect(g); g.connect(master); n.start(s); n.stop(s + .8); srcs.push(n);
  });
  return {
    stop() {
      try { master.gain.cancelScheduledValues(0); master.gain.setTargetAtTime(0, ac.currentTime, .05); } catch (e) { /* déjà arrêté */ }
      setTimeout(() => { srcs.forEach(n => { try { n.stop(); } catch (e) { /* déjà fini */ } }); try { comp.disconnect(); } catch (e) { /* */ } }, 150);
    }
  };
}

/* ---------- Lecteur ---------- */
export class MotionPlayer {
  constructor(canvas, spec, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.lang = opts.lang || "fr";
    this.loop = !!opts.loop;
    this.onTime = opts.onTime || null;
    this.onEnd = opts.onEnd || null;
    this.onState = opts.onState || null;
    this.sound = false;
    this.t = 0;
    this.playing = false;
    this.imgs = new Map();
    this.setFormat(opts.format || "16:9", true);
    this.setSpec(spec, true);
  }
  setFormat(f, silent) {
    this.format = FORMATS[f] ? f : "16:9";
    const F = FORMATS[this.format];
    const scale = this.scale || 1;
    this.canvas.width = Math.round(F.w * scale); this.canvas.height = Math.round(F.h * scale);
    if (!silent) this.render();
  }
  setScale(s) { this.scale = s; this.setFormat(this.format); }
  setSpec(spec, silent) {
    this.spec = spec || { scenes: [] };
    this.th = THEMES[this.spec.theme] || THEMES.nuit;
    const tl = timeline(this.spec);
    this.segs = tl.segs; this.total = tl.total;
    if (this.t > this.total) this.t = 0;
    this.ready = this.load();
    if (!silent) this.ready.then(() => this.render());
  }
  setLang(l) { this.lang = l === "en" ? "en" : "fr"; this.render(); }
  async load() {
    const srcs = [LOGO, ...(this.spec.scenes || []).map(s => s.image)].filter(Boolean);
    const list = await Promise.all(srcs.map(s => loadImage(s).then(im => [s, im])));
    list.forEach(([s, im]) => this.imgs.set(s, im));
    if (document.fonts) {
      await Promise.all(["800 40px Montserrat", "700 40px Montserrat", "600 20px 'Open Sans'"].map(f => document.fonts.load(f).catch(() => {})));
    }
  }
  get duration() { return this.total; }

  play() {
    if (this.playing) return;
    if (this.t >= this.total - .05) this.t = 0;
    this.playing = true;
    this._t0 = performance.now() - this.t * 1000;
    if (this.sound) this._audioOn();
    this.onState && this.onState(true);
    const tick = () => {
      if (!this.playing) return;
      this.t = (performance.now() - this._t0) / 1000;
      if (this.t >= this.total) {
        if (this.loop) { this.t = 0; this._t0 = performance.now(); if (this.sound) this._audioOn(); }
        else { this.t = this.total; this.render(); this.pause(); this.onEnd && this.onEnd(); return; }
      }
      this.render();
      this.onTime && this.onTime(this.t, this.total);
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }
  pause() {
    this.playing = false;
    cancelAnimationFrame(this._raf);
    this._audioOff();
    this.onState && this.onState(false);
  }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(t) {
    this.t = clamp(t, 0, this.total);
    this._t0 = performance.now() - this.t * 1000;
    if (this.playing && this.sound) this._audioOn();
    this.render();
    this.onTime && this.onTime(this.t, this.total);
  }
  setSound(on) {
    this.sound = !!on;
    if (this.playing) on ? this._audioOn() : this._audioOff();
  }
  _audioOn() {
    this._audioOff();
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ac = this.ac || new AC();
    if (this.ac.state === "suspended") this.ac.resume();
    this._score = playScore(this.ac, this.ac.destination, this.t, this.total, this.segs.slice(1).map(s => s.start));
  }
  _audioOff() { if (this._score) { this._score.stop(); this._score = null; } }
  destroy() { this.pause(); if (this.ac) this.ac.close().catch(() => {}); }

  /* Enregistre la vidéo complète (temps réel) et renvoie un fichier */
  async record({ onProgress, withSound = true } = {}) {
    await this.ready;
    if (!this.canvas.captureStream || !window.MediaRecorder) throw new Error("Votre navigateur ne permet pas l'export vidéo. Utilisez Chrome, Edge ou Firefox sur ordinateur.");
    this.pause();
    const types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    const mime = types.find(t => MediaRecorder.isTypeSupported(t)) || "";
    const stream = this.canvas.captureStream(30);
    let ac = null, score = null;
    if (withSound) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ac = new AC();
        const dest = ac.createMediaStreamDestination();
        dest.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
        this._recAudio = { ac, dest };
      }
    }
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise(res => { rec.onstop = res; });
    this.t = 0; this.render();
    rec.start(250);
    if (ac) score = playScore(ac, this._recAudio.dest, 0, this.total, this.segs.slice(1).map(s => s.start));
    const t0 = performance.now();
    await new Promise(res => {
      const step = () => {
        this.t = Math.min(this.total, (performance.now() - t0) / 1000);
        this.render();
        onProgress && onProgress(this.t / this.total);
        if (this.t >= this.total) return res();
        // setTimeout continue (plus lentement) si l'onglet passe en arrière-plan
        document.hidden ? setTimeout(step, 33) : requestAnimationFrame(step);
      };
      step();
    });
    await new Promise(r => setTimeout(r, 300));
    rec.stop();
    await done;
    if (score) score.stop();
    if (ac) setTimeout(() => ac.close().catch(() => {}), 400);
    stream.getTracks().forEach(tr => tr.stop());
    const type = (mime || "video/webm").split(";")[0];
    return new Blob(chunks, { type });
  }

  /* ---------- Dessin ---------- */
  render(t = this.t) {
    const { ctx, canvas } = this;
    const W = canvas.width, H = canvas.height;
    this.W = W; this.H = H; this.u = Math.min(W, H) / 100; this.portrait = H > W * 1.1; this.square = !this.portrait && W < H * 1.2;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    let idx = this.segs.findIndex(s => t >= s.start && t < s.start + s.dur);
    if (idx < 0) idx = this.segs.length - 1;
    const seg = this.segs[idx];
    const lt = t - seg.start;
    if (idx > 0 && lt < TR) {
      const prev = this.segs[idx - 1];
      this.drawSeg(prev, prev.dur + lt);
      const p = eio(lt / TR);
      const e = -.35 * W + p * 1.75 * W, slant = .28 * W;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(-W, 0); ctx.lineTo(e, 0); ctx.lineTo(e - slant, H); ctx.lineTo(-W, H); ctx.closePath(); ctx.clip();
      this.drawSeg(seg, lt);
      ctx.restore();
      const band = (off, w, col) => {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(e + off, 0); ctx.lineTo(e + off + w, 0); ctx.lineTo(e + off + w - slant, H); ctx.lineTo(e + off - slant, H); ctx.closePath(); ctx.fill();
      };
      band(0, .035 * W, this.th.accent);
      band(.05 * W, .012 * W, this.th.accent2);
      band(.075 * W, .005 * W, "rgba(255,255,255,.8)");
    } else {
      this.drawSeg(seg, lt);
    }
    // Barre de progression globale
    ctx.fillStyle = "rgba(255,255,255,.12)";
    ctx.fillRect(0, H - this.u * .55, W, this.u * .55);
    ctx.fillStyle = this.th.accent;
    ctx.fillRect(0, H - this.u * .55, W * clamp(t / this.total), this.u * .55);
    ctx.restore();
  }
  drawSeg(seg, lt) {
    if (seg.k === "intro") this.drawIntro(lt);
    else if (seg.k === "outro") this.drawOutro(lt, seg.dur);
    else this.drawScene(this.spec.scenes[seg.i], seg.i, lt, seg.dur);
  }

  /* Fond animé commun (intro et fin) */
  drawTechBg(lt, seed = 0) {
    const { ctx, W, H, u, th } = this;
    const g = ctx.createRadialGradient(W / 2, H * .42, 0, W / 2, H * .42, Math.max(W, H) * .8);
    g.addColorStop(0, th.bg2); g.addColorStop(1, th.bg1);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Rayons lumineux tournants
    ctx.save();
    ctx.translate(W / 2, H * .4);
    ctx.rotate(lt * .12 + seed);
    for (let i = 0; i < 18; i++) {
      ctx.rotate(Math.PI * 2 / 18);
      ctx.fillStyle = hexA(i % 2 ? th.accent : th.accent2, .05);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.max(W, H), -u * 6); ctx.lineTo(Math.max(W, H), u * 6); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // Sol en perspective (grille qui avance)
    const hy = H * .7;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, hy, W, H - hy); ctx.clip();
    ctx.strokeStyle = hexA(th.accent2, .28); ctx.lineWidth = Math.max(1, u * .12);
    for (let i = -14; i <= 14; i++) {
      ctx.beginPath(); ctx.moveTo(W / 2 + i * u * 1.5, hy); ctx.lineTo(W / 2 + i * u * 14, H); ctx.stroke();
    }
    for (let k = 0; k < 10; k++) {
      const z = ((k + lt * .9) % 10) / 10;
      const y = hy + (H - hy) * z * z;
      ctx.globalAlpha = z;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();
    const hg = ctx.createLinearGradient(0, hy - u * 4, 0, hy + u * 6);
    hg.addColorStop(0, hexA(th.accent, 0)); hg.addColorStop(.45, hexA(th.accent, .35)); hg.addColorStop(1, hexA(th.accent, 0));
    ctx.fillStyle = hg; ctx.fillRect(0, hy - u * 4, W, u * 10);
    // Particules
    for (let i = 0; i < 46; i++) {
      const x = rnd(i + seed * 7) * W;
      const sp = .03 + rnd(i * 3.1) * .06;
      const y = H - ((rnd(i * 1.7) + lt * sp) % 1) * H;
      const r = u * (.12 + rnd(i * 5.3) * .3);
      ctx.fillStyle = hexA(i % 3 ? th.accent2 : th.accent, .25 + rnd(i * 9.1) * .5);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawLogoDisc(cx, cy, r, lt, appear) {
    const { ctx, u, th } = this;
    const s = eback(appear);
    if (s <= 0.001) return;
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(s, s);
    // halo
    const hg = ctx.createRadialGradient(0, 0, r * .8, 0, 0, r * 1.9);
    hg.addColorStop(0, hexA(th.accent, .35)); hg.addColorStop(1, hexA(th.accent, 0));
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2); ctx.fill();
    // anneaux tournants
    ctx.lineWidth = u * .55; ctx.lineCap = "round";
    ctx.strokeStyle = th.accent;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.18, lt * 1.6, lt * 1.6 + Math.PI * 1.2); ctx.stroke();
    ctx.strokeStyle = th.accent2; ctx.lineWidth = u * .35;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.32, -lt * 1.1, -lt * 1.1 + Math.PI * .8); ctx.stroke();
    ctx.setLineDash([u * .4, u * 1.2]); ctx.strokeStyle = "rgba(255,255,255,.45)"; ctx.lineWidth = u * .2;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.45, lt * .5, lt * .5 + Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    // disque blanc + logo
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = u * 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    const logo = this.imgs.get(LOGO);
    if (logo) {
      const k = Math.min(r * 1.5 / logo.naturalWidth, r * 1.5 / logo.naturalHeight);
      ctx.drawImage(logo, -logo.naturalWidth * k / 2, -logo.naturalHeight * k / 2, logo.naturalWidth * k, logo.naturalHeight * k);
    }
    ctx.restore();
  }
  /* Texte cinétique : les mots montent un à un derrière un masque */
  kinetic(text, x, y, maxW, size, opts = {}) {
    const { ctx } = this;
    const { weight = 800, color = "#fff", lt = 0, delay = 0, step = .07, align = "left", maxLines = 4, lineH = 1.12, font = "Montserrat", alpha = 1 } = opts;
    if (!text) return y;
    let fs = size, lines;
    for (let k = 0; k < 6; k++) {
      ctx.font = `${weight} ${fs}px ${font}, Arial, sans-serif`;
      lines = this.wrap(text, maxW);
      if (lines.length <= maxLines) break;
      fs *= .88;
    }
    const lh = fs * lineH;
    ctx.textAlign = "left";
    let wi = 0;
    lines.forEach((ln, li) => {
      const words = ln.split(" ");
      const total = ctx.measureText(ln).width;
      let cx = align === "center" ? x - total / 2 : x;
      const ly = y + li * lh;
      ctx.save();
      ctx.beginPath(); ctx.rect(x - maxW, ly - fs * 1.05, maxW * 3, lh + fs * .3); ctx.clip();
      words.forEach(w => {
        const p = eo(prog(lt, delay + wi * step, delay + wi * step + .55));
        ctx.globalAlpha = p * alpha;
        ctx.fillStyle = color;
        ctx.textBaseline = "alphabetic";
        ctx.fillText(w, cx, ly + (1 - p) * fs * .9);
        cx += ctx.measureText(w + " ").width;
        wi++;
      });
      ctx.restore();
    });
    return y + lines.length * lh;
  }
  wrap(text, maxW) {
    const { ctx } = this;
    const out = [];
    String(text).split(/\n/).forEach(par => {
      let line = "";
      par.split(/\s+/).filter(Boolean).forEach(w => {
        const test = line ? line + " " + w : w;
        if (ctx.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test;
      });
      if (line) out.push(line);
    });
    return out;
  }
  para(text, x, y, maxW, size, lt, delay, color, alpha = 1, align = "left") {
    const { ctx } = this;
    if (!text) return y;
    ctx.font = `600 ${size}px "Open Sans", Arial, sans-serif`;
    const lines = this.wrap(text, maxW).slice(0, 5);
    lines.forEach((ln, i) => {
      const p = eo(prog(lt, delay + i * .12, delay + i * .12 + .6));
      ctx.globalAlpha = p * alpha;
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.fillText(ln, x + (align === "left" ? (1 - p) * size * 1.2 : 0), y + i * size * 1.42);
    });
    ctx.globalAlpha = 1; ctx.textAlign = "left";
    return y + lines.length * size * 1.42;
  }
  pill(text, x, y, size, bg, fg, p, align = "left") {
    const { ctx } = this;
    if (!text || p <= 0) return;
    ctx.font = `700 ${size}px Montserrat, Arial, sans-serif`;
    const w = ctx.measureText(text.toUpperCase()).width + size * 1.6, h = size * 2;
    const x0 = align === "center" ? x - w / 2 : x;
    ctx.save();
    ctx.globalAlpha = p;
    ctx.beginPath(); ctx.rect(x0, y - h, w * eo(p), h); ctx.clip();
    ctx.fillStyle = bg; this.rr(x0, y - h, w, h, h / 2); ctx.fill();
    ctx.fillStyle = fg; ctx.textBaseline = "middle";
    ctx.fillText(text.toUpperCase(), x0 + size * .8, y - h / 2 + size * .05);
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }
  rr(x, y, w, h, r) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  cover(img, zoom, px, py, alpha = 1) {
    const { ctx, W, H } = this;
    const k = Math.max(W / img.width, H / img.height) * zoom;
    const w = img.width * k, h = img.height * k;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, (W - w) / 2 + px * (w - W) / 2, (H - h) / 2 + py * (h - H) / 2, w, h);
    ctx.globalAlpha = 1;
  }

  drawIntro(lt) {
    const { ctx, W, H, u, th, lang } = this;
    this.drawTechBg(lt);
    const r = u * (this.portrait ? 15 : 13);
    const cy = H * (this.portrait ? .34 : .33);
    this.drawLogoDisc(W / 2, cy, r, lt, prog(lt, .1, .9));
    ctx.textAlign = "left";
    const maxW = W * (this.portrait ? .86 : .8);
    const y = this.kinetic(TXT(this.spec.titre, lang) || "ACCEEP Group", W / 2, cy + r * 1.9 + u * 6, maxW, u * (this.portrait ? 8 : 7.4), { lt, delay: .7, align: "center", maxLines: 3 });
    // trait lumineux
    const p = eo(prog(lt, 1.3, 2));
    ctx.fillStyle = th.accent;
    ctx.fillRect(W / 2 - u * 9 * p, y - u * 1.6, u * 18 * p, u * .5);
    this.para(TXT(this.spec.accroche, lang), W / 2, y + u * 3.6, maxW, u * 3.4, lt, 1.5, th.soft, 1, "center");
  }

  drawOutro(lt, dur) {
    const { ctx, W, H, u, th, lang } = this;
    this.drawTechBg(lt + 3, 2);
    const r = u * (this.portrait ? 11 : 9);
    const cy = H * (this.portrait ? .27 : .25);
    this.drawLogoDisc(W / 2, cy, r, lt, prog(lt, .15, .9));
    const maxW = W * (this.portrait ? .86 : .78);
    let y = this.kinetic(TXT(this.spec.fin, lang) || (lang === "en" ? "Let's talk about your project" : "Parlons de votre projet"),
      W / 2, cy + r * 2 + u * 6, maxW, u * (this.portrait ? 7.6 : 7), { lt, delay: .5, align: "center", maxLines: 3 });
    // Adresse du site dans une pastille pulsée
    const link = this.spec.lien || "www.acceep.group";
    const pp = eback(prog(lt, 1.2, 1.9));
    if (pp > 0) {
      const fs = u * 3.6;
      ctx.font = `800 ${fs}px Montserrat, Arial, sans-serif`;
      const w = ctx.measureText(link).width + fs * 2.4, h = fs * 2.3;
      const pulse = 1 + Math.sin(lt * 4) * .02;
      ctx.save();
      ctx.translate(W / 2, y + u * 4 + h / 2); ctx.scale(pp * pulse, pp * pulse);
      ctx.shadowColor = hexA(th.accent, .8); ctx.shadowBlur = u * 4;
      ctx.fillStyle = th.accent; this.rr(-w / 2, -h / 2, w, h, h / 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = th.bg1 === "#1a0a02" ? "#1a0a02" : "#fff";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(link, 0, fs * .05);
      ctx.restore();
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
      y += u * 4 + h;
    }
    const sig = TXT(this.spec.signature, lang) || "Fremont · Lubumbashi · Lomé";
    this.para(sig, W / 2, y + u * 6, maxW, u * 2.9, lt, 2.1, th.soft, 1, "center");
    // fondu final
    const f = prog(lt, dur - .6, dur);
    if (f > 0) { ctx.fillStyle = hexA(th.bg1, f * .85); ctx.fillRect(0, 0, W, H); }
  }

  drawScene(sc, i, lt, dur) {
    const { ctx, W, H, u, th, lang, portrait } = this;
    if (!sc) return;
    const img = this.imgs.get(sc.image);
    const n = this.spec.scenes.length;
    const big = img && img.naturalWidth >= W * .62 && img.naturalHeight >= H * .5;
    const kb = lt / dur;
    // Fond
    ctx.fillStyle = th.bg1; ctx.fillRect(0, 0, W, H);
    if (img && big) {
      const dir = i % 2 ? 1 : -1;
      this.cover(img, 1.06 + .12 * kb, dir * (kb - .5) * .9, .2 * (kb - .5));
    } else if (img) {
      this.cover(tinyOf(img), 1.15 + .1 * kb, 0, 0, .9);
    } else {
      const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, th.bg2); g.addColorStop(1, th.bg1);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    // Voile pour la lisibilité
    const ov = portrait ? ctx.createLinearGradient(0, 0, 0, H) : ctx.createLinearGradient(0, 0, W, 0);
    if (portrait) {
      ov.addColorStop(0, hexA(th.bg1, big ? .15 : .55)); ov.addColorStop(.42, hexA(th.bg1, .35)); ov.addColorStop(.62, hexA(th.bg1, .9)); ov.addColorStop(1, hexA(th.bg1, .97));
    } else {
      ov.addColorStop(0, hexA(th.bg1, .94)); ov.addColorStop(.45, hexA(th.bg1, .72)); ov.addColorStop(.75, hexA(th.bg1, big ? .12 : .5)); ov.addColorStop(1, hexA(th.bg1, big ? .05 : .45));
    }
    ctx.fillStyle = ov; ctx.fillRect(0, 0, W, H);
    // Petite image : présentée dans un cadre flottant net
    if (img && !big) {
      const ax = portrait ? W * .08 : W * (this.square ? .55 : .52), ay = portrait ? H * .07 : H * .13;
      const aw = portrait ? W * .84 : W * (this.square ? .4 : .42), ah = portrait ? H * .42 : H * .72;
      const k = Math.min(aw / img.naturalWidth, ah / img.naturalHeight, 2.4);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      const ap = eo(prog(lt, .15, 1.1));
      const fx = ax + (aw - w) / 2 + (1 - ap) * u * 12 + Math.sin(lt * 1.3) * u * .5;
      const fy = ay + (ah - h) / 2 + Math.cos(lt * 1.1) * u * .5;
      ctx.save();
      ctx.globalAlpha = ap;
      ctx.translate(fx + w / 2, fy + h / 2);
      ctx.scale(.92 + .08 * ap + kb * .03, .92 + .08 * ap + kb * .03);
      ctx.shadowColor = "rgba(0,0,0,.55)"; ctx.shadowBlur = u * 5; ctx.shadowOffsetY = u * 1.5;
      ctx.fillStyle = "#fff"; this.rr(-w / 2 - u * .6, -h / 2 - u * .6, w + u * 1.2, h + u * 1.2, u * 1.8); ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.save(); this.rr(-w / 2, -h / 2, w, h, u * 1.3); ctx.clip();
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      // reflet qui balaie l'image
      const sx = -w / 2 + ((lt * .35) % 1.6 - .3) * w * 1.4;
      const sg = ctx.createLinearGradient(sx, 0, sx + w * .25, 0);
      sg.addColorStop(0, "rgba(255,255,255,0)"); sg.addColorStop(.5, "rgba(255,255,255,.22)"); sg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = sg; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
      ctx.strokeStyle = th.accent; ctx.lineWidth = u * .35;
      this.rr(-w / 2 - u * 1.6, -h / 2 - u * 1.6, w + u * 3.2, h + u * 3.2, u * 2.4); ctx.globalAlpha = ap * .9; ctx.stroke();
      ctx.restore();
    }
    // Habillage « technologique » : coins, ligne de balayage, compteur
    const hp = eo(prog(lt, .1, .7));
    ctx.strokeStyle = hexA("#ffffff", .55 * hp); ctx.lineWidth = Math.max(1.5, u * .22);
    const m = u * 3.2, L = u * 4 * hp;
    [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, y, sx, sy]) => {
      ctx.beginPath(); ctx.moveTo(x, y + sy * L); ctx.lineTo(x, y); ctx.lineTo(x + sx * L, y); ctx.stroke();
    });
    const scanY = ((lt * .22) % 1) * H;
    const sl = ctx.createLinearGradient(0, scanY - u * 3, 0, scanY);
    sl.addColorStop(0, hexA(th.accent2, 0)); sl.addColorStop(1, hexA(th.accent2, .13));
    ctx.fillStyle = sl; ctx.fillRect(0, scanY - u * 3, W, u * 3);
    ctx.font = `700 ${u * 2.2}px Montserrat, Arial, sans-serif`;
    ctx.fillStyle = hexA("#ffffff", .8 * hp);
    ctx.textAlign = "right";
    ctx.fillText(`${String(i + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}`, W - m - u * 1.2, m + u * 3.4);
    ctx.textAlign = "left";
    // segments de progression des scènes
    const sw = u * 3.2, gap = u * .8;
    for (let k = 0; k < n; k++) {
      const x = W - m - u * 1.2 - (n - k) * (sw + gap) + gap;
      ctx.fillStyle = hexA("#ffffff", .25 * hp); ctx.fillRect(x, m + u * 5, sw, u * .45);
      const f = k < i ? 1 : k === i ? kb : 0;
      ctx.fillStyle = hexA(th.accent, hp); ctx.fillRect(x, m + u * 5, sw * f, u * .45);
    }
    // petit logo
    const logo = this.imgs.get(LOGO);
    if (logo) {
      const lh = u * 6.2, lw = logo.naturalWidth * lh / logo.naturalHeight;
      ctx.globalAlpha = hp;
      ctx.fillStyle = "rgba(255,255,255,.92)"; this.rr(m + u * 1.2, m + u * 1, lw + u * 2, lh + u * 1.2, u * 1.2); ctx.fill();
      ctx.drawImage(logo, m + u * 2.2, m + u * 1.6, lw, lh);
      ctx.globalAlpha = 1;
    }
    // Textes
    const out = 1 - eio(prog(lt, dur - .5, dur));
    const tx = portrait ? W * .08 : W * .07;
    const maxW = portrait ? W * .84 : (img && !big ? W * (this.square ? .44 : .4) : W * (this.square ? .62 : .5));
    let y = portrait ? H * .6 : H * (TXT(sc.texte, lang) ? .4 : .5);
    ctx.save();
    ctx.translate(-(1 - out) * u * 6, 0);
    this.pill(TXT(sc.badge, lang), tx, y - u * 7.2, u * 1.9, th.accent, th.bg1 === "#1a0a02" ? "#1a0a02" : "#fff", eo(prog(lt, .25, .8)) * out);
    y = this.kinetic(TXT(sc.titre, lang), tx, y, maxW, u * (portrait ? 7.6 : this.square ? 7.2 : 6.4), { lt, delay: .45, maxLines: 3, alpha: out });
    const bp = eo(prog(lt, 1, 1.6)) * out;
    ctx.fillStyle = th.accent; ctx.fillRect(tx, y - u * 1.2, u * 12 * bp, u * .55);
    ctx.fillStyle = th.accent2; ctx.fillRect(tx + u * 12.8 * bp, y - u * 1.2, u * 2.4 * bp, u * .55);
    this.para(TXT(sc.texte, lang), tx, y + u * 4.2, maxW, u * (portrait ? 3.4 : this.square ? 3.5 : 2.9), lt, 1.05, th.soft, out);
    ctx.restore();
  }
}

/* Image fixe d'une vidéo (vignette) */
export async function poster(spec, { lang = "fr", format = "16:9", t = null, width = 480 } = {}) {
  const c = document.createElement("canvas");
  const pl = new MotionPlayer(c, spec, { lang, format });
  pl.setScale(width / FORMATS[pl.format].w);
  await pl.ready;
  const tl = timeline(spec);
  const at = t != null ? t : (tl.segs[1] ? tl.segs[1].start + 2.2 : 2.5);
  pl.render(Math.min(at, tl.total - .1));
  return c.toDataURL("image/jpeg", .82);
}

/* ---------- Génération automatique à partir d'un texte ---------- */
// Chaque paragraphe (ou phrase) devient une scène ; « Titre : texte » ou « Titre – texte » est découpé.
export function autoScenes(text, images = []) {
  const blocks = String(text || "").split(/\n\s*\n|\n/).map(s => s.trim()).filter(Boolean);
  let parts = blocks;
  if (blocks.length < 2) parts = String(text || "").split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  return parts.slice(0, 12).map((p, k) => {
    let titre = p, texte = "";
    const m = p.match(/^(.{3,70}?)\s*[:–—|-]\s+(.+)$/);
    if (m) { titre = m[1]; texte = m[2]; }
    else if (p.split(/\s+/).length > 9) {
      const w = p.split(/\s+/);
      titre = w.slice(0, 6).join(" ").replace(/[,;.]$/, "");
      texte = w.slice(6).join(" ");
    }
    return { image: images.length ? images[k % images.length] : "", badge: { fr: "", en: "" }, titre: { fr: titre, en: "" }, texte: { fr: texte, en: "" } };
  });
}

/* Vidéos de démonstration, réalisées à partir des images du site */
export const DEMOS = [
  {
    id: "demo-showreel", categorie: "projets", vedette: true,
    titre_fr: "ACCEEP Group – L'énergie et l'industrie de demain", titre_en: "ACCEEP Group – Tomorrow's energy and industry",
    spec: {
      theme: "nuit", duree: 4.6, lien: "www.acceep.group",
      titre: { fr: "ACCEEP Group", en: "ACCEEP Group" },
      accroche: { fr: "L'énergie propre et l'industrie de demain, dès aujourd'hui", en: "Clean energy and tomorrow's industry, starting today" },
      fin: { fr: "Parlons de votre projet", en: "Let's talk about your project" },
      signature: { fr: "Fremont (USA) · Lubumbashi (RDC) · Lomé (Togo)", en: "Fremont (USA) · Lubumbashi (DRC) · Lomé (Togo)" },
      scenes: [
        { image: "/assets/img/solaire-eolien.jpg", badge: { fr: "Énergie propre", en: "Clean energy" }, titre: { fr: "Le soleil et le vent au service de l'Afrique", en: "Sun and wind powering Africa" }, texte: { fr: "Systèmes solaires et éoliens conçus, installés et entretenus par nos équipes.", en: "Solar and wind systems designed, installed and maintained by our teams." } },
        { image: "/assets/img/solaire-eolien-ciel.jpg", badge: { fr: "Énergie hybride", en: "Hybrid energy" }, titre: { fr: "Le soleil et le vent, réunis", en: "Sun and wind, combined" }, texte: { fr: "Des solutions combinées, adaptées à chaque site.", en: "Combined solutions, tailored to each site." } },
        { image: "/assets/img/machine-portique.jpg", badge: { fr: "Fabrication avancée", en: "Advanced manufacturing" }, titre: { fr: "Produire localement, avec précision", en: "Local production, with precision" }, texte: { fr: "Centres d'usinage CNC, tours et fabrication hybride de dernière génération.", en: "Latest-generation CNC machining centres, lathes and hybrid manufacturing." } },
        { image: "/assets/img/ingenieurs-site.jpg", badge: { fr: "Ingénierie & conception", en: "Engineering & design" }, titre: { fr: "De l'étude à la mise en service", en: "From study to commissioning" }, texte: { fr: "Une seule équipe pilote votre projet, du premier plan au premier kilowattheure.", en: "One team runs your project, from the first drawing to the first kilowatt-hour." } },
        { image: "/assets/img/equipe-polos.jpg", badge: { fr: "Notre équipe", en: "Our team" }, titre: { fr: "Des experts sur trois continents", en: "Experts on three continents" }, texte: { fr: "Un consortium américain engagé pour un avenir plus vert, plus propre et plus sain.", en: "An American consortium committed to a greener, cleaner, healthier future." } }
      ]
    }
  },
  {
    id: "demo-machines", categorie: "machines", vedette: false,
    titre_fr: "Nos machines de fabrication avancée", titre_en: "Our advanced manufacturing machines",
    spec: {
      theme: "solaire", duree: 4.2, lien: "www.acceep.group",
      titre: { fr: "Nos machines", en: "Our machines" },
      accroche: { fr: "Des machines-outils de dernière génération", en: "Latest-generation machine tools" },
      fin: { fr: "Votre pièce, fabriquée avec précision", en: "Your part, made with precision" },
      signature: { fr: "Demandez un devis sur www.acceep.group", en: "Request a quote at www.acceep.group" },
      scenes: [
        { image: "/assets/img/machine-cm2816.jpg", badge: { fr: "Fraisage CNC", en: "CNC milling" }, titre: { fr: "Centre d'usinage vertical CM-2816", en: "CM-2816 vertical machining centre" }, texte: { fr: "Compact et précis, pour la production de pièces en série.", en: "Compact and precise, for series production." } },
        { image: "/assets/img/machine-portique.jpg", badge: { fr: "Grandes pièces", en: "Large parts" }, titre: { fr: "Centre d'usinage à portique", en: "Gantry machining centre" }, texte: { fr: "Pour l'usinage de pièces de grandes dimensions.", en: "For machining large-size parts." } },
        { image: "/assets/img/machines-vm650-vmc4024.jpg", badge: { fr: "Fabrication hybride", en: "Hybrid manufacturing" }, titre: { fr: "VM650 FX & VMC-4024", en: "VM650 FX & VMC-4024" }, texte: { fr: "Usinage et fabrication additive métal réunis.", en: "Machining and metal additive manufacturing combined." } },
        { image: "/assets/img/machine-tour-jhl3020.jpg", badge: { fr: "Tournage CNC", en: "CNC turning" }, titre: { fr: "Tour CNC JHL-3020MYS", en: "JHL-3020MYS CNC lathe" }, texte: { fr: "Tournage et fraisage en une seule opération.", en: "Turning and milling in a single operation." } },
        { image: "/assets/img/decoupe-laser.jpg", badge: { fr: "Précision", en: "Precision" }, titre: { fr: "Découpe laser de précision", en: "Precision laser cutting" }, texte: { fr: "Des pièces nettes, prêtes à assembler.", en: "Clean parts, ready to assemble." } }
      ]
    }
  },
  {
    id: "demo-solaire", categorie: "energie", vedette: false,
    titre_fr: "Solaire et éolien : l'énergie qui change tout", titre_en: "Solar and wind: energy that changes everything",
    spec: {
      theme: "energie", duree: 4.4, lien: "www.acceep.group",
      titre: { fr: "Énergie propre", en: "Clean energy" },
      accroche: { fr: "Du kilowatt domestique à la ferme de 500 MW", en: "From home kilowatts to 500 MW farms" },
      fin: { fr: "Passez à l'énergie propre", en: "Switch to clean energy" },
      signature: { fr: "Étude gratuite sur www.acceep.group", en: "Free assessment at www.acceep.group" },
      scenes: [
        { image: "/assets/img/ferme-solaire.jpg", badge: { fr: "Fermes solaires", en: "Solar farms" }, titre: { fr: "Des fermes solaires clés en main", en: "Turnkey solar farms" }, texte: { fr: "Conception, installation et maintenance.", en: "Design, installation and maintenance." } },
        { image: "/assets/img/solaire-technicien.jpg", badge: { fr: "Installation", en: "Installation" }, titre: { fr: "Des techniciens formés sur le terrain", en: "Technicians trained in the field" }, texte: { fr: "Un travail soigné, sécurisé et durable.", en: "Careful, safe and lasting work." } },
        { image: "/assets/img/parc-eolien.jpg", badge: { fr: "Éolien", en: "Wind" }, titre: { fr: "La force du vent, jusqu'à 500 MW", en: "The power of the wind, up to 500 MW" }, texte: { fr: "De la petite éolienne aux grands parcs.", en: "From small turbines to large wind farms." } },
        { image: "/assets/img/solaire-eolien.jpg", badge: { fr: "Solaire + éolien", en: "Solar + wind" }, titre: { fr: "Le soleil et le vent, ensemble", en: "Sun and wind, together" }, texte: { fr: "Une énergie propre, produite au plus près de vos besoins.", en: "Clean energy, produced close to where you need it." } }
      ]
    }
  }
];
