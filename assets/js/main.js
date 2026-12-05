/* =========================================================
   ACCEEP Group – Interactions du site (bilingue FR / EN)
   ========================================================= */
(function () {
  "use strict";

  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => [...ctx.querySelectorAll(s)];
  const I18N = window.ACCEEP_I18N;
  const LANGS = ["fr", "en"];
  let lang = "fr";
  const T = () => I18N.js[lang];

  /* =========================================================
     1. Traduction
     ========================================================= */
  // Le français est dans le HTML : on le mémorise avant la première traduction.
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

  function applyLang(next) {
    lang = LANGS.includes(next) ? next : "fr";
    const dict = I18N.en;
    textEls.forEach(el => {
      const key = el.dataset.i18n;
      el.innerHTML = lang === "fr" ? el.dataset.fr : (dict[key] ?? el.dataset.fr);
    });
    attrEls.forEach(el => parseAttrs(el).forEach(([attr, key]) => {
      const fr = frAttrs.get(el)[attr];
      el.setAttribute(attr, lang === "fr" ? fr : (dict[key] ?? fr));
    }));
    document.title = lang === "fr" ? $("title").dataset.fr : dict["meta.title"];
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

    renderSlide(false);
    dots.forEach((d, i) => d.setAttribute("aria-label", `${T().slideAria} ${i + 1}`));
    if (!modal.hidden && currentService) fillModal(currentService);
    refreshErrors();
    success.hidden = true;
    setMap($(".loc__tab.is-active"));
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
    toTop.classList.toggle("is-visible", y > 600);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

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
  $$("a", nav).forEach(a => a.addEventListener("click", closeNav));

  const links = $$(".nav__link");
  const sections = links.map(l => $(l.getAttribute("href"))).filter(Boolean);
  const spy = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(l => l.classList.toggle("active", l.getAttribute("href") === "#" + e.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach(s => spy.observe(s));

  /* =========================================================
     3. Recherche
     ========================================================= */
  const searchBar = $("#searchBar");
  const searchInput = $("#searchInput");
  $("#searchBtn").addEventListener("click", () => {
    searchBar.classList.toggle("is-open");
    if (searchBar.classList.contains("is-open")) setTimeout(() => searchInput.focus(), 250);
  });
  const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const highlight = el => { el.classList.remove("is-highlight"); void el.offsetWidth; el.classList.add("is-highlight"); };
  $("#searchForm").addEventListener("submit", e => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    const target = $$(".domain, .process__step, .kids, .clean, .future, .way__item, .machine, .equip, .industry, .gallery figure, .faq__item, .loc__tab")
      .find(el => norm(el.textContent).includes(norm(q)));
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      if (target.matches("details")) target.open = true;
      if (target.matches(".loc__tab")) target.click();
      highlight(target);
      searchBar.classList.remove("is-open");
    } else {
      searchInput.value = "";
      searchInput.placeholder = T().noResult(q);
    }
  });

  /* =========================================================
     4. Héro (diaporama)
     ========================================================= */
  const slides = $$(".hero2__slide");
  const dotsWrap = $("#heroDots");
  const heroEyebrow = $("#heroEyebrow"), heroTitle = $("#heroTitle"), heroText = $("#heroText");
  let current = 0, timer;
  slides.forEach((_, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.addEventListener("click", () => { goTo(i); restart(); });
    dotsWrap.appendChild(b);
  });
  const dots = $$("button", dotsWrap);

  function renderSlide(animate = true) {
    const s = T().slides[current];
    heroEyebrow.textContent = s.eyebrow;
    heroTitle.innerHTML = s.title;
    heroText.textContent = s.text;
    if (animate) [heroEyebrow, heroTitle, heroText].forEach(el => { el.classList.remove("hero2__fade"); void el.offsetWidth; el.classList.add("hero2__fade"); });
  }
  function goTo(i) {
    current = (i + slides.length) % slides.length;
    slides.forEach((s, k) => s.classList.toggle("is-active", k === current));
    dots.forEach((d, k) => d.classList.toggle("is-active", k === current));
    renderSlide();
  }
  const restart = () => { clearInterval(timer); timer = setInterval(() => goTo(current + 1), 7000); };
  $("#prevSlide").addEventListener("click", () => { goTo(current - 1); restart(); });
  $("#nextSlide").addEventListener("click", () => { goTo(current + 1); restart(); });
  dots[0].classList.add("is-active");
  restart();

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
  let lastFocus, currentService = null;
  const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function fillModal(id) {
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
  }
  function openModal(id) {
    if (!T().services[id]) return;
    lastFocus = document.activeElement;
    currentService = id;
    fillModal(id);
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    $(".modal__close", modal).focus();
  }
  function closeModal() {
    modal.hidden = true;
    currentService = null;
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }
  $$("[data-open]").forEach(b => {
    b.addEventListener("click", () => openModal(b.dataset.open));
    if (b.getAttribute("role") === "button") b.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openModal(b.dataset.open); }
    });
  });
  $$("[data-close]", modal).forEach(el => el.addEventListener("click", closeModal));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.hidden) closeModal(); });

  const selectService = $("#filiere");
  $("#modalCta").addEventListener("click", e => { selectService.value = e.currentTarget.dataset.service; });
  $$("[data-join]").forEach(a => a.addEventListener("click", () => { selectService.value = "membre"; }));
  $$(".mega [data-activite]").forEach(a => a.addEventListener("click", () => {
    const tile = $(`.domain[data-open="${a.dataset.activite}"]`);
    if (tile) setTimeout(() => highlight(tile), 400);
  }));

  /* =========================================================
     6. Formulaire de demande
     ========================================================= */
  const form = $("#signupForm");
  const success = $("#formSuccess");
  const rules = {
    nom: v => v.trim().length >= 2,
    prenom: v => v.trim().length >= 2,
    tel: v => /^\+?[\d\s.()-]{8,}$/.test(v.trim()),
    email: v => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()),
    filiere: v => !!v,
    niveau: v => !!v
  };
  function validateField(name) {
    const input = form.elements[name];
    const ok = rules[name](input.value);
    const field = input.closest(".field");
    field.classList.toggle("is-invalid", !ok);
    $("small", field).textContent = ok ? "" : T().err[name];
    return ok;
  }
  function refreshErrors() {
    Object.keys(rules).forEach(n => { if (form.elements[n].closest(".field").classList.contains("is-invalid")) validateField(n); });
    const ce = $("#consentErr");
    if (ce.textContent) ce.textContent = T().err.consent;
  }
  Object.keys(rules).forEach(n => {
    form.elements[n].addEventListener("blur", () => validateField(n));
    form.elements[n].addEventListener("input", () => {
      if (form.elements[n].closest(".field").classList.contains("is-invalid")) validateField(n);
    });
  });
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
    const prenom = form.elements.prenom.value.trim();
    const v = form.elements.filiere.value;
    const label = T().services[v] ? T().services[v].titre : T().requestTypes[v];
    $("span", success).textContent = T().success(prenom, label);
    success.hidden = false;
    form.reset();
  });

  /* =========================================================
     7. Localisation (onglets + carte)
     ========================================================= */
  const mapFrame = $("#mapFrame");
  function setMap(tab) {
    if (!tab) return;
    const src = `https://maps.google.com/maps?q=${encodeURIComponent(tab.dataset.map)}&z=15&hl=${lang}&output=embed`;
    if (mapFrame.getAttribute("src") !== src) mapFrame.setAttribute("src", src);
  }
  $$(".loc__tab").forEach(tab => {
    const select = () => {
      $$(".loc__tab").forEach(t => { t.classList.toggle("is-active", t === tab); t.setAttribute("aria-selected", String(t === tab)); });
      setMap(tab);
    };
    tab.addEventListener("click", e => { if (!e.target.closest("a")) select(); });
    tab.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(); } });
  });

  /* =========================================================
     8. Compteurs et apparitions au défilement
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

  const revealEls = $$(".section__head, .domain, .process__step, .kids__photo, .clean__img, .future__box, .about2, .way__item, .stat, .equip__img, .industry__media, .machine, .gallery figure, .signup__info, .form, .faq__item, .loc__tab, .loc__map");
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

  $("#year").textContent = new Date().getFullYear();

  /* Langue initiale (URL ?lang=, choix mémorisé, puis langue du navigateur) */
  applyLang(initialLang());
})();
