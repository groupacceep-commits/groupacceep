/* =========================================================
   ACCEEP Group – Interactions du site
   ========================================================= */
(function () {
  "use strict";

  const $ = (s, ctx = document) => ctx.querySelector(s);
  const $$ = (s, ctx = document) => [...ctx.querySelectorAll(s)];

  /* ---------- Données des activités ---------- */
  const ACTIVITES = {
    solaire: {
      titre: "Énergie solaire", icon: "fa-solid fa-solar-panel", color: "var(--orange)",
      desc: "ACCEEP Group conçoit et installe des systèmes photovoltaïques à toutes les échelles, du système domestique aux fermes solaires de grande puissance.",
      skills: ["Étude de site et dimensionnement", "Systèmes solaires résidentiels et kits autonomes", "Installations pour entreprises et collectivités", "Fermes solaires de grande puissance", "Panneaux ACCEEP 450 W et onduleurs hybrides", "Installation, mise en service et maintenance"],
      jobs: ["Particuliers", "Entreprises", "Collectivités", "États et opérateurs"],
      duree: "Du foyer à la centrale solaire", diplome: "Projets menés avec les acteurs locaux"
    },
    irrigation: {
      titre: "Irrigation durable", icon: "fa-solid fa-droplet", color: "var(--blue)",
      desc: "L'eau au bon moment, grâce au soleil : ACCEEP Group installe des systèmes de pompage et d'irrigation solaires qui fonctionnent sans carburant et sans réseau électrique.",
      skills: ["Étude des besoins en eau et du site", "Pompage solaire (forage, puits, rivière)", "Réseaux d'irrigation goutte-à-goutte et aspersion", "Stockage de l'eau", "Maintenance des installations"],
      jobs: ["Agriculteurs", "Coopératives", "Maraîchers", "Collectivités"],
      duree: "Sans carburant, sans réseau", diplome: "Formation des utilisateurs incluse"
    },
    agricole: {
      titre: "Solutions agricoles", icon: "fa-solid fa-seedling", color: "var(--green)",
      desc: "Cultiver avec la force du soleil : nous apportons l'énergie, l'eau et les équipements qui rendent les exploitations plus productives et plus durables.",
      skills: ["Électrification solaire des exploitations", "Conservation et transformation des récoltes", "Équipements agricoles alimentés au solaire", "Accompagnement technique des producteurs"],
      jobs: ["Exploitations agricoles", "Coopératives", "Agro-industries", "Projets de développement"],
      duree: "Solutions sur mesure", diplome: "Avec les acteurs locaux"
    },
    conseil: {
      titre: "Conseil & formation", icon: "fa-solid fa-graduation-cap", color: "var(--navy)",
      desc: "Un partenaire à chaque étape : de l'étude de faisabilité à la formation de vos équipes, ACCEEP Group vous aide à réussir votre transition énergétique.",
      skills: ["Études de faisabilité et dimensionnement", "Accompagnement de projets énergétiques", "Formation à l'installation et à la maintenance", "Conseil en efficacité énergétique"],
      jobs: ["Entreprises", "Collectivités", "ONG", "Techniciens"],
      duree: "Accompagnement de A à Z", diplome: "Formation pratique sur site"
    }
  };

  /* ---------- En-tête ---------- */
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

  /* Menu mobile */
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

  /* Lien actif selon la section visible */
  const links = $$(".nav__link");
  const sections = links.map(l => $(l.getAttribute("href"))).filter(Boolean);
  const spy = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(l => l.classList.toggle("active", l.getAttribute("href") === "#" + e.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach(s => spy.observe(s));

  /* ---------- Recherche ---------- */
  const searchBar = $("#searchBar");
  const searchInput = $("#searchInput");
  $("#searchBtn").addEventListener("click", () => {
    searchBar.classList.toggle("is-open");
    if (searchBar.classList.contains("is-open")) setTimeout(() => searchInput.focus(), 250);
  });
  $("#searchForm").addEventListener("submit", e => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const target = $$(".card, .office, .equip, .gallery figure, .faq__item, .contact-card")
      .find(el => norm(el.textContent).includes(norm(q)));
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      if (target.matches("details")) target.open = true;
      target.classList.remove("is-highlight");
      void target.offsetWidth;
      target.classList.add("is-highlight");
      searchBar.classList.remove("is-open");
    } else {
      searchInput.value = "";
      searchInput.placeholder = `Aucun résultat pour « ${q} »`;
    }
  });

  /* ---------- Slider héro ---------- */
  const SLIDES = [
    { title: "Cultiver avec <span>la force du soleil</span>", text: "Des solutions solaires et agricoles durables pour un avenir meilleur, aux États-Unis, en RDC et au Togo." },
    { title: "ACCEEP Brings <span>Clean Energy Technology to You</span>", text: "Panneaux photovoltaïques ACCEEP 450 W, onduleurs hybrides : des équipements fiables, installés par nos équipes." },
    { title: "Électricité propre <span>sans délai</span>", text: "Installation, maintenance, conseil et formation : un partenaire local à vos côtés à chaque étape." }
  ];
  const slides = $$(".hero__slide");
  const dotsWrap = $("#heroDots");
  const heroTitle = $("#heroTitle");
  const heroText = $("#heroText");
  let current = 0, timer;

  slides.forEach((_, i) => {
    const b = document.createElement("button");
    b.setAttribute("aria-label", `Diapositive ${i + 1}`);
    b.addEventListener("click", () => { goTo(i); restart(); });
    dotsWrap.appendChild(b);
  });
  const dots = $$("button", dotsWrap);

  function goTo(i) {
    current = (i + slides.length) % slides.length;
    slides.forEach((s, k) => s.classList.toggle("is-active", k === current));
    dots.forEach((d, k) => d.classList.toggle("is-active", k === current));
    heroTitle.innerHTML = SLIDES[current].title;
    heroText.textContent = SLIDES[current].text;
    [heroTitle, heroText].forEach(el => { el.classList.remove("hero__fade"); void el.offsetWidth; el.classList.add("hero__fade"); });
  }
  const restart = () => { clearInterval(timer); timer = setInterval(() => goTo(current + 1), 6000); };
  $("#prevSlide").addEventListener("click", () => { goTo(current - 1); restart(); });
  $("#nextSlide").addEventListener("click", () => { goTo(current + 1); restart(); });
  dots[0].classList.add("is-active");
  restart();

  /* ---------- Modale activité ---------- */
  const modal = $("#modal");
  let lastFocus;
  function openModal(id) {
    const f = ACTIVITES[id];
    if (!f) return;
    lastFocus = document.activeElement;
    modal.style.setProperty("--mc", f.color);
    $("#modalIcon").className = f.icon;
    $("#modalTitle").textContent = f.titre;
    $("#modalDesc").textContent = f.desc;
    $("#modalSkills").innerHTML = f.skills.map(s => `<li>${s}</li>`).join("");
    $("#modalJobs").innerHTML = f.jobs.map(s => `<li>${s}</li>`).join("");
    $("#modalDuree").textContent = f.duree;
    $("#modalDiplome").textContent = f.diplome;
    $("#modalCta").dataset.activite = id;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    $(".modal__close", modal).focus();
  }
  function closeModal() {
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }
  $$("[data-open]").forEach(b => b.addEventListener("click", () => openModal(b.dataset.open)));
  $$("[data-close]", modal).forEach(el => el.addEventListener("click", closeModal));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !modal.hidden) closeModal(); });

  /* Pré-sélection du domaine dans le formulaire */
  const selectDomaine = $("#filiere");
  $("#modalCta").addEventListener("click", e => { selectDomaine.value = e.currentTarget.dataset.activite; });
  $$(".dropdown [data-activite]").forEach(a => a.addEventListener("click", () => {
    const card = $(`.card[data-id="${a.dataset.activite}"]`);
    if (card) setTimeout(() => { card.classList.remove("is-highlight"); void card.offsetWidth; card.classList.add("is-highlight"); }, 400);
  }));

  /* ---------- Formulaire de demande ---------- */
  const form = $("#signupForm");
  const success = $("#formSuccess");
  const rules = {
    nom: v => v.trim().length >= 2 || "Veuillez indiquer votre nom.",
    prenom: v => v.trim().length >= 2 || "Veuillez indiquer votre prénom.",
    tel: v => /^\+?[\d\s.-]{8,}$/.test(v.trim()) || "Numéro de téléphone invalide.",
    email: v => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) || "Adresse e-mail invalide.",
    filiere: v => !!v || "Veuillez choisir un service.",
    niveau: v => !!v || "Veuillez choisir votre pays."
  };
  function validateField(name) {
    const input = form.elements[name];
    const res = rules[name](input.value);
    const field = input.closest(".field");
    field.classList.toggle("is-invalid", res !== true);
    $("small", field).textContent = res === true ? "" : res;
    return res === true;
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
    $("#consentErr").textContent = consent ? "" : "Veuillez cocher cette case pour continuer.";
    if (!ok || !consent) {
      const first = $(".is-invalid input, .is-invalid select", form);
      if (first) first.focus();
      return;
    }
    const prenom = form.elements.prenom.value.trim();
    const dom = ACTIVITES[form.elements.filiere.value].titre;
    $("span", success).textContent = `Merci ${prenom} ! Votre demande « ${dom} » a bien été enregistrée. Nous vous recontactons très vite.`;
    success.hidden = false;
    form.reset();
  });

  /* ---------- Compteurs ---------- */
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

  /* ---------- Apparition au défilement ---------- */
  const revealEls = $$(".section__head, .card, .about, .news, .stat, .equip__img, .gallery figure, .signup__info, .form, .faq__item, .contact-card");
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
})();
