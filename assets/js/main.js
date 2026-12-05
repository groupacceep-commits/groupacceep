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
      desc: "ACCEEP Group conçoit et installe des systèmes photovoltaïques à toutes les échelles, du système domestique aux fermes solaires de plusieurs centaines de mégawatts.",
      skills: ["Étude de site et dimensionnement", "Systèmes solaires résidentiels (à partir de 10 kW)", "Installations pour entreprises et collectivités", "Fermes solaires de grande puissance", "Mise en service et suivi"],
      jobs: ["Particuliers", "Entreprises", "Collectivités", "États et opérateurs"],
      duree: "De 10 kW à plusieurs centaines de MW", diplome: "Projets menés avec les acteurs locaux"
    },
    eolien: {
      titre: "Énergie éolienne", icon: "fa-solid fa-wind", color: "var(--blue)",
      desc: "Pour les territoires bien exposés au vent, ACCEEP Group développe des parcs éoliens capables d'alimenter des régions entières.",
      skills: ["Évaluation du potentiel éolien", "Conception de parcs éoliens", "Installation et raccordement", "Exploitation et maintenance"],
      jobs: ["Collectivités", "États et opérateurs", "Industriels"],
      duree: "Parcs jusqu'à 500 MW", diplome: "Projets menés avec les acteurs locaux"
    },
    industrie: {
      titre: "Appui à l'industrie", icon: "fa-solid fa-industry", color: "var(--red)",
      desc: "Une énergie fiable est la base d'une production locale. ACCEEP Group accompagne les unités de fabrication pour qu'elles produisent mieux et plus durablement.",
      skills: ["Appui aux unités de fabrication", "Alimentation énergétique des sites de production", "Amélioration de l'efficacité énergétique", "Accompagnement de projets industriels"],
      jobs: ["Industriels", "PME", "Porteurs de projets"],
      duree: "Accompagnement sur mesure", diplome: "Développement économique local"
    },
    education: {
      titre: "Enfance & éducation", icon: "fa-solid fa-children", color: "var(--green)",
      desc: "Le développement passe aussi par les personnes. ACCEEP Group mène des programmes pour l'épanouissement des enfants et la formation des enseignants.",
      skills: ["Programmes de développement de l'enfant", "Formation des enseignants", "Soutien aux écoles des zones desservies"],
      jobs: ["Enfants", "Enseignants", "Écoles", "Communautés"],
      duree: "Programmes de terrain", diplome: "Avec les communautés locales"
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
    const target = $$(".card, .news__item, .faq__item, .contact-card")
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
    { title: "L'énergie propre <span>là où elle manque</span>", text: "ACCEEP Group installe des systèmes d'énergie solaire et éolienne pour réduire le déficit énergétique des régions historiquement sous-équipées." },
    { title: "Du soleil et du vent <span>pour alimenter des régions</span>", text: "Des systèmes domestiques de 10 kW aux parcs de 500 MW : une solution adaptée à chaque besoin." },
    { title: "Avec les acteurs locaux, <span>pour les populations</span>", text: "Énergie, appui à l'industrie, enfance et formation des enseignants : nous construisons le développement avec les territoires." }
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
    filiere: v => !!v || "Veuillez choisir un domaine.",
    niveau: v => !!v || "Veuillez préciser qui vous êtes."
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
  const revealEls = $$(".section__head, .card, .about, .news, .stat, .signup__info, .form, .faq__item, .contact-card");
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
