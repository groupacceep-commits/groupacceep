/* =========================================================
   ACCEEP Group – Connexion / inscription (e-mail, Google, Apple, SMS)
   ========================================================= */
import { sb, $, $$, lang, profil, estStaff } from "./supa.js";

const CFG = window.ACCEEP_CONFIG || {};
const M = {
  fr: {
    required: "Champ obligatoire.", email: "Adresse e-mail invalide.", tel: "Numéro invalide (ex. +228 90 00 00 00).",
    pass: "8 caractères minimum.", consent: "Veuillez accepter pour continuer.", country: "Veuillez choisir votre pays.",
    badLogin: "E-mail ou mot de passe incorrect.", notConfirmed: "Confirmez d'abord votre adresse e-mail (vérifiez votre boîte de réception).",
    created: "Compte créé ! Un e-mail de confirmation vient de vous être envoyé : cliquez sur le lien pour activer votre espace.",
    exists: "Un compte existe déjà avec cette adresse. Connectez-vous ou réinitialisez votre mot de passe.",
    magicSent: "Lien de connexion envoyé ! Ouvrez votre boîte e-mail et cliquez sur le lien.",
    resetSent: "E-mail envoyé : suivez le lien pour choisir un nouveau mot de passe.",
    needEmail: "Saisissez d'abord votre adresse e-mail ci-dessus.",
    codeSent: "Code envoyé par SMS. Saisissez-le ci-dessous.", badCode: "Code incorrect ou expiré.",
    verify: "Vérifier le code", sendCode: "Recevoir le code", passSaved: "Mot de passe enregistré. Redirection…",
    welcome: "Connexion réussie. Redirection…", providerOff: "Ce mode de connexion n'est pas encore activé. Utilisez votre e-mail.",
    generic: "Une erreur est survenue. Réessayez dans un instant.", tooMany: "Trop de tentatives. Patientez quelques minutes."
  },
  en: {
    required: "Required field.", email: "Invalid email address.", tel: "Invalid number (e.g. +1 510 774 8495).",
    pass: "At least 8 characters.", consent: "Please accept to continue.", country: "Please select your country.",
    badLogin: "Incorrect email or password.", notConfirmed: "Please confirm your email address first (check your inbox).",
    created: "Account created! A confirmation email has been sent: click the link to activate your space.",
    exists: "An account already exists with this email. Log in or reset your password.",
    magicSent: "Login link sent! Open your inbox and click the link.",
    resetSent: "Email sent: follow the link to choose a new password.",
    needEmail: "Enter your email address above first.",
    codeSent: "Code sent by SMS. Enter it below.", badCode: "Incorrect or expired code.",
    verify: "Verify code", sendCode: "Get the code", passSaved: "Password saved. Redirecting…",
    welcome: "Logged in. Redirecting…", providerOff: "This sign-in method is not enabled yet. Please use your email.",
    generic: "Something went wrong. Please try again.", tooMany: "Too many attempts. Please wait a few minutes."
  }
};
const t = k => M[lang()][k];
const base = location.href.split(/[?#]/)[0].replace(/[^/]*$/, "");
const redirectTo = page => `${base}${page}`;

/* ---------- Onglets et panneaux ---------- */
const panels = $$("[data-panel]");
function show(name) {
  panels.forEach(p => { p.hidden = p.dataset.panel !== name; });
  $$(".auth__tabs button").forEach(b => { const on = b.dataset.tab === name; b.classList.toggle("is-active", on); b.setAttribute("aria-selected", String(on)); });
  $("#authSocial").hidden = !(name === "login" || name === "signup");
  $(".auth__tabs").hidden = !(name === "login" || name === "signup");
  msg();
}
$$(".auth__tabs button").forEach(b => b.addEventListener("click", () => show(b.dataset.tab)));
$$("[data-back]").forEach(b => b.addEventListener("click", () => show("login")));

/* ---------- Messages ---------- */
function msg(text, type = "ok") {
  const box = $("#authMsg");
  if (!text) { box.hidden = true; return; }
  box.className = `auth__msg auth__msg--${type}`;
  box.innerHTML = `<i class="fa-solid ${type === "ok" ? "fa-circle-check" : "fa-circle-exclamation"}"></i> <span></span>`;
  box.querySelector("span").textContent = text;
  box.hidden = false;
}
function fieldErr(input, text) {
  const f = input.closest(".field");
  f.classList.toggle("is-invalid", !!text);
  $("small", f).textContent = text || "";
  return !text;
}
function errText(error) {
  const m = (error && (error.message || error.error_description || "")).toLowerCase();
  if (m.includes("invalid login")) return t("badLogin");
  if (m.includes("not confirmed")) return t("notConfirmed");
  if (m.includes("already registered") || m.includes("already been registered")) return t("exists");
  if (m.includes("provider is not enabled") || m.includes("unsupported provider") || m.includes("sms")) return t("providerOff");
  if (m.includes("rate limit") || m.includes("too many")) return t("tooMany");
  return t("generic");
}
const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const isTel = v => /^\+[\d\s().-]{7,}$/.test(v.trim());
const busy = (form, on) => { const b = $('button[type="submit"]', form); b.disabled = on; b.classList.toggle("is-busy", on); };

/* ---------- Afficher / masquer le mot de passe ---------- */
$$(".pass__eye").forEach(b => b.addEventListener("click", () => {
  const i = b.previousElementSibling; const shown = i.type === "text";
  i.type = shown ? "password" : "text";
  b.innerHTML = `<i class="fa-regular ${shown ? "fa-eye" : "fa-eye-slash"}"></i>`;
}));
const meter = $(".pass-meter span");
$("#sPass").addEventListener("input", e => {
  const v = e.target.value; let s = 0;
  if (v.length >= 8) s++; if (/[A-Z]/.test(v) && /[a-z]/.test(v)) s++; if (/\d/.test(v)) s++; if (/[^\w]/.test(v) || v.length >= 12) s++;
  meter.style.width = `${s * 25}%`;
  meter.style.background = ["var(--danger)", "var(--danger)", "var(--orange)", "var(--blue)", "var(--green)"][s];
});

/* ---------- Après connexion : vers le bon espace ---------- */
async function goToSpace() {
  const next = new URLSearchParams(location.search).get("next");
  const p = await profil();
  // Seuls le DG et les administrateurs nommés par lui vont à la gestion ; tous les autres, à leur espace
  const dest = estStaff(p) && next !== "espace" ? "admin.html" : "espace.html";
  location.replace(`${dest}?lang=${lang()}`);
}

/* ---------- Connexion e-mail ---------- */
$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const email = $("#lEmail"), pass = $("#lPass");
  const ok = [fieldErr(email, isEmail(email.value) ? "" : t("email")), fieldErr(pass, pass.value ? "" : t("required"))].every(Boolean);
  if (!ok) return;
  busy(e.target, true);
  const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
  busy(e.target, false);
  if (error) return msg(errText(error), "err");
  msg(t("welcome"));
  goToSpace();
});

$("#magicBtn").addEventListener("click", async () => {
  const email = $("#lEmail");
  if (!isEmail(email.value)) { fieldErr(email, t("email")); return msg(t("needEmail"), "err"); }
  const { error } = await sb.auth.signInWithOtp({ email: email.value.trim(), options: { emailRedirectTo: redirectTo("espace.html"), shouldCreateUser: false } });
  msg(error ? errText(error) : t("magicSent"), error ? "err" : "ok");
});

$("#forgotBtn").addEventListener("click", async () => {
  const email = $("#lEmail");
  if (!isEmail(email.value)) { fieldErr(email, t("email")); return msg(t("needEmail"), "err"); }
  const { error } = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: redirectTo("connexion.html") });
  msg(error ? errText(error) : t("resetSent"), error ? "err" : "ok");
});

/* ---------- Inscription ---------- */
const signup = $("#signupForm2");
const accType = () => $('input[name="acc"]:checked', signup).value;
$$('input[name="acc"]', signup).forEach(r => r.addEventListener("change", () => {
  $$("[data-show-acc]").forEach(el => { el.hidden = !el.dataset.showAcc.split(" ").includes(accType()); });
}));
signup.addEventListener("submit", async e => {
  e.preventDefault();
  const f = id => $(id);
  const checks = [
    fieldErr(f("#sNom"), f("#sNom").value.trim().length >= 2 ? "" : t("required")),
    fieldErr(f("#sPrenom"), f("#sPrenom").value.trim().length >= 2 ? "" : t("required")),
    fieldErr(f("#sEmail"), isEmail(f("#sEmail").value) ? "" : t("email")),
    fieldErr(f("#sTel"), isTel(f("#sTel").value) ? "" : t("tel")),
    fieldErr(f("#sOrg"), accType() === "partenaire" && f("#sOrg").value.trim().length < 2 ? t("required") : ""),
    fieldErr(f("#sPays"), f("#sPays").value ? "" : t("country")),
    fieldErr(f("#sPass"), f("#sPass").value.length >= 8 ? "" : t("pass"))
  ];
  const consent = f("#sConsent").checked;
  $("#sConsentErr").textContent = consent ? "" : t("consent");
  if (!checks.every(Boolean) || !consent) return;
  busy(signup, true);
  // Un compte déjà ouvert sur cet appareil (ex. celui du DG) est fermé d'abord :
  // le nouveau compte ne doit jamais hériter de sa session ni de ses droits
  if ((await sb.auth.getSession()).data.session) await sb.auth.signOut({ scope: "local" });
  const { data, error } = await sb.auth.signUp({
    email: f("#sEmail").value.trim(),
    password: f("#sPass").value,
    options: {
      emailRedirectTo: redirectTo("espace.html"),
      data: {
        nom: f("#sNom").value.trim(), prenom: f("#sPrenom").value.trim(), telephone: f("#sTel").value.trim(),
        organisation: f("#sOrg").value.trim(), pays: f("#sPays").value, type_compte: accType()
      }
    }
  });
  busy(signup, false);
  if (error) return msg(errText(error), "err");
  if (data.session) { msg(t("welcome")); return goToSpace(); }
  signup.reset();
  msg(t("created"));
});

/* ---------- Google, Apple, téléphone ---------- */
const providers = CFG.auth || {};
$$("[data-provider]").forEach(b => {
  const p = b.dataset.provider;
  if (!providers[p]) { b.hidden = true; return; }
  b.addEventListener("click", async () => {
    if (p === "phone") return show("phone");
    const { error } = await sb.auth.signInWithOAuth({ provider: p, options: { redirectTo: redirectTo("espace.html") } });
    if (error) msg(errText(error), "err");
  });
});
if (!Object.values(providers).some(Boolean)) $(".auth__or").hidden = true;

let phoneSent = false;
$("#phoneForm").addEventListener("submit", async e => {
  e.preventDefault();
  const tel = $("#pTel"), code = $("#pCode");
  const phone = tel.value.replace(/[\s().-]/g, "");
  if (!phoneSent) {
    if (!fieldErr(tel, isTel(tel.value) ? "" : t("tel"))) return;
    busy(e.target, true);
    const { error } = await sb.auth.signInWithOtp({ phone });
    busy(e.target, false);
    if (error) return msg(errText(error), "err");
    phoneSent = true;
    $("#phoneStep2").hidden = false;
    $("#phoneBtnLbl").textContent = t("verify");
    code.focus();
    return msg(t("codeSent"));
  }
  if (!fieldErr(code, /^\d{6}$/.test(code.value.trim()) ? "" : t("badCode"))) return;
  busy(e.target, true);
  const { error } = await sb.auth.verifyOtp({ phone, token: code.value.trim(), type: "sms" });
  busy(e.target, false);
  if (error) return msg(t("badCode"), "err");
  msg(t("welcome"));
  goToSpace();
});

/* ---------- Réinitialisation du mot de passe ---------- */
$("#resetForm").addEventListener("submit", async e => {
  e.preventDefault();
  const p = $("#rPass");
  if (!fieldErr(p, p.value.length >= 8 ? "" : t("pass"))) return;
  busy(e.target, true);
  const { error } = await sb.auth.updateUser({ password: p.value });
  busy(e.target, false);
  if (error) return msg(errText(error), "err");
  msg(t("passSaved"));
  setTimeout(goToSpace, 900);
});

/* ---------- État initial ---------- */
sb.auth.onAuthStateChange(event => { if (event === "PASSWORD_RECOVERY") show("reset"); });
const initial = new URLSearchParams(location.search).get("mode");
show(initial === "inscription" || initial === "signup" ? "signup" : "login");
document.addEventListener("acceep:lang", () => {
  if (!phoneSent) $("#phoneBtnLbl").textContent = t("sendCode"); else $("#phoneBtnLbl").textContent = t("verify");
});
// Déjà connecté (et pas en train de changer de mot de passe) : direction l'espace
// Sur l'onglet « Créer un compte », on reste sur le formulaire : l'inscription fermera la session en cours
if (!location.hash.includes("type=recovery") && !(initial === "inscription" || initial === "signup")) {
  const { data } = await sb.auth.getSession();
  if (data.session) goToSpace();
}
