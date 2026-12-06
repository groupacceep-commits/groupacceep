/* =========================================================
   ACCEEP Group – Carte professionnelle (client / partenaire)
   Format CR80 : 85,6 × 54 mm, dessinée à 300 dpi (1011 × 638 px)
   Recto : identité · Verso : QR code de vérification + contacts
   ========================================================= */
export const W = 1011, H = 638;
const C = { green: "#62A73B", orange: "#F7941D", blue: "#0087CD", navy: "#002B4F", ink: "#1d2430", muted: "#666b70", tint: "#f5f8f2", line: "#e4e8e2", red: "#c62828" };
const SITE = "https://www.acceep.group";

/* ---------- Bibliothèques (chargées à la demande) ---------- */
const loaded = {};
function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => ko(new Error("Chargement impossible : " + src));
    document.head.appendChild(s);
  });
  return loaded[src];
}
const loadQR = () => loadScript("https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js");
const loadPDF = () => loadScript("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js");

const images = {};
function loadImage(src) {
  if (!src) return Promise.resolve(null);
  if (!images[src]) images[src] = new Promise(ok => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });
  return images[src];
}

/* ---------- Aides de dessin ---------- */
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function fit(ctx, text, maxW, size, weight = 700, family = "Montserrat") {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${family}, Arial, sans-serif`; s -= 1; } while (ctx.measureText(text).width > maxW && s > 12);
  return text;
}
function wrap(ctx, text, x, y, maxW, lh, maxLines = 4) {
  const words = String(text).split(/\s+/);
  let line = "", n = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y); y += lh; line = words[i]; n++;
      if (n >= maxLines - 1) { line = words.slice(i).join(" "); break; }
    } else line = test;
  }
  ctx.fillText(line, x, y);
  return y + lh;
}
function stripe(ctx, y, h) {
  [C.green, C.navy, C.blue, C.orange].forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(i * W / 4, y, W / 4 + 1, h); });
}
function drawLogo(ctx, logo, x, y, h) {
  if (!logo) return 0;
  const w = h * logo.width / logo.height;
  ctx.drawImage(logo, x, y, w, h);
  return w;
}
const fmt = d => d ? new Date(d + "T00:00:00").toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
export const verifyUrl = carte => `${SITE}/verifier?c=${carte.jeton || ""}`;

async function fontsReady() {
  try { await Promise.all([document.fonts.load("800 40px Montserrat"), document.fonts.load("600 20px Montserrat"), document.fonts.load("400 20px 'Open Sans'")]); } catch (e) { /* polices système */ }
}

/* ---------- Recto ---------- */
export async function drawRecto(canvas, d, photoUrl) {
  await fontsReady();
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const partner = d.type === "partenaire", indiv = d.type === "particulier";
  const accent = partner ? C.blue : indiv ? C.orange : C.green;
  const [logo, photo] = await Promise.all([loadImage("assets/img/logo-acceep-300.png"), loadImage(photoUrl)]);

  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  stripe(ctx, 0, 14);

  // En-tête : logo sur fond clair + nom de l'organisation
  const lw = drawLogo(ctx, logo, 38, 34, 104);
  const tx = 38 + lw + 18;
  ctx.textBaseline = "alphabetic";
  ctx.font = "800 34px Montserrat, Arial, sans-serif"; ctx.fillStyle = C.green; ctx.fillText("ACCEEP", tx, 84);
  const aw = ctx.measureText("ACCEEP").width;
  ctx.fillStyle = C.blue; ctx.fillText("-GROUP", tx + aw, 84);
  ctx.font = "600 14px 'Open Sans', Arial, sans-serif"; ctx.fillStyle = C.muted;
  ctx.fillText("American Consortium for Clean", tx, 110);
  ctx.fillText("Electrical Energy Production", tx, 128);

  // Pastille du type de carte
  const label = partner ? "PARTENAIRE · PARTNER" : indiv ? "PARTICULIER · INDIVIDUAL" : "CLIENT · CUSTOMER";
  ctx.font = "800 19px Montserrat, Arial, sans-serif";
  const bw = ctx.measureText(label).width + 44;
  ctx.fillStyle = accent; rr(ctx, W - bw - 36, 52, bw, 50, 25); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.fillText(label, W - bw - 36 + 22, 84);

  // Photo (ou initiales)
  const px = 40, py = 176, pw = 230, ph = 290;
  ctx.save(); rr(ctx, px, py, pw, ph, 20); ctx.clip();
  if (photo) {
    const s = Math.max(pw / photo.width, ph / photo.height);
    ctx.drawImage(photo, px + (pw - photo.width * s) / 2, py + (ph - photo.height * s) / 2, photo.width * s, photo.height * s);
  } else {
    ctx.fillStyle = C.tint; ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = C.navy; ctx.font = "800 96px Montserrat, Arial, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(((d.prenom || "").charAt(0) + (d.nom || "").charAt(0)).toUpperCase() || "A", px + pw / 2, py + ph / 2 + 34);
    ctx.textAlign = "left";
  }
  ctx.restore();
  ctx.lineWidth = 5; ctx.strokeStyle = accent; rr(ctx, px, py, pw, ph, 20); ctx.stroke();

  // Identité
  const ix = 304, iw = W - ix - 40;
  ctx.fillStyle = C.navy;
  ctx.font = "600 30px Montserrat, Arial, sans-serif"; fit(ctx, d.prenom || "", iw, 30, 600); ctx.fillText(d.prenom || "", ix, 214);
  const nom = (d.nom || "NOM").toUpperCase();
  fit(ctx, nom, iw, 48, 800); ctx.fillText(nom, ix, 266);
  ctx.fillStyle = accent; ctx.fillRect(ix, 284, 70, 6);
  let y = 326;
  ctx.fillStyle = C.ink;
  if (d.fonction) { fit(ctx, d.fonction, iw, 24, 600, "'Open Sans'"); ctx.fillText(d.fonction, ix, y); y += 34; }
  if (d.organisation) { ctx.fillStyle = C.muted; fit(ctx, d.organisation, iw, 22, 600, "'Open Sans'"); ctx.fillText(d.organisation, ix, y); }

  // Champs
  const field = (lbl, val, x, yy, w) => {
    ctx.fillStyle = C.muted; ctx.font = "700 14px Montserrat, Arial, sans-serif"; ctx.fillText(lbl, x, yy);
    ctx.fillStyle = C.navy; fit(ctx, val || "—", w, 23, 800); ctx.fillText(val || "—", x, yy + 30);
  };
  field("N° / No.", d.numero || "ACC-…", ix, 410, 330);
  field("PAYS / COUNTRY", d.pays, ix + 350, 410, 300);
  field("ÉMISE / ISSUED", fmt(d.emise_le), ix, 482, 330);
  field("VALIDE JUSQU'AU / VALID UNTIL", fmt(d.expire_le), ix + 350, 482, 320);

  // Bandeau bas
  ctx.fillStyle = C.navy; ctx.fillRect(0, H - 64, W, 64);
  ctx.fillStyle = "#fff"; ctx.font = "700 20px Montserrat, Arial, sans-serif"; ctx.fillText("www.acceep.group", 40, H - 24);
  ctx.textAlign = "right"; ctx.fillStyle = C.orange; ctx.font = "600 17px 'Open Sans', Arial, sans-serif";
  ctx.fillText("Énergie propre pour tous · Clean energy for everyone", W - 40, H - 25);
  ctx.textAlign = "left";

  statutOverlay(ctx, d);
  return canvas;
}

/* ---------- Verso ---------- */
export async function drawVerso(canvas, d) {
  await Promise.all([fontsReady(), loadQR()]);
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const partner = d.type === "partenaire", indiv = d.type === "particulier";
  const accent = partner ? C.blue : indiv ? C.orange : C.green;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  stripe(ctx, 0, 14);

  // QR code de vérification
  const qx = 44, qy = 70, qs = 330;
  ctx.fillStyle = "#fff"; ctx.strokeStyle = C.line; ctx.lineWidth = 3; rr(ctx, qx - 14, qy - 14, qs + 28, qs + 28, 18); ctx.fill(); ctx.stroke();
  const qr = window.qrcode(0, "M");
  qr.addData(verifyUrl(d)); qr.make();
  const n = qr.getModuleCount(), cell = qs / n;
  ctx.fillStyle = C.navy;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(qx + c * cell, qy + r * cell, Math.ceil(cell), Math.ceil(cell));
  ctx.fillStyle = C.muted; ctx.font = "700 16px Montserrat, Arial, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("Scannez pour vérifier", qx + qs / 2, qy + qs + 46);
  ctx.font = "600 14px 'Open Sans', Arial, sans-serif"; ctx.fillText("Scan to verify", qx + qs / 2, qy + qs + 68);
  ctx.textAlign = "left";

  // Texte
  const tx = 430, tw = W - tx - 40;
  ctx.fillStyle = C.navy; ctx.font = "800 28px Montserrat, Arial, sans-serif";
  ctx.fillText(partner ? "Carte partenaire officielle" : indiv ? "Carte particulier officielle" : "Carte client officielle", tx, 92);
  ctx.fillStyle = accent; ctx.fillRect(tx, 108, 70, 6);
  ctx.fillStyle = C.ink; ctx.font = "400 18px 'Open Sans', Arial, sans-serif";
  let y = wrap(ctx, "Cette carte est personnelle et reste la propriété d'ACCEEP Group. Si vous la trouvez, merci de la remettre à l'un de nos bureaux.", tx, 150, tw, 26, 4);
  ctx.fillStyle = C.muted; ctx.font = "italic 400 15px 'Open Sans', Arial, sans-serif";
  y = wrap(ctx, "This card is personal and remains the property of ACCEEP Group. If found, please return it to one of our offices.", tx, y + 4, tw, 22, 3);

  ctx.font = "700 15px Montserrat, Arial, sans-serif"; ctx.fillStyle = C.navy;
  const off = [["Fremont, USA", "+1 510 774 8495"], ["Lubumbashi, RDC", "+243 840 615 823"], ["Lomé, Togo", "+228 90 77 77 44"]];
  y += 18;
  off.forEach(([v, t]) => {
    ctx.fillStyle = C.orange; ctx.beginPath(); ctx.arc(tx + 6, y - 6, 5, 0, 7); ctx.fill();
    ctx.fillStyle = C.navy; ctx.font = "700 16px Montserrat, Arial, sans-serif"; ctx.fillText(v, tx + 20, y);
    ctx.fillStyle = C.ink; ctx.font = "400 16px 'Open Sans', Arial, sans-serif"; ctx.fillText(t, tx + 210, y);
    y += 30;
  });

  // Signature
  ctx.strokeStyle = C.navy; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tx, 520); ctx.lineTo(tx + 260, 520); ctx.stroke();
  ctx.fillStyle = C.muted; ctx.font = "600 14px 'Open Sans', Arial, sans-serif";
  ctx.fillText("Le Directeur Général · CEO", tx, 542);
  ctx.textAlign = "right"; ctx.fillStyle = C.navy; ctx.font = "800 18px Montserrat, Arial, sans-serif";
  ctx.fillText(d.numero || "", W - 40, 540); ctx.textAlign = "left";

  ctx.fillStyle = C.navy; ctx.fillRect(0, H - 64, W, 64);
  ctx.fillStyle = "#fff"; ctx.font = "600 17px 'Open Sans', Arial, sans-serif";
  ctx.fillText("contact@acceep-group.com", 40, H - 25);
  ctx.textAlign = "right"; ctx.font = "700 19px Montserrat, Arial, sans-serif"; ctx.fillText("www.acceep.group", W - 40, H - 24); ctx.textAlign = "left";

  statutOverlay(ctx, d);
  return canvas;
}

function statutOverlay(ctx, d) {
  const expired = d.expire_le && new Date(d.expire_le + "T23:59:59") < new Date();
  const txt = d.statut === "revoquee" ? "RÉVOQUÉE · REVOKED" : d.statut === "suspendue" ? "SUSPENDUE · SUSPENDED" : expired ? "EXPIRÉE · EXPIRED" : "";
  if (!txt) return;
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-0.32);
  ctx.font = "800 64px Montserrat, Arial, sans-serif"; ctx.textAlign = "center";
  ctx.lineWidth = 6; ctx.strokeStyle = "rgba(198,40,40,.85)"; ctx.fillStyle = "rgba(198,40,40,.12)";
  const tw = ctx.measureText(txt).width + 60;
  rr(ctx, -tw / 2, -58, tw, 96, 16); ctx.fill(); ctx.stroke();
  ctx.fillStyle = C.red; ctx.fillText(txt, 0, 12);
  ctx.restore();
}

/* ---------- Exports ---------- */
const nomFichier = d => `carte-acceep-${(d.numero || "brouillon").toLowerCase()}`;
function download(url, name) { const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); }

export function exportImages(recto, verso, d, type = "png") {
  const mime = type === "jpeg" ? "image/jpeg" : "image/png";
  download(recto.toDataURL(mime, 0.95), `${nomFichier(d)}-recto.${type === "jpeg" ? "jpg" : "png"}`);
  setTimeout(() => download(verso.toDataURL(mime, 0.95), `${nomFichier(d)}-verso.${type === "jpeg" ? "jpg" : "png"}`), 400);
}

/* PDF au format carte (2 pages : recto puis verso) */
export async function buildPDF(recto, verso) {
  await loadPDF();
  const pdf = new window.jspdf.jsPDF({ orientation: "landscape", unit: "mm", format: [85.6, 54], compress: true });
  pdf.addImage(recto.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 85.6, 54);
  pdf.addPage([85.6, 54], "landscape");
  pdf.addImage(verso.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, 85.6, 54);
  return pdf;
}
export async function exportPDF(recto, verso, d) { (await buildPDF(recto, verso)).save(`${nomFichier(d)}.pdf`); }
export async function pdfBase64(recto, verso) { return (await buildPDF(recto, verso)).output("datauristring").split(",")[1]; }

/* Impression : feuille A4 avec recto et verso à taille réelle et traits de coupe */
export function imprimer(recto, verso, d) {
  const w = window.open("", "_blank");
  if (!w) return false;
  const r = recto.toDataURL("image/png"), v = verso.toDataURL("image/png");
  w.document.write(`<!DOCTYPE html><html><head><title>${nomFichier(d)}</title><style>
    @page { size: A4; margin: 15mm; } body { margin: 0; font-family: Arial, sans-serif; color: #444; }
    .card { width: 85.6mm; height: 54mm; display: block; outline: .2mm dashed #999; outline-offset: 2mm; margin: 0 0 14mm; }
    p { font-size: 9pt; margin: 0 0 4mm; }
  </style></head><body><p>Recto</p><img class="card" src="${r}"><p>Verso</p><img class="card" src="${v}">
  <p>Imprimer à 100 % (taille réelle), découper le long des pointillés.</p>
  <script>window.onload = () => { setTimeout(() => window.print(), 300); };<\/script></body></html>`);
  w.document.close();
  return true;
}
