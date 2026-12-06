/* Desk view: a touch-friendly rental form for a hotel lobby tablet, a partner's front desk,
   or the dealership counter. /desk is the dealership; /<partner>/desk is a partner business.
   Everything sent lands in staff Requests (origin "desk") and counts in the Partner report. */
(() => {
  "use strict";
  const R = window.Rates;
  const $ = id => document.getElementById(id);
  const parts = location.pathname.toLowerCase().split("/").filter(Boolean);
  const slug = parts.length === 2 ? parts[0] : "";
  const atDealer = !slug;

  const T = {
    en: {
      welcomeTitle: "Rent a Toyota", welcomeSub: "See your price in a few taps, then we'll call you to confirm.",
      getPrice: "Get a price", askQuestion: "Ask a question", call: "Call us: {phone}",
      perkMiles: "No mileage fee", perkShuttle: "Free shuttle within {miles} miles (we call to arrange it)", perkTaxes: "Prices include taxes and fees",
      reasonTitle: "What brings you in today?", leisure: "Leisure", leisureSub: "A trip, a visit, or just need a car",
      service: "Service rental", serviceSub: "My vehicle is being serviced or repaired",
      advisorLabel: "Your service advisor's name", next: "Next", back: "← Back",
      carTitle: "What would you like to drive?", perDay: "/day", special: "Special",
      datesTitle: "When do you need it?", pickUp: "Pick up", return: "Return",
      totalNote: "Estimated total with taxes and fees", maxDays: "Rentals are under {max} days, so this is for {max} days.",
      rideTitle: "How are you getting to us?", rideShuttle: "I need a ride", rideOwn: "I have a ride",
      rideOwnSub: "I'll drive, or someone is bringing me", rideHere: "I'm already here", rideHereSub: "I'm at the dealership now",
      rideShuttleSub: "Free shuttle within {miles} miles. We'll call you to set it up.",
      pickupLabel: "Where should we pick you up? (hotel or address)",
      shuttleWarn: "We'll call you to arrange the ride. When we're busy it can take a little longer, so plan a little extra time.",
      matchTitle: "Found a lower price somewhere else?", matchNo: "No", matchYes: "Yes, I have a lower price",
      matchCompany: "Which company?", other: "Other", otherPh: "Company name",
      matchTotal: "Their total, with taxes and fees", matchProof: "Photo or screenshot of their price (optional)",
      matchProofBtn: "📷 Take or choose a photo", matchProofDone: "✓ Photo added. Tap to change it.",
      matchFine: "Same kind of vehicle and dates, please. We'll check it and confirm the matched price with you.",
      errCompany: "Pick the company.", errTotal: "Enter their total price.", errPhoto: "We couldn't read that photo. Try another one.",
      contactTitle: "How can we reach you?", wantRent: "I'm ready to rent", wantRentSub: "Please reserve it and call me",
      wantInfo: "Just want more info", wantInfoSub: "Call me with answers first",
      yourName: "Your name", yourPhone: "Mobile phone", yourEmail: "Email", optional: "(optional)",
      questionLabel: "Questions or notes", questionLabelInfo: "What would you like to know?",
      helperPartner: "Staff member helping you", helperDealer: "Corwin team member helping you",
      send: "Send to Corwin Toyota", sending: "Sending…",
      errName: "Please enter your name.", errPhone: "Please enter a phone number or email.", errQuestion: "Please type your question.",
      errRate: "Too many requests from this device. Please call us.", errSend: "Couldn't send. Please try again or call us.",
      doneRent: "Thanks, {name}! You're all set.", doneInfo: "Thanks, {name}! We got your question.",
      doneTextRent: "We'll call you{phone} to confirm your {car} for {dates}.",
      doneTextInfo: "We'll call you{phone} with answers soon.",
      doneShuttle: " We'll set up your shuttle ride on that call. When we're busy it can take a little longer.",
      doneMatch: " We'll check the lower price you found and confirm the match.",
      startOver: "Start over", resetIn: "This screen clears itself in {s} seconds for the next guest.",
      days: d => `${d} day${d === 1 ? "" : "s"}`,
    },
    es: {
      welcomeTitle: "Renta un Toyota", welcomeSub: "Vea su precio en unos toques y le llamamos para confirmar.",
      getPrice: "Ver precio", askQuestion: "Hacer una pregunta", call: "Llámenos: {phone}",
      perkMiles: "Sin cargo por millaje", perkShuttle: "Transporte gratis dentro de {miles} millas (lo coordinamos por teléfono)", perkTaxes: "Precios con impuestos y cargos incluidos",
      reasonTitle: "¿Qué le trae hoy?", leisure: "Paseo o viaje", leisureSub: "Un viaje, una visita o solo necesita un auto",
      service: "Renta por servicio", serviceSub: "Mi vehículo está en servicio o reparación",
      advisorLabel: "Nombre de su asesor de servicio", next: "Siguiente", back: "← Atrás",
      carTitle: "¿Qué le gustaría manejar?", perDay: "/día", special: "Especial",
      datesTitle: "¿Cuándo lo necesita?", pickUp: "Recoger", return: "Devolver",
      totalNote: "Total estimado con impuestos y cargos", maxDays: "Las rentas son de menos de {max} días, así que esto es por {max} días.",
      rideTitle: "¿Cómo llegará con nosotros?", rideShuttle: "Necesito transporte", rideOwn: "Tengo cómo llegar",
      rideOwnSub: "Voy manejando o alguien me lleva", rideHere: "Ya estoy aquí", rideHereSub: "Estoy en el concesionario",
      rideShuttleSub: "Transporte gratis dentro de {miles} millas. Le llamamos para coordinarlo.",
      pickupLabel: "¿Dónde lo recogemos? (hotel o dirección)",
      shuttleWarn: "Le llamaremos para coordinar el transporte. Cuando estamos ocupados puede tardar un poco más, así que considere tiempo extra.",
      matchTitle: "¿Encontró un precio más bajo en otro lugar?", matchNo: "No", matchYes: "Sí, tengo un precio más bajo",
      matchCompany: "¿Qué compañía?", other: "Otra", otherPh: "Nombre de la compañía",
      matchTotal: "Su total, con impuestos y cargos", matchProof: "Foto o captura de pantalla de su precio (opcional)",
      matchProofBtn: "📷 Tomar o elegir una foto", matchProofDone: "✓ Foto agregada. Toque para cambiarla.",
      matchFine: "Mismo tipo de vehículo y fechas, por favor. Lo revisamos y le confirmamos el precio igualado.",
      errCompany: "Elija la compañía.", errTotal: "Escriba su precio total.", errPhoto: "No pudimos leer esa foto. Pruebe con otra.",
      contactTitle: "¿Cómo lo contactamos?", wantRent: "Estoy listo para rentar", wantRentSub: "Resérvelo y llámeme",
      wantInfo: "Solo quiero información", wantInfoSub: "Llámeme primero con respuestas",
      yourName: "Su nombre", yourPhone: "Teléfono celular", yourEmail: "Correo electrónico", optional: "(opcional)",
      questionLabel: "Preguntas o notas", questionLabelInfo: "¿Qué le gustaría saber?",
      helperPartner: "Empleado que le ayuda", helperDealer: "Miembro del equipo Corwin que le ayuda",
      send: "Enviar a Corwin Toyota", sending: "Enviando…",
      errName: "Escriba su nombre.", errPhone: "Escriba un teléfono o correo.", errQuestion: "Escriba su pregunta.",
      errRate: "Demasiadas solicitudes desde este equipo. Por favor llámenos.", errSend: "No se pudo enviar. Intente de nuevo o llámenos.",
      doneRent: "¡Gracias, {name}! Todo listo.", doneInfo: "¡Gracias, {name}! Recibimos su pregunta.",
      doneTextRent: "Le llamaremos{phone} para confirmar su {car} para {dates}.",
      doneTextInfo: "Le llamaremos{phone} pronto con respuestas.",
      doneShuttle: " Coordinaremos su transporte en esa llamada. Cuando estamos ocupados puede tardar un poco más.",
      doneMatch: " Revisaremos el precio más bajo que encontró y le confirmaremos.",
      startOver: "Empezar de nuevo", resetIn: "Esta pantalla se borra sola en {s} segundos para el siguiente cliente.",
      days: d => `${d} día${d === 1 ? "" : "s"}`,
    },
  };
  let lang = "en";
  const t = (k, vars) => { let s = T[lang][k] ?? T.en[k] ?? k; if (typeof s === "string" && vars) for (const [a, b] of Object.entries(vars)) s = s.split(`{${a}}`).join(b); return s; };

  let site = null, st = null;
  const fresh = () => ({ mode: "price", reason: "", advisor: "", item: null, start: "", end: "", ride: "", pickup: "", match: null, matchOn: false, want: "rent", proof: "" });
  let s = fresh();
  let history = [];

  /* ---------- screens ---------- */
  const FLOW = () => s.mode === "question"
    ? [...(atDealer ? ["reason"] : []), "contact"]
    : [...(atDealer ? ["reason"] : []), "car", "dates", "ride", ...(st.priceMatchNote ? ["match"] : []), "contact"];
  let current = "welcome";
  function show(name, back) {
    if (!back && current !== name) history.push(current);
    current = name;
    document.querySelectorAll("[data-screen]").forEach(el => el.hidden = el.dataset.screen !== name);
    const flow = FLOW(), i = flow.indexOf(name);
    $("d-progress").innerHTML = i < 0 ? "" : flow.map((_, n) => `<i class="${n <= i ? "on" : ""}"></i>`).join("");
    paint();
    scrollTo(0, 0);
    const first = document.querySelector(`[data-screen="${name}"] input:not([type=file]):not([hidden])`);
    if (first && matchMedia("(pointer: fine)").matches) first.focus();
  }
  const nextOf = name => { const f = FLOW(); return f[f.indexOf(name) + 1] || "contact"; };
  document.addEventListener("click", e => {
    if (e.target.closest("[data-back]")) { const prev = history.pop(); if (prev) show(prev, true); return; }
    const go = e.target.closest("[data-go]");
    if (go) { s = fresh(); history = []; s.mode = go.dataset.go; s.want = s.mode === "question" ? "info" : "rent"; show(FLOW()[0]); }
  });

  /* ---------- reason (dealership) ---------- */
  document.querySelectorAll("[data-reason]").forEach(b => b.addEventListener("click", () => {
    s.reason = b.dataset.reason;
    document.querySelectorAll("[data-reason]").forEach(x => x.setAttribute("aria-pressed", x === b));
    if (s.reason === "service") { $("d-advisor-wrap").hidden = false; $("d-advisor").focus(); return; }
    $("d-advisor-wrap").hidden = true; s.advisor = "";
    show(nextOf("reason"));
  }));
  $("d-advisor-next").addEventListener("click", () => { s.advisor = $("d-advisor").value.trim(); show(nextOf("reason")); });

  // Prices: the partner's page; at the dealership, service rentals use the Service page's prices.
  const source = () => slug || (s.reason === "service" && R.partnerOf(site, "service") ? "service" : "");
  const view = () => R.pageView(site, source());
  const settings = () => R.settingsOf(view());

  /* ---------- vehicle ---------- */
  function drawCars() {
    const v = view(), set = settings();
    $("d-cars").innerHTML = (v.sections || []).flatMap(sec => (sec.items || []).map(it => {
      const photo = R.itemPhoto(it);
      return `<button type="button" class="d-car ${s.item === it.id ? "on" : ""}" data-item="${R.esc(it.id)}">
        ${photo ? `<img src="${R.esc(photo)}" alt="" loading="lazy">` : `<span class="d-car-blank" aria-hidden="true">🚗</span>`}
        ${sec.kind === "special" ? `<em>${R.esc(t("special"))}</em>` : ""}
        <b>${R.esc(it.name)}</b><span>${R.fmt(R.rates(it, set).daily)}${t("perDay")}</span></button>`;
    })).join("");
  }
  $("d-cars").addEventListener("click", e => { const b = e.target.closest("[data-item]"); if (!b) return; s.item = b.dataset.item; show("dates"); });

  /* ---------- dates ---------- */
  const DAY = 86400000;
  function defaultDates() {
    const n = new Date(), start = new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate() + 1));
    if (!s.start) s.start = R.isoDate(start);
    if (!s.end) s.end = R.isoDate(new Date(start.getTime() + 3 * DAY));
    $("d-start").min = R.isoDate(new Date(start.getTime() - DAY));
  }
  function priced() {
    const f = R.findItem(view(), s.item); if (!f) return null;
    const asked = Math.round((R.parseDate(s.end) - R.parseDate(s.start)) / DAY);
    const days = R.daysBetween(s.start, s.end);
    return { f, days, asked, p: R.priceFor(f.item, days, settings()) };
  }
  function drawDates() {
    defaultDates();
    $("d-start").value = s.start; $("d-end").value = s.end;
    const q = priced(); if (!q) return;
    $("d-total-what").textContent = `${q.f.item.name} · ${T[lang].days(q.days)}`;
    $("d-total").textContent = R.fmt(q.p.total);
    $("d-total-more").textContent = q.asked > R.MAX_DAYS ? t("maxDays", { max: R.MAX_DAYS }) : "";
  }
  ["d-start", "d-end"].forEach(id => $(id).addEventListener("change", () => {
    s.start = $("d-start").value || s.start; s.end = $("d-end").value || s.end;
    if (s.end <= s.start) s.end = R.isoDate(new Date(R.parseDate(s.start).getTime() + DAY));
    drawDates();
  }));
  $("d-dates-next").addEventListener("click", () => show("ride"));

  /* ---------- getting here ---------- */
  document.querySelectorAll("[data-ride]").forEach(b => b.addEventListener("click", () => {
    s.ride = b.dataset.ride;
    document.querySelectorAll("[data-ride]").forEach(x => x.setAttribute("aria-pressed", x === b));
    if (s.ride === "shuttle") {
      $("d-pickup-wrap").hidden = false;
      // At a hotel, the hotel is the pickup spot unless they say otherwise.
      const p = R.partnerOf(site, slug);
      if (!$("d-pickup").value && p && p.kind === "location" && R.groupOf(p.category) === "leisure") $("d-pickup").value = p.label;
      $("d-pickup").focus();
      return;
    }
    $("d-pickup-wrap").hidden = true; s.pickup = "";
    show(nextOf("ride"));
  }));
  $("d-pickup-next").addEventListener("click", () => { s.pickup = $("d-pickup").value.trim(); show(nextOf("ride")); });

  /* ---------- lower price (price match) ---------- */
  let rival = "";
  function drawRivals() {
    $("d-rivals").innerHTML = [...R.RIVALS.map(r => r.name), "other"].map(n =>
      `<button type="button" class="d-pill" data-rival="${R.esc(n)}" aria-pressed="${rival === n}">${R.esc(n === "other" ? t("other") : n)}</button>`).join("");
    $("d-rival-other").hidden = rival !== "other"; $("d-rival-other").placeholder = t("otherPh");
  }
  $("d-rivals").addEventListener("click", e => { const b = e.target.closest("[data-rival]"); if (!b) return; rival = b.dataset.rival; drawRivals(); if (rival === "other") $("d-rival-other").focus(); });
  document.querySelectorAll("[data-match]").forEach(b => b.addEventListener("click", () => {
    document.querySelectorAll("[data-match]").forEach(x => x.setAttribute("aria-pressed", x === b));
    if (b.dataset.match === "no") { s.matchOn = false; s.match = null; $("d-match-form").hidden = true; show("contact"); return; }
    s.matchOn = true; $("d-match-form").hidden = false; drawRivals();
  }));
  $("d-proof").addEventListener("change", async () => {
    const file = $("d-proof").files[0]; if (!file) return;
    $("d-match-err").textContent = "";
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      s.proof = c.toDataURL("image/jpeg", 0.85); // also drops hidden photo details like location
      $("d-proof-preview").src = s.proof; $("d-proof-preview").hidden = false; $("d-proof-text").textContent = t("matchProofDone");
    } catch { s.proof = ""; $("d-match-err").textContent = t("errPhoto"); }
  });
  $("d-match-next").addEventListener("click", () => {
    const company = rival === "other" ? $("d-rival-other").value.trim() : rival, total = Number($("d-rival-total").value);
    if (!company) { $("d-match-err").textContent = t("errCompany"); return; }
    if (!(total > 0)) { $("d-match-err").textContent = t("errTotal"); $("d-rival-total").focus(); return; }
    $("d-match-err").textContent = "";
    s.match = { company, total, url: "", proof: s.proof };
    show("contact");
  });

  /* ---------- contact ---------- */
  document.querySelectorAll("[data-want]").forEach(b => b.addEventListener("click", () => { s.want = b.dataset.want; paint(); }));
  function drawContact() {
    document.querySelectorAll("[data-want]").forEach(x => x.setAttribute("aria-pressed", x.dataset.want === s.want));
    $("d-want").hidden = s.mode === "question"; // asking a question is already "more info"
    const info = s.mode === "question";
    document.querySelector('label[for="d-question"] [data-t]').textContent = t(info ? "questionLabelInfo" : "questionLabel");
    $("d-question-opt").hidden = info;
    // Service rentals already gave their advisor; everyone else may say who's helping them.
    $("d-helper-wrap").hidden = s.reason === "service";
    $("d-helper-label").textContent = t(atDealer ? "helperDealer" : "helperPartner");
  }
  $("d-send").addEventListener("click", async () => {
    const err = $("d-contact-err"), name = $("d-cname").value.trim(), phone = $("d-cphone").value.trim(), email = $("d-cemail").value.trim();
    const question = $("d-question").value.trim();
    if (!name) { err.textContent = t("errName"); $("d-cname").focus(); return; }
    if (!phone && !email) { err.textContent = t("errPhone"); $("d-cphone").focus(); return; }
    if (s.mode === "question" && !question) { err.textContent = t("errQuestion"); $("d-question").focus(); return; }
    err.textContent = ""; $("d-send").disabled = true; $("d-send").textContent = t("sending");
    const q = s.mode === "price" ? priced() : null;
    const helper = s.reason === "service" ? s.advisor : $("d-helper").value.trim();
    try {
      const res = await fetch("/api/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        desk: true, lang, source: source(), name, phone, email, message: question, company: $("d-trap").value,
        info: s.mode === "question", ready: s.mode === "price" && s.want === "rent",
        reason: s.reason, helper, helperRole: s.reason === "service" ? "advisor" : "staff",
        ride: s.ride, pickup: s.pickup,
        options: q ? [{ itemId: q.f.item.id, mode: "dates", start: s.start, end: s.end }] : [],
        ...(s.match ? { match: s.match } : {}),
      }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "failed");
      const last4 = phone.replace(/\D/g, "").slice(-4);
      const day = iso => new Date(iso + "T12:00:00").toLocaleDateString(lang === "es" ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric" });
      const dates = q ? `${day(s.start)} – ${day(s.end)}` : "";
      $("d-done-title").textContent = t(s.mode === "question" ? "doneInfo" : "doneRent", { name: name.split(" ")[0] });
      $("d-done-text").textContent = (s.mode === "question" ? t("doneTextInfo", { phone: last4 ? ` (···${last4})` : "" })
        : t("doneTextRent", { phone: last4 ? ` (···${last4})` : "", car: q.f.item.name, dates }))
        + (s.ride === "shuttle" ? t("doneShuttle") : "") + (s.match ? t("doneMatch") : "");
      show("done");
      countdown(30);
    } catch (e) {
      err.textContent = e.message === "rate_limited" ? t("errRate") : t("errSend");
    } finally { $("d-send").disabled = false; $("d-send").textContent = t("send"); }
  });

  /* ---------- start over (privacy for the next guest) ---------- */
  let timer = null, idleAt = Date.now();
  function clearAll() {
    s = fresh(); history = []; rival = "";
    document.querySelectorAll(".desk input, .desk textarea").forEach(el => { if (el.type === "file") el.value = ""; else el.value = ""; });
    document.querySelectorAll("[aria-pressed]").forEach(el => { if (!el.dataset.lang) el.setAttribute("aria-pressed", "false"); });
    ["d-advisor-wrap", "d-pickup-wrap", "d-match-form", "d-proof-preview"].forEach(id => $(id).hidden = true);
    $("d-contact-err").textContent = ""; $("d-match-err").textContent = "";
    setLang("en");
    show("welcome", true); history = [];
  }
  function countdown(n) {
    clearInterval(timer);
    const tick = () => { $("d-reset-note").textContent = t("resetIn", { s: n }); if (n-- <= 0) { clearInterval(timer); clearAll(); } };
    tick(); timer = setInterval(tick, 1000);
  }
  $("d-new").addEventListener("click", () => { clearInterval(timer); clearAll(); });
  ["pointerdown", "keydown", "input"].forEach(ev => document.addEventListener(ev, () => { idleAt = Date.now(); }, { passive: true }));
  setInterval(() => { if (current !== "welcome" && current !== "done" && Date.now() - idleAt > 90000) clearAll(); }, 5000);

  /* ---------- language and painting ---------- */
  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    document.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", b.dataset.lang === l));
    paint();
  }
  document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => setLang(b.dataset.lang)));
  function paint() {
    if (!st) return;
    document.querySelectorAll("[data-t]").forEach(el => { el.textContent = t(el.dataset.t); });
    const miles = Number(st.shuttleMiles) || 15, tel = st.directPhone || st.phone;
    $("d-perks").innerHTML = [t("perkMiles"), t("perkShuttle", { miles }), t("perkTaxes")].map(x => `<li>${R.esc(x)}</li>`).join("");
    $("d-ride-shuttle-sub").textContent = t("rideShuttleSub", { miles });
    $("d-ride-here").hidden = !atDealer;
    for (const id of ["d-call-1", "d-call-2"]) { const a = $(id); a.hidden = !tel; if (tel) { a.href = "tel:" + tel.replace(/[^\d+]/g, ""); a.textContent = "📞 " + t("call", { phone: tel }); } }
    $("d-match-note").textContent = st.priceMatchNote || "";
    if (current === "car") drawCars();
    if (current === "dates") drawDates();
    if (current === "match") drawRivals();
    if (current === "contact") drawContact();
  }

  /* ---------- start ---------- */
  fetch("/api/site").then(r => r.json()).then(data => {
    site = data; st = R.settingsOf(site);
    const p = R.partnerOf(site, slug);
    const design = R.designOf(site, slug);
    if (design.accent) document.documentElement.style.setProperty("--d-brand", design.accent);
    $("d-name").textContent = p ? p.label : (st.businessName || "Rentals");
    $("d-sub").textContent = p ? `with ${st.businessName || "Corwin Toyota"}` : (st.address ? st.address.split("\n")[0] : "");
    if (p && p.logo) { $("d-logo").src = `/logos/${p.logo}`; $("d-logo").hidden = false; $("d-mark").hidden = true; }
    else $("d-mark").textContent = ($("d-name").textContent.match(/\b\w/g) || ["R"]).slice(0, 2).join("").toUpperCase();
    const content = R.pageContent(site, slug);
    const photo = (content && content.photo) || st.heroPhoto;
    if (photo) $("d-hero").style.backgroundImage = `url("${R.photoUrl(photo)}")`;
    document.title = `${t("welcomeTitle")} – ${$("d-name").textContent}`;
    show("welcome", true);
  }).catch(() => { document.body.innerHTML = "<p style='padding:24px;font:18px system-ui'>Couldn't load. Please call us.</p>"; });
})();
