/* =========================================================
   ACCEEP Group – Interactions du site (bilingue FR / EN)
   Un seul script pour toutes les pages : chaque bloc vérifie
   que ses éléments existent avant de s'activer.
   ========================================================= */
(function () {
  "use strict";

  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => [...ctx.querySelectorAll(s)];
  const I18N = window.ACCEEP_I18N;
  const LANGS = ["fr", "en"];
  let lang = "fr";
  const T = () => I18N.js[lang];
  const onLang = []; // fonctions à rappeler à chaque changement de langue

  /* =========================================================
     1. Traduction
     ========================================================= */
  const textEls = $$("[data-i18n]");
  textEls.forEach(el => { el.dataset.fr = el.innerHTML; });
  const attrEls = $$("[data-i18n-attr]");
  const parseAttrs = el => el.dataset.i18nAttr.split(";").map(p => p.split(":").map(s => s.trim()));
  const frAttrs = new WeakMap(); // élément -> { attribut: valeur française }
  attrEls.forEach(el => {
    const store = {};
    parseAttrs(el).forEach(([attr]) => { store[attr] = el.getAttribute(attr) || ""; });
    frAttrs.set(el, store);
  });

  /* ---------- Textes modifiés depuis le logiciel de gestion ---------- */
  const CMS_CFG = window.ACCEEP_CONFIG || {};
  const EDIT = new URLSearchParams(location.search).get("edit") === "1";
  // Nettoyage : seules les balises de mise en forme simples sont conservées
  const ALLOWED = new Set(["STRONG", "B", "EM", "I", "SPAN", "BR", "SMALL", "A"]);
  function clean(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = String(html ?? "");
    const walk = node => [...node.childNodes].forEach(n => {
      if (n.nodeType !== 1) return;
      if (!ALLOWED.has(n.tagName)) { n.replaceWith(document.createTextNode(n.textContent)); return; }
      [...n.attributes].forEach(a => {
        const ok = (a.name === "class") || (n.tagName === "A" && a.name === "href" && /^(https?:|mailto:|tel:|#|[\w-]+\.html)/i.test(a.value));
        if (!ok) n.removeAttribute(a.name);
      });
      walk(n);
    });
    walk(tpl.content);
    return tpl.innerHTML;
  }
  function applyOverrides(rows) {
    const map = {};
    (rows || []).forEach(r => { map[r.cle] = r; });
    textEls.forEach(el => {
      const r = map[el.dataset.i18n];
      if (r && r.fr != null && r.fr !== "") el.dataset.fr = clean(r.fr);
    });
    attrEls.forEach(el => parseAttrs(el).forEach(([attr, key]) => {
      const r = map[key];
      if (r && r.fr) frAttrs.get(el)[attr] = r.fr.replace(/<[^>]*>/g, "");
    }));
    Object.values(map).forEach(r => { if (r.en != null && r.en !== "") I18N.en[r.cle] = clean(r.en); });
  }
  const CMS_CACHE = "acceep-cms";
  if (!EDIT) { try { applyOverrides(JSON.parse(localStorage.getItem(CMS_CACHE) || "[]")); } catch (e) { /* cache illisible */ } }

  function authToken() {
    try {
      const ref = new URL(CMS_CFG.supabaseUrl).hostname.split(".")[0];
      const s = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`) || "null");
      return s && s.access_token && s.expires_at * 1000 > Date.now() ? s : null;
    } catch (e) { return null; }
  }

  async function loadCms() {
    if (!CMS_CFG.supabaseUrl) return;
    const tok = authToken();
    const headers = { apikey: CMS_CFG.supabaseAnonKey };
    if (EDIT && tok) headers.Authorization = `Bearer ${tok.access_token}`;
    try {
      // Mode édition : brouillons visibles ; sinon : textes publiés uniquement
      const url = EDIT ? "contenus?select=cle,fr,en,fr_brouillon,en_brouillon" : "contenus_publics?select=cle,fr,en";
      const res = await fetch(`${CMS_CFG.supabaseUrl}/rest/v1/${url}`, { headers });
      if (!res.ok) return;
      let rows = await res.json();
      if (EDIT) rows = rows.map(r => ({ cle: r.cle, fr: r.fr_brouillon ?? r.fr, en: r.en_brouillon ?? r.en }));
      else {
        const before = localStorage.getItem(CMS_CACHE);
        const now = JSON.stringify(rows);
        try { localStorage.setItem(CMS_CACHE, now); } catch (e) { /* */ }
        if (before === now) return;
      }
      applyOverrides(rows);
      applyLang(lang);
    } catch (e) { /* hors ligne : on garde les textes d'origine */ }
  }

  /* Mode édition (dans le logiciel de gestion) : cliquer sur un texte pour le modifier */
  const parentOrigin = location.origin === "null" ? "*" : location.origin;
  function sendInventory() {
    const seen = {};
    textEls.forEach(el => { const k = el.dataset.i18n; if (!seen[k]) seen[k] = { key: k, fr: el.dataset.fr, en: I18N.en[k] ?? "" }; });
    attrEls.forEach(el => parseAttrs(el).forEach(([attr, k]) => { if (!seen[k]) seen[k] = { key: k, fr: frAttrs.get(el)[attr], en: I18N.en[k] ?? "", attr: true }; }));
    window.parent.postMessage({ type: "cms-keys", page: location.pathname.split("/").pop() || "index.html", items: Object.values(seen) }, parentOrigin);
  }
  if (EDIT) {
    document.documentElement.classList.add("cms-edit");
    document.addEventListener("click", e => {
      const el = e.target.closest("[data-i18n]");
      if (e.target.closest(".lang-switch")) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!el) return;
      const k = el.dataset.i18n;
      $$(".cms-picked").forEach(x => x.classList.remove("cms-picked"));
      $$(`[data-i18n="${CSS.escape(k)}"]`).forEach(x => x.classList.add("cms-picked"));
      window.parent.postMessage({ type: "cms-pick", key: k, fr: el.dataset.fr, en: I18N.en[k] ?? "" }, parentOrigin);
    }, true);
    window.addEventListener("message", e => {
      if (e.source !== window.parent || (parentOrigin !== "*" && e.origin !== location.origin)) return;
      const d = e.data || {};
      if (d.type === "cms-update") {
        applyOverrides([{ cle: d.key, fr: d.fr, en: d.en }]);
        applyLang(lang);
      }
      if (d.type === "cms-lang") applyLang(d.lang);
    });
  }

  function applyLang(next) {
    lang = LANGS.includes(next) ? next : "fr";
    const dict = I18N.en;
    textEls.forEach(el => {
      el.innerHTML = lang === "fr" ? el.dataset.fr : (dict[el.dataset.i18n] ?? el.dataset.fr);
    });
    attrEls.forEach(el => parseAttrs(el).forEach(([attr, key]) => {
      const fr = frAttrs.get(el)[attr];
      el.setAttribute(attr, lang === "fr" ? fr : (dict[key] ?? fr));
    }));
    const titleEl = $("title");
    document.title = lang === "fr" ? titleEl.dataset.fr : (dict[titleEl.dataset.i18n] ?? titleEl.dataset.fr);
    document.documentElement.lang = lang;
    $$(".lang-switch button").forEach(b => {
      const on = b.dataset.lang === lang;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    try { localStorage.setItem("acceep-lang", lang); } catch (e) { /* stockage indisponible */ }
    try {
      const url = new URL(location.href);
      url.searchParams.set("lang", lang);
      history.replaceState(null, "", url);
    } catch (e) { /* ex. fichier ouvert en local : l'URL reste inchangée */ }
    // Les liens vers les autres pages gardent la langue choisie
    $$('a[href$=".html"], a[href*=".html#"]').forEach(a => {
      const [path, hash] = a.getAttribute("href").split("#");
      a.setAttribute("href", `${path.split("?")[0]}?lang=${lang}${hash ? "#" + hash : ""}`);
    });
    onLang.forEach(fn => fn());
    document.dispatchEvent(new CustomEvent("acceep:lang", { detail: lang }));
  }

  function initialLang() {
    const fromUrl = new URLSearchParams(location.search).get("lang");
    if (LANGS.includes(fromUrl)) return fromUrl;
    try { const saved = localStorage.getItem("acceep-lang"); if (LANGS.includes(saved)) return saved; } catch (e) { /* */ }
    return (navigator.language || "fr").toLowerCase().startsWith("en") ? "en" : "fr";
  }
  $$(".lang-switch button").forEach(b => b.addEventListener("click", () => applyLang(b.dataset.lang)));

  /* =========================================================
     2. En-tête, menu mobile, lien actif
     ========================================================= */
  const header = $("#header");
  const toTop = $("#toTop");
  const onScroll = () => {
    const y = window.scrollY;
    header.classList.toggle("is-scrolled", y > 10);
    if (toTop) toTop.classList.toggle("is-visible", y > 600);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  if (toTop) toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

  const burger = $("#burger");
  const nav = $("#nav");
  const closeNav = () => {
    nav.classList.remove("is-open");
    burger.classList.remove("is-open");
    burger.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
  };
  burger.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    burger.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", String(open));
    document.body.style.overflow = open ? "hidden" : "";
  });
  // Mobile : un toucher sur une rubrique ouvre/ferme ses sous-rubriques (accordéon)
  const mobileNav = window.matchMedia("(max-width: 900px)");
  $$(".has-dropdown > .nav__link", nav).forEach(link => link.addEventListener("click", e => {
    if (!mobileNav.matches) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const item = link.parentElement;
    const open = !item.classList.contains("is-open");
    $$(".has-dropdown", nav).forEach(li => { li.classList.remove("is-open"); $(".nav__link", li).setAttribute("aria-expanded", "false"); });
    item.classList.toggle("is-open", open);
    link.setAttribute("aria-expanded", String(open));
  }));
  $$("a", nav).forEach(a => a.addEventListener("click", () => {
    if (mobileNav.matches && a.matches(".has-dropdown > .nav__link")) return;
    closeNav();
  }));

  // Suivi de la section visible : seulement pour les ancres de la page courante
  const links = $$(".nav__link").filter(l => (l.getAttribute("href") || "").startsWith("#"));
  const sections = links.map(l => document.getElementById(l.getAttribute("href").slice(1))).filter(Boolean);
  if (sections.length) {
    const spy = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        links.forEach(l => l.classList.toggle("active", l.getAttribute("href") === "#" + e.target.id));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    sections.forEach(s => spy.observe(s));
  }

  /* =========================================================
     3. Recherche
     ========================================================= */
  const searchBar = $("#searchBar");
  const searchInput = $("#searchInput");
  const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const highlight = el => { el.classList.remove("is-highlight"); void el.offsetWidth; el.classList.add("is-highlight"); };
  if (searchBar) {
    $("#searchBtn").addEventListener("click", () => {
      searchBar.classList.toggle("is-open");
      if (searchBar.classList.contains("is-open")) setTimeout(() => searchInput.focus(), 250);
    });
    $("#searchForm").addEventListener("submit", e => {
      e.preventDefault();
      const q = searchInput.value.trim();
      if (!q) return;
      const target = $$(".domain, .sol, .process__step, .kids, .clean, .future, .way__item, .machine, .equip, .industry, .gallery figure, .faq__item, .loc__tab, .office3, .ccard")
        .find(el => norm(el.textContent).includes(norm(q)));
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        if (target.matches("details")) target.open = true;
        if (target.matches(".loc__tab, .office3")) target.click();
        highlight(target);
        searchBar.classList.remove("is-open");
      } else {
        searchInput.value = "";
        searchInput.placeholder = T().noResult(q);
      }
    });
  }

  /* =========================================================
     4. Héro (diaporama : texte, photo et fond animé synchronisés)
     ========================================================= */
  const slides = $$(".hero2__slide");
  const bgSlides = $$(".hero3__bg span");
  const dotsWrap = $("#heroDots");
  let current = 0, timer, dots = [];
  if (slides.length && dotsWrap) {
    const heroEyebrow = $("#heroEyebrow"), heroTitle = $("#heroTitle"), heroText = $("#heroText");
    slides.forEach((_, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.addEventListener("click", () => { goTo(i); restart(); });
      dotsWrap.appendChild(b);
    });
    dots = $$("button", dotsWrap);
    const renderSlide = (animate = true) => {
      const s = T().slides[current % T().slides.length];
      heroEyebrow.textContent = s.eyebrow;
      heroTitle.innerHTML = s.title;
      heroText.textContent = s.text;
      if (animate) [heroEyebrow, heroTitle, heroText].forEach(el => { el.classList.remove("hero2__fade"); void el.offsetWidth; el.classList.add("hero2__fade"); });
    };
    function goTo(i) {
      current = (i + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle("is-active", k === current));
      bgSlides.forEach((s, k) => s.classList.toggle("is-active", k === current % bgSlides.length));
      dots.forEach((d, k) => d.classList.toggle("is-active", k === current));
      renderSlide();
    }
    const restart = () => { clearInterval(timer); timer = setInterval(() => goTo(current + 1), 7000); };
    $("#prevSlide").addEventListener("click", () => { goTo(current - 1); restart(); });
    $("#nextSlide").addEventListener("click", () => { goTo(current + 1); restart(); });
    dots[0].classList.add("is-active");
    restart();
    onLang.push(() => {
      renderSlide(false);
      dots.forEach((d, i) => d.setAttribute("aria-label", `${T().slideAria} ${i + 1}`));
    });
  } else if (bgSlides.length > 1) {
    // Bandeau de page : fond en fondu enchaîné
    let k = 0;
    setInterval(() => { bgSlides[k].classList.remove("is-active"); k = (k + 1) % bgSlides.length; bgSlides[k].classList.add("is-active"); }, 6000);
  }

  /* =========================================================
     5. Fenêtre de détail des services
     ========================================================= */
  const SERVICE_STYLE = {
    solaire: { icon: "fa-solid fa-solar-panel", color: "var(--orange)", img: "assets/img/ferme-solaire.jpg" },
    eolien: { icon: "fa-solid fa-wind", color: "var(--blue)", img: "assets/img/parc-eolien.jpg" },
    industrie: { icon: "fa-solid fa-industry", color: "var(--navy)", img: "assets/img/decoupe-laser.jpg" },
    ingenierie: { icon: "fa-solid fa-compass-drafting", color: "var(--blue)", img: "assets/img/ingenieur-conception.jpg" },
    agricole: { icon: "fa-solid fa-seedling", color: "var(--green)", img: "assets/img/solaire-eolien.jpg" },
    enfance: { icon: "fa-solid fa-children", color: "var(--orange)", img: "assets/img/equipe-experts.jpg" }
  };
  const modal = $("#modal");
  let currentService = null;
  if (modal) {
    let lastFocus;
    const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const fillModal = id => {
      const f = T().services[id], st = SERVICE_STYLE[id];
      modal.style.setProperty("--mc", st.color);
      $("#modalIcon").className = st.icon;
      $("#modalImg").src = st.img;
      $("#modalMedia").hidden = !st.img;
      $("#modalTitle").textContent = f.titre;
      $("#modalDesc").textContent = f.desc;
      $("#modalSkills").innerHTML = f.skills.map(s => `<li>${esc(s)}</li>`).join("");
      $("#modalJobs").innerHTML = f.jobs.map(s => `<li>${esc(s)}</li>`).join("");
      $("#modalDuree").textContent = f.meta1;
      $("#modalDiplome").textContent = f.meta2;
      $("#modalCta").dataset.service = id;
      $("#modalMore").setAttribute("href", `solutions.html?lang=${lang}#${id}`);
    };
    const openModal = id => {
      if (!T().services[id]) return;
      lastFocus = document.activeElement;
      currentService = id;
      fillModal(id);
      modal.hidden = false;
      document.body.style.overflow = "hidden";
      $(".modal__close", modal).focus();
    };
    const closeModal = () => {
      modal.hidden = true;
      currentService = null;
      document.body.style.overflow = "";
      if (lastFocus) lastFocus.focus();
    };
    $$("[data-open]").forEach(b => {
      b.addEventListener("click", () => openModal(b.dataset.open));
      if (b.getAttribute("role") === "button") b.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openModal(b.dataset.open); }
      });
    });
    $$("[data-close]", modal).forEach(el => el.addEventListener("click", closeModal));
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.hidden) closeModal(); });
    const selectService = $("#filiere");
    if (selectService) $("#modalCta").addEventListener("click", e => { selectService.value = e.currentTarget.dataset.service; });
    onLang.push(() => { if (!modal.hidden && currentService) fillModal(currentService); });
  }

  /* Enregistrement d'une demande dans Supabase (si configuré).
     Renvoie true (enregistrée), false (échec) ou null (non configuré). */
  const CFG = window.ACCEEP_CONFIG || {};
  async function saveRequest(row) {
    if (!CFG.supabaseUrl || !CFG.supabaseAnonKey) return null;
    try {
      const headers = { apikey: CFG.supabaseAnonKey, "Content-Type": "application/json", Prefer: "return=minimal" };
      // Les anciennes clés « anon » (JWT) passent aussi en Bearer ; les clés sb_publishable_ non.
      if (!CFG.supabaseAnonKey.startsWith("sb_")) headers.Authorization = `Bearer ${CFG.supabaseAnonKey}`;
      // Visiteur connecté : la demande est rattachée à son espace
      const tok = authToken();
      if (tok && tok.user) { headers.Authorization = `Bearer ${tok.access_token}`; row = { ...row, user_id: tok.user.id }; }
      const res = await fetch(`${CFG.supabaseUrl.replace(/\/$/, "")}/rest/v1/${CFG.table || "demandes"}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ...row, langue: lang })
      });
      return res.ok;
    } catch (e) { return false; }
  }
  const optText = sel => sel.selectedIndex > 0 ? sel.options[sel.selectedIndex].text : null;

  /* =========================================================
     6. Formulaire rapide (page d'accueil)
     ========================================================= */
  const form = $("#signupForm");
  if (form) {
    const success = $("#formSuccess");
    const rules = {
      nom: v => v.trim().length >= 2,
      prenom: v => v.trim().length >= 2,
      tel: v => /^\+?[\d\s.()-]{8,}$/.test(v.trim()),
      email: v => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
      filiere: v => !!v,
      niveau: v => !!v
    };
    const validateField = name => {
      const input = form.elements[name];
      const ok = rules[name](input.value);
      const field = input.closest(".field");
      field.classList.toggle("is-invalid", !ok);
      $("small", field).textContent = ok ? "" : T().err[name];
      return ok;
    };
    Object.keys(rules).forEach(n => {
      form.elements[n].addEventListener("blur", () => validateField(n));
      form.elements[n].addEventListener("input", () => {
        if (form.elements[n].closest(".field").classList.contains("is-invalid")) validateField(n);
      });
    });
    $$("[data-join]").forEach(a => a.addEventListener("click", () => { form.elements.filiere.value = "membre"; }));
    form.addEventListener("submit", e => {
      e.preventDefault();
      const ok = Object.keys(rules).map(validateField).every(Boolean);
      const consent = $("#consent").checked;
      $("#consentErr").textContent = consent ? "" : T().err.consent;
      if (!ok || !consent) {
        const first = $(".is-invalid input, .is-invalid select", form);
        if (first) first.focus();
        return;
      }
      const fe = form.elements;
      const v = fe.filiere.value;
      const label = T().services[v] ? T().services[v].titre : T().requestTypes[v];
      saveRequest({
        type: v === "membre" ? "adhesion" : "devis-rapide",
        nom: fe.nom.value.trim(), prenom: fe.prenom.value.trim(), telephone: fe.tel.value.trim(),
        email: fe.email.value.trim() || null, domaine: v, pays: optText(fe.niveau), message: fe.message.value.trim() || null
      });
      $("span", success).textContent = T().success(fe.prenom.value.trim(), label);
      success.hidden = false;
      form.reset();
    });
    onLang.push(() => {
      Object.keys(rules).forEach(n => { if (form.elements[n].closest(".field").classList.contains("is-invalid")) validateField(n); });
      const ce = $("#consentErr");
      if (ce.textContent) ce.textContent = T().err.consent;
      success.hidden = true;
    });
  }

  /* =========================================================
     7. Page Contact : formulaire dynamique
     ========================================================= */
  const cform = $("#contactForm");
  if (cform) {
    const out = $("#cformDone");
    const progress = $(".form__progress span", cform);
    const typeOf = () => (cform.querySelector('input[name="type"]:checked') || {}).value || "projet";
    const visible = el => !el.closest("[hidden]");
    const showFor = () => {
      const t = typeOf();
      cform.dataset.type = t;
      $$("[data-show]", cform).forEach(el => { el.hidden = !el.dataset.show.split(" ").includes(t); });
      updateProgress();
    };
    const rules = {
      cnom: v => v.trim().length >= 2,
      cprenom: v => v.trim().length >= 2,
      cemail: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
      ctel: v => /^\+?[\d\s.()-]{8,}$/.test(v.trim()),
      cpays: v => !!v,
      cdomaine: v => !!v,
      corg: v => v.trim().length >= 2,
      corgtype: v => !!v,
      csujet: v => v.trim().length >= 3,
      cmessage: v => typeOf() !== "message" || v.trim().length >= 10
    };
    const active = () => Object.keys(rules).filter(n => cform.elements[n] && visible(cform.elements[n]));
    const check = (name, show = true) => {
      const input = cform.elements[name];
      const ok = rules[name](input.value);
      if (show) {
        const field = input.closest(".field");
        field.classList.toggle("is-invalid", !ok);
        $("small", field).textContent = ok ? "" : (T().err[name] || T().err.generic);
      }
      return ok;
    };
    function updateProgress() {
      const names = active();
      const done = names.filter(n => check(n, false)).length + ($("#cconsent").checked ? 1 : 0);
      progress.style.width = Math.round(done / (names.length + 1) * 100) + "%";
    }
    $$('input[name="type"]', cform).forEach(r => r.addEventListener("change", showFor));
    Object.keys(rules).forEach(n => {
      const el = cform.elements[n];
      if (!el) return;
      el.addEventListener("blur", () => check(n));
      el.addEventListener("input", () => { if (el.closest(".field").classList.contains("is-invalid")) check(n); updateProgress(); });
      el.addEventListener("change", updateProgress);
    });
    $("#cconsent").addEventListener("change", updateProgress);

    // Puissance estimée : curseur avec affichage
    const power = $("#cpuissance"), powerOut = $("#cpuissanceOut");
    const STEPS = [1, 3, 5, 10, 25, 50, 100, 250, 500, 1000, 5000, 10000, 50000, 100000, 500000];
    const fmtPower = kw => kw >= 1000 ? `${(kw / 1000).toLocaleString(lang)} MW` : `${kw} kW`;
    const showPower = () => { powerOut.textContent = fmtPower(STEPS[+power.value]); };
    if (power) { power.max = STEPS.length - 1; power.addEventListener("input", showPower); onLang.push(showPower); }

    // Type présélectionné depuis l'adresse : contact.html#adhesion ou ?type=message
    const fromHash = { adhesion: "adhesion", partenariat: "partenariat", message: "message" }[location.hash.slice(1)];
    const fromQuery = new URLSearchParams(location.search).get("type");
    const pre = fromQuery || fromHash;
    if (pre && cform.querySelector(`input[name="type"][value="${pre}"]`)) cform.querySelector(`input[name="type"][value="${pre}"]`).checked = true;
    const preDomain = new URLSearchParams(location.search).get("domaine");
    if (preDomain && cform.elements.cdomaine) cform.elements.cdomaine.value = preDomain;
    $$("[data-pick-type]").forEach(a => a.addEventListener("click", () => {
      const r = cform.querySelector(`input[name="type"][value="${a.dataset.pickType}"]`);
      if (r) { r.checked = true; showFor(); }
    }));
    showFor();

    cform.addEventListener("submit", async e => {
      e.preventDefault();
      const ok = active().map(n => check(n)).every(Boolean);
      const consent = $("#cconsent").checked;
      $("#cconsentErr").textContent = consent ? "" : T().err.consent;
      if (!ok || !consent) {
        const first = $(".is-invalid input, .is-invalid select, .is-invalid textarea", cform);
        if (first) first.focus();
        return;
      }
      // Récapitulatif + envoi par messagerie
      const f = cform.elements;
      const typeLabel = $(`input[name="type"]:checked + span b`, cform).textContent.trim();
      const lines = [
        `${T().mail.type} : ${typeLabel}`,
        `${T().mail.name} : ${f.cprenom.value.trim()} ${f.cnom.value.trim()}`,
        `${T().mail.email} : ${f.cemail.value.trim()}`,
        `${T().mail.phone} : ${f.ctel.value.trim()}`,
        `${T().mail.country} : ${f.cpays.options[f.cpays.selectedIndex].text}`
      ];
      const t = typeOf();
      if (t === "projet") {
        lines.push(`${T().mail.domain} : ${f.cdomaine.options[f.cdomaine.selectedIndex].text}`);
        lines.push(`${T().mail.power} : ${powerOut.textContent}`);
        const sites = $$('input[name="csite"]:checked', cform).map(c => c.nextElementSibling.textContent.trim());
        if (sites.length) lines.push(`${T().mail.site} : ${sites.join(", ")}`);
        lines.push(`${T().mail.delay} : ${f.cdelai.options[f.cdelai.selectedIndex].text}`);
      }
      if (t === "adhesion" || t === "partenariat") {
        lines.push(`${T().mail.org} : ${f.corg.value.trim()} (${f.corgtype.options[f.corgtype.selectedIndex].text})`);
        if (f.cweb.value.trim()) lines.push(`${T().mail.web} : ${f.cweb.value.trim()}`);
      }
      if (t === "message") lines.push(`${T().mail.subject} : ${f.csujet.value.trim()}`);
      if (f.cmessage.value.trim()) lines.push("", f.cmessage.value.trim());
      const subject = `[ACCEEP] ${typeLabel} – ${f.cprenom.value.trim()} ${f.cnom.value.trim()}`;
      $("#cformMail").href = `mailto:contact@acceep-group.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.join("\n"))}`;
      $("#cformRecap").textContent = lines.join("\n");
      const btn = $('button[type="submit"]', cform);
      btn.disabled = true;
      const saved = await saveRequest({
        type: t, nom: f.cnom.value.trim(), prenom: f.cprenom.value.trim(), email: f.cemail.value.trim(),
        telephone: f.ctel.value.trim(), pays: optText(f.cpays),
        domaine: t === "projet" ? f.cdomaine.value : null,
        puissance: t === "projet" ? powerOut.textContent : null,
        sites: t === "projet" ? $$('input[name="csite"]:checked', cform).map(c => c.value).join(", ") || null : null,
        delai: t === "projet" ? optText(f.cdelai) || f.cdelai.options[0].text : null,
        organisation: t === "adhesion" || t === "partenariat" ? f.corg.value.trim() : null,
        type_organisation: t === "adhesion" || t === "partenariat" ? optText(f.corgtype) : null,
        site_web: t === "adhesion" || t === "partenariat" ? f.cweb.value.trim() || null : null,
        sujet: t === "message" ? f.csujet.value.trim() : null,
        message: f.cmessage.value.trim() || null
      });
      btn.disabled = false;
      $("#cformThanks").textContent = saved ? T().savedContact(f.cprenom.value.trim()) : T().successContact(f.cprenom.value.trim());
      $("#cformStep").hidden = !!saved;
      cform.hidden = true;
      out.hidden = false;
      out.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#cformAgain").addEventListener("click", () => {
      cform.reset();
      out.hidden = true;
      cform.hidden = false;
      showFor();
      if (power) showPower();
    });
    onLang.push(() => {
      active().forEach(n => { if (cform.elements[n].closest(".field").classList.contains("is-invalid")) check(n); });
      const ce = $("#cconsentErr");
      if (ce.textContent) ce.textContent = T().err.consent;
    });
  }

  /* =========================================================
     8. Cartes des bureaux (accueil : onglets ; contact : cartes)
     ========================================================= */
  const mapFrame = $("#mapFrame");
  if (mapFrame) {
    const tabs = $$(".loc__tab, .office3");
    const setMap = tab => {
      if (!tab) return;
      const src = `https://maps.google.com/maps?q=${encodeURIComponent(tab.dataset.map)}&z=15&hl=${lang}&output=embed`;
      if (mapFrame.getAttribute("src") !== src) mapFrame.setAttribute("src", src);
    };
    tabs.forEach(tab => {
      const select = () => {
        tabs.forEach(t => { t.classList.toggle("is-active", t === tab); t.setAttribute("aria-selected", String(t === tab)); });
        setMap(tab);
      };
      tab.addEventListener("click", e => { if (!e.target.closest("a")) select(); });
      tab.addEventListener("keydown", e => { if (e.target === tab && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); select(); } });
    });
    onLang.push(() => setMap(tabs.find(t => t.classList.contains("is-active"))));
  }

  /* =========================================================
     9. Page Solutions : galeries et sous-navigation
     ========================================================= */
  $$(".sol__media").forEach(media => {
    const imgs = $$(".sol__main img", media), thumbs = $$(".sol__thumbs button", media);
    if (imgs.length < 2) return;
    let i = 0, auto;
    const show = k => {
      i = (k + imgs.length) % imgs.length;
      imgs.forEach((im, n) => im.classList.toggle("is-active", n === i));
      thumbs.forEach((t, n) => { t.classList.toggle("is-active", n === i); t.setAttribute("aria-pressed", String(n === i)); });
    };
    const play = () => { clearInterval(auto); auto = setInterval(() => show(i + 1), 5000); };
    thumbs.forEach((t, n) => t.addEventListener("click", () => { show(n); play(); }));
    show(0);
    play();
  });
  const subLinks = $$(".subnav a");
  if (subLinks.length) {
    const solSpy = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (!e.isIntersecting) return;
        subLinks.forEach(l => l.classList.toggle("is-current", l.getAttribute("href") === "#" + e.target.id));
      });
    }, { rootMargin: "-40% 0px -55% 0px" });
    $$(".sol").forEach(s => solSpy.observe(s));
  }

  /* =========================================================
     10. Compteurs et apparitions au défilement
     ========================================================= */
  const counters = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target, end = +el.dataset.count, suffix = el.dataset.suffix || "";
      const start = performance.now(), dur = 1600;
      const tick = now => {
        const p = Math.min((now - start) / dur, 1);
        el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      counters.unobserve(el);
    });
  }, { threshold: .5 });
  $$("[data-count]").forEach(el => counters.observe(el));

  const revealEls = $$(".section__head, .domain, .process__step, .kids__photo, .clean__img, .future__box, .about2, .way__item, .stat, .equip__img, .industry__media, .machine, .gallery figure, .signup__info, #signupForm, .faq__item, .loc__tab, .loc__map, .sol__media, .ccard, .office3");
  revealEls.forEach(el => el.classList.add("reveal"));
  const revealer = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      const el = e.target;
      el.classList.add("is-visible");
      revealer.unobserve(el);
      setTimeout(() => { el.classList.remove("reveal", "is-visible"); el.style.transitionDelay = ""; }, 1100);
    });
  }, { threshold: .12 });
  revealEls.forEach((el, i) => { el.style.transitionDelay = (i % 4) * 80 + "ms"; revealer.observe(el); });

  const year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  // Mouvement réduit : on fige aussi les animations SVG du paysage
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) $$("svg").forEach(s => s.pauseAnimations && s.pauseAnimations());

  /* Lettre d'information : inscription (confirmation par e-mail) */
  const NEWS_MSG = {
    fr: { bad: "Adresse e-mail invalide.", ok: "Presque fini ! Confirmez votre inscription grâce au lien envoyé par e-mail.", err: "Inscription impossible pour le moment. Réessayez plus tard." },
    en: { bad: "Invalid email address.", ok: "Almost done! Confirm your subscription with the link we emailed you.", err: "Subscription is unavailable right now. Please try again later." }
  };
  $$("[data-newsletter]").forEach(form => form.addEventListener("submit", async e => {
    e.preventDefault();
    const input = form.elements.email;
    const out = $("[data-msg]", form);
    const m = NEWS_MSG[lang] || NEWS_MSG.fr;
    const say = (text, type) => { out.textContent = text; out.className = `news__note news__note--${type}`; };
    const email = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say(m.bad, "err"); input.focus(); return; }
    if (!CFG.supabaseUrl) { say(m.err, "err"); return; }
    const btn = $('button[type="submit"]', form);
    btn.disabled = true;
    try {
      const res = await fetch(`${CFG.supabaseUrl}/rest/v1/rpc/inscrire_newsletter`, {
        method: "POST",
        headers: { apikey: CFG.supabaseAnonKey, "Content-Type": "application/json" },
        body: JSON.stringify({ p_email: email, p_langue: lang, p_source: location.pathname.split("/").pop() || "index" })
      });
      if (!res.ok) throw new Error(res.status);
      say(m.ok, "ok");
      input.value = "";
    } catch (err) { say(m.err, "err"); }
    btn.disabled = false;
  }));

  /* En-tête : « Mon espace » si connecté */
  const SB_KEY = (() => { try { return `sb-${new URL(CMS_CFG.supabaseUrl).hostname.split(".")[0]}-auth-token`; } catch (e) { return ""; } })();
  const stored = (() => { try { return JSON.parse(localStorage.getItem(SB_KEY) || "null"); } catch (e) { return null; } })();
  const loggedIn = !!(stored && stored.refresh_token);   // session encore renouvelable
  if (loggedIn) {
    $$("[data-account]").forEach(a => {
      a.setAttribute("href", "espace.html");
      a.classList.add("is-in");
      const lbl = $("[data-i18n]", a);
      if (lbl) { lbl.dataset.i18n = "nav.mySpace"; lbl.dataset.fr = "Mon espace"; }
    });
    $$("[data-logout]").forEach(b => { b.hidden = false; });
  }
  /* Déconnexion depuis n'importe quelle page */
  $$("[data-logout]").forEach(b => b.addEventListener("click", async e => {
    e.preventDefault();
    try {
      if (stored && stored.access_token) {
        await fetch(`${CMS_CFG.supabaseUrl}/auth/v1/logout`, { method: "POST", headers: { apikey: CMS_CFG.supabaseAnonKey, Authorization: `Bearer ${stored.access_token}` } });
      }
    } catch (err) { /* hors ligne : on efface quand même la session locale */ }
    Object.keys(localStorage).filter(k => k.startsWith(SB_KEY)).forEach(k => localStorage.removeItem(k));
    location.href = `index.html?lang=${lang}`;
  }));

  /* ---------- Application installable (PWA) ---------- */
  (() => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
    }
    if (EDIT || window.self !== window.top) return;   // pas de bannière dans l'éditeur CMS / les aperçus
    const P = {
      fr: { title: "Installez l'application ACCEEP", text: "Accédez au site en un geste depuis votre écran d'accueil, même avec une connexion faible.",
            install: "Installer", later: "Plus tard",
            ios: "Sur iPhone / iPad : touchez <b>Partager</b> <i class=\"fa-solid fa-arrow-up-from-bracket\"></i> puis <b>« Sur l'écran d'accueil »</b> <i class=\"fa-regular fa-square-plus\"></i>.",
            thanks: "Merci ! ACCEEP Group est installée sur votre appareil. Retrouvez-la sur votre écran d'accueil.", ok: "Fermer" },
      en: { title: "Install the ACCEEP app", text: "Open the site in one tap from your home screen, even on a weak connection.",
            install: "Install", later: "Later",
            ios: "On iPhone / iPad: tap <b>Share</b> <i class=\"fa-solid fa-arrow-up-from-bracket\"></i> then <b>“Add to Home Screen”</b> <i class=\"fa-regular fa-square-plus\"></i>.",
            thanks: "Thank you! ACCEEP Group is now installed on your device. Find it on your home screen.", ok: "Close" }
    };
    const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    const ua = navigator.userAgent;
    const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios|opios/i.test(ua);
    const DISMISS = "acceep-pwa-dismissed";
    const dismissedRecently = () => { const d = +localStorage.getItem(DISMISS) || 0; return Date.now() - d < 14 * 864e5; };
    let deferred = null, bar = null, mode = "";

    const render = () => {
      if (!bar) return;
      const m = P[lang] || P.fr;
      if (mode === "thanks") {
        bar.innerHTML = `<i class="fa-solid fa-circle-check pwa__ico pwa__ico--ok"></i><div class="pwa__txt"><strong>${m.thanks}</strong></div>
          <div class="pwa__act"><button type="button" class="pwa__btn" data-pwa="close">${m.ok}</button></div>`;
      } else {
        bar.innerHTML = `<img src="/assets/img/icon-192.png" alt="" class="pwa__ico" width="44" height="44">
          <div class="pwa__txt"><strong>${m.title}</strong><span>${mode === "ios" ? m.ios : m.text}</span></div>
          <div class="pwa__act">${mode === "ios" ? "" : `<button type="button" class="pwa__btn" data-pwa="install">${m.install}</button>`}
          <button type="button" class="pwa__later" data-pwa="later">${mode === "ios" ? m.ok : m.later}</button></div>`;
      }
    };
    const show = m => {
      mode = m;
      if (!bar) {
        bar = document.createElement("div");
        bar.className = "pwa";
        bar.setAttribute("role", "dialog");
        bar.setAttribute("aria-live", "polite");
        document.body.appendChild(bar);
        bar.addEventListener("click", async e => {
          const b = e.target.closest("[data-pwa]");
          if (!b) return;
          const act = b.dataset.pwa;
          if (act === "install" && deferred) {
            deferred.prompt();
            const choice = await deferred.userChoice.catch(() => ({}));
            deferred = null;
            if (choice.outcome === "accepted") { show("thanks"); return; }
            localStorage.setItem(DISMISS, Date.now());
          } else if (act === "later") localStorage.setItem(DISMISS, Date.now());
          hide();
        });
      }
      render();
      requestAnimationFrame(() => bar.classList.add("is-on"));
    };
    const hide = () => { if (bar) { bar.classList.remove("is-on"); setTimeout(() => { if (bar) { bar.remove(); bar = null; } }, 350); } };
    document.addEventListener("acceep:lang", render);

    window.addEventListener("beforeinstallprompt", e => {
      e.preventDefault();
      deferred = e;
      if (!standalone && !dismissedRecently()) setTimeout(() => show("install"), 2500);
    });
    window.addEventListener("appinstalled", () => { deferred = null; show("thanks"); setTimeout(hide, 9000); });

    // Ouverture depuis l'icône pour la première fois : on remercie une seule fois (utile sur iPhone)
    if (standalone && !localStorage.getItem("acceep-pwa-thanked")) {
      localStorage.setItem("acceep-pwa-thanked", "1");
      setTimeout(() => { show("thanks"); setTimeout(hide, 9000); }, 1200);
    } else if (isIOS && isSafari && !standalone && !dismissedRecently()) {
      setTimeout(() => { if (!deferred) show("ios"); }, 3000);
    }
  })();

  /* Langue initiale (URL ?lang=, choix mémorisé, puis langue du navigateur) */
  applyLang(initialLang());
  loadCms().finally(() => { if (EDIT) sendInventory(); });
})();

/* =========================================================
   En-tête auto-adaptatif : sur ordinateur et tablette, si le menu
   ne tient pas sur la largeur de l'écran, on retire par étapes
   les éléments secondaires (slogan, texte du bouton Devis,
   espacements, nom de marque, taille du logo) jusqu'à ce que
   tout tienne. Recalculé au redimensionnement, au changement de
   langue et à la connexion.
   ========================================================= */
(function () {
  const header = document.querySelector(".header");
  const inner = header && header.querySelector(".header__inner");
  if (!inner) return;
  const LEVELS = 5;

  // Largeur nécessaire = logo + liens du menu + boutons + espacements
  // (les menus déroulants, positionnés en absolu, ne comptent pas)
  const w = el => (el ? el.getBoundingClientRect().width : 0);
  function overflows() {
    const brand = inner.querySelector(".brand");
    const nav = inner.querySelector(".nav");
    // Sur téléphone, le menu est un panneau à part : il ne compte pas dans la ligne d'en-tête
    const navInline = nav && getComputedStyle(nav).position !== "fixed";
    const list = navInline ? inner.querySelector(".nav__list") : null;
    const links = list ? [...list.children].reduce((s, li) => s + w(li), 0) : 0;
    const shown = list ? [...list.children].filter(li => li.offsetParent !== null).length : 0;
    const listGap = list ? (parseFloat(getComputedStyle(list).columnGap) || 0) * Math.max(0, shown - 1) : 0;
    const actions = [...inner.querySelectorAll(".header__actions > *")].filter(el => el.offsetParent !== null);
    const aBox = inner.querySelector(".header__actions");
    const aGap = aBox ? (parseFloat(getComputedStyle(aBox).columnGap) || 0) * Math.max(0, actions.length - 1) : 0;
    const gap = (parseFloat(getComputedStyle(inner).columnGap) || 0) * 2;
    const need = w(brand) + links + listGap + actions.reduce((s, el) => s + w(el), 0) + aGap + gap;
    const cs = getComputedStyle(inner);
    const avail = inner.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    return need > avail - 4;
  }
  let busy = false;
  function fit() {
    if (busy) return;
    busy = true;
    for (let i = 1; i <= LEVELS; i++) header.classList.remove(`hf-${i}`);
    for (let i = 1; i <= LEVELS && overflows(); i++) header.classList.add(`hf-${i}`);
    busy = false;
  }
  let raf = 0;
  const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(fit); };
  if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(document.documentElement);
  window.addEventListener("resize", schedule);
  window.addEventListener("orientationchange", schedule);
  document.addEventListener("acceep:lang", schedule);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);
  // Bouton compte / déconnexion qui apparaît après connexion
  const actions = header.querySelector(".header__actions");
  if (actions && "MutationObserver" in window) new MutationObserver(schedule).observe(actions, { subtree: true, attributes: true, attributeFilter: ["hidden", "class"], childList: true });
  window.addEventListener("load", schedule);
  schedule();
})();
