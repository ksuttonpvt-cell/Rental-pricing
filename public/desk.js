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

  const T = R.DESK_WORDS;
  const DAYS = { en: d => `${d} day${d === 1 ? "" : "s"}`, es: d => `${d} día${d === 1 ? "" : "s"}` };
  let lang = "en";
  let K = R.DEFAULT_KIOSK; // kiosk settings from Website → Kiosk
  const t = (k, vars) => { let s = K.words[lang][k] || T[lang][k] || K.words.en[k] || T.en[k] || k; if (typeof s === "string" && vars) for (const [a, b] of Object.entries(vars)) s = s.split(`{${a}}`).join(b); return s; };

  let site = null, st = null;
  const fresh = () => ({ mode: "price", reason: "", advisor: "", item: null, model: "", start: "", end: "", stime: "", etime: "", ride: "", pickup: "", match: null, matchOn: false, want: "rent", proof: "" });
  let s = fresh();
  let history = [];

  /* ---------- screens ---------- */
  const askReason = () => atDealer && K.showReason;
  const FLOW = () => s.mode === "question"
    ? [...(askReason() ? ["reason"] : []), "contact"]
    : [...(askReason() ? ["reason"] : []), "car", "dates", ...(K.showRide ? ["ride"] : []), ...(st.priceMatchNote && K.showMatch && !R.reserveOnly(site, slug) ? ["match"] : []), "contact"];
  let current = "welcome", decorSig = "";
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
  const source = () => slug || (s.reason === "service" ? R.servicePageOf(site) : "");
  // Lowest daily price on a price page ("" = main page), for "From $x/day".
  const fromPrice = src => {
    const v = priceView(src), set = R.settingsOf(v);
    const d = (v.sections || []).flatMap(x => x.items || []).map(it => R.rates(it, set).daily).filter(n => n > 0);
    return d.length ? R.fmt(Math.min(...d)) : "";
  };
  // At the dealership, service rentals show only the service page's own prices, even if that
  // page is set to also list regular prices for website visitors.
  const priceView = src => {
    // A kiosk only ever shows that page's own prices (a partner's special, a business's own rate,
    // service prices at the counter), even when the website page also lists regular prices or
    // main specials. Pages with no prices of their own (hotels, travel agents) show regular prices.
    const v = R.pageView(site, src);
    if (src) { const own = v.sections.filter(x => !(site.sections || []).includes(x) && (x.items || []).length); if (own.length) v.sections = own; }
    return v;
  };
  const view = () => priceView(source());
  const settings = () => R.settingsOf(view());

  /* ---------- vehicle ---------- */
  function drawCars() {
    const v = view(), set = settings();
    // At the dealership: switch between leisure and service prices right on this screen.
    const canSwitch = atDealer && K.showReason && !!R.servicePageOf(site);
    $("d-pricefor").hidden = !canSwitch;
    $("d-pricefor").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.pricefor === (s.reason === "service" ? "service" : "leisure")));
    $("d-cars").innerHTML = (v.sections || []).flatMap(sec => (sec.items || []).map(it => {
      const photo = R.itemPhoto(it);
      if (R.isBookedUp(set, it)) return `<div class="d-car booked" aria-disabled="true">
        ${photo ? `<img src="${R.esc(photo)}" alt="" loading="lazy">` : `<span class="d-car-blank" aria-hidden="true">🚗</span>`}
        <em>${R.esc(t("bookedUp"))}</em><b>${R.esc(it.name)}</b><span>${R.fmt(R.rates(it, set).daily)}${t("perDay")}</span></div>`;
      return `<button type="button" class="d-car ${s.item === it.id ? "on" : ""}" data-item="${R.esc(it.id)}">
        ${photo ? `<img src="${R.esc(photo)}" alt="" loading="lazy">` : `<span class="d-car-blank" aria-hidden="true">🚗</span>`}
        ${sec.kind === "special" ? `<em>${R.esc(t("special"))}</em>` : ""}
        <b>${R.esc(it.name)}</b>${R.modelsOf(set, it.name, it.detail || "").length ? `<small class="d-car-models">${R.esc(R.modelsOf(set, it.name, it.detail || "").map(m => m.name).join(" · "))}</small>` : ""}<span>${R.fmt(R.rates(it, set).daily)}${t("perDay")}</span></button>`;
    })).join("");
  }
  $("d-pricefor").addEventListener("click", e => {
    const b = e.target.closest("[data-pricefor]"); if (!b) return;
    s.reason = b.dataset.pricefor; s.item = null;
    document.querySelectorAll("[data-reason]").forEach(x => x.setAttribute("aria-pressed", x.dataset.reason === s.reason));
    drawCars();
  });
  $("d-cars").addEventListener("click", e => { const b = e.target.closest("[data-item]"); if (!b) return; if (s.item !== b.dataset.item) s.model = ""; s.item = b.dataset.item; show("dates"); });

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
    // A special on right now (Staff → Specials) applies here too.
    // Date pricing (busy weeks, discounts) by the pick-up date, like the website.
    return { f, days, asked, p: R.priceFor(f.item, days, settings(), undefined, s.start || R.daysStart(), R.promoFor(site, slug, f.item, new Date(), days)) };
  }
  function drawDates() {
    defaultDates();
    $("d-start").value = s.start; $("d-end").value = s.end;
    // Pick-up / return time (optional): half hours while we're open that day.
    [["d-stime", "stime", s.start], ["d-etime", "etime", s.end]].forEach(([id, key, iso]) => {
      const slots = R.timeSlots(settings(), iso); if (s[key] && !slots.includes(s[key])) s[key] = "";
      $(id).innerHTML = `<option value="">${t(slots.length ? "anyTime" : "closedDay")}</option>` + slots.map(x => `<option value="${x}"${x === s[key] ? " selected" : ""}>${R.timeName(x)}</option>`).join("");
    });
    const q = priced(); if (!q) return;
    // Models in this group: what you get and how many are free for these dates; tap one to ask for it.
    { const list = R.modelsOf(settings(), q.f.item.name, q.f.item.detail || ""), show = settings().autoFull !== false;
      if (s.model && !list.some(m => m.name === s.model)) s.model = "";
      $("d-models").hidden = !list.length;
      $("d-models").innerHTML = !list.length ? "" : `<h3>${R.esc(t("modelTitle"))}</h3><div class="d-mgrid">${list.map(m => {
        const left = show ? R.modelFree(settings(), q.f.item.name, m.name, s.start, q.days) : null;
        const spec = [m.seats ? `${m.seats} ${t("seats")}` : "", m.drive, m.fuel, m.note].filter(Boolean).join(" · ");
        return `<button type="button" class="d-model${s.model === m.name ? " on" : ""}" data-model="${R.esc(m.name)}"><b>${R.esc(m.name)}</b><small>${R.esc(spec)}</small>${left === null ? "" : `<span class="d-av ${left > 0 ? "ok" : "none"}">${R.esc(left > 0 ? t("nAvail", { n: left }) : t("noneAvail"))}</span>`}</button>`;
      }).join("")}<button type="button" class="d-model${s.model ? "" : " on"}" data-model=""><b>${R.esc(t("noPref"))}</b></button></div><p class="d-avnote">${R.esc(t("availNote"))}</p>`; }
    $("d-total-what").textContent = `${q.f.item.name} · ${DAYS[lang](q.days)}`;
    $("d-total").textContent = R.fmt(q.p.total);
    { const n = R.priceNoticeOf(settings(), lang); $("d-notice").hidden = !n; $("d-notice").textContent = n; }
    const promo = q.p.promo && R.promosFit(site, slug, q.f.item).find(x => x.id === q.p.promo);
    $("d-total-more").textContent = q.asked > R.MAX_DAYS || s.clamped ? t("maxDays", { max: R.MAX_DAYS })
      : promo ? (lang === "es" ? `Incluye el especial ${promo.nameEs || promo.name}: ahorra ${R.fmt(q.p.saved)}` : `Includes the ${promo.name} special: you save ${R.fmt(q.p.saved)}`) : "";
  }
  $("d-models").addEventListener("click", e => { const b = e.target.closest("[data-model]"); if (!b) return; s.model = b.dataset.model; drawDates(); });
  $("d-stime").addEventListener("change", () => { s.stime = $("d-stime").value; });
  $("d-etime").addEventListener("change", () => { s.etime = $("d-etime").value; });
  ["d-start", "d-end"].forEach(id => $(id).addEventListener("change", () => {
    if ($("d-start").value === s.start && $("d-end").value === s.end) return; // nothing changed (keeps the note)
    s.start = $("d-start").value || s.start; s.end = $("d-end").value || s.end;
    // Pick-up today or later, return after pick-up, and at most MAX_DAYS days.
    const today = (() => { const n = new Date(); return R.isoDate(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()))); })();
    if (s.start < today) s.start = today;
    if (s.end <= s.start) s.end = R.isoDate(new Date(R.parseDate(s.start).getTime() + DAY));
    s.clamped = Math.round((R.parseDate(s.end) - R.parseDate(s.start)) / DAY) > R.MAX_DAYS; // raw days (daysBetween caps)
    if (s.clamped) s.end = R.isoDate(new Date(R.parseDate(s.start).getTime() + R.MAX_DAYS * DAY));
    drawDates();
  }));
  $("d-dates-next").addEventListener("click", () => show(nextOf("dates")));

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
  /* Compare: our total for what they picked next to the total they found elsewhere. */
  function drawCompare() {
    const q = s.mode === "price" ? priced() : null;
    $("d-cmp-ours").hidden = !q;
    if (!q) { $("d-cmp-result").hidden = true; return; }
    const perDay = R.round2(q.p.total / q.days);
    $("d-cmp-total").textContent = R.fmt(q.p.total);
    $("d-cmp-sub").textContent = t("cmpOursSub", { days: DAYS[lang](q.days), car: q.f.item.name, perDay: R.fmt(perDay) });
    const theirs = Number($("d-rival-total").value), out = $("d-cmp-result");
    const co = rival === "other" ? ($("d-rival-other").value.trim() || t("other")) : rival;
    if (!(theirs > 0) || !co) { out.hidden = true; return; }
    const diff = R.round2(theirs - q.p.total);
    out.hidden = false;
    out.className = "d-cmp-result " + (diff < -0.005 ? "match" : "good");
    const head = diff > 0.005 ? t("cmpLess", { diff: R.fmt(diff), co }) : diff < -0.005 ? t("cmpMore", { diff: R.fmt(-diff), co }) : t("cmpSame");
    const sub = diff < -0.005 ? t("cmpMatchNote") : t("cmpPerDay", { co, theirs: R.fmt(R.round2(theirs / q.days)), ours: R.fmt(perDay) });
    out.innerHTML = `<b>${R.esc(head)}</b><span>${R.esc(sub)}</span>`;
  }
  ["d-rival-total", "d-rival-other"].forEach(id => $(id).addEventListener("input", drawCompare));
  $("d-rivals").addEventListener("click", () => setTimeout(drawCompare, 0));
  $("d-match-next").addEventListener("click", () => {
    const company = rival === "other" ? $("d-rival-other").value.trim() : rival, total = Number($("d-rival-total").value);
    if (!company) { $("d-match-err").textContent = t("errCompany"); return; }
    if (!(total > 0)) { $("d-match-err").textContent = t("errTotal"); $("d-rival-total").focus(); return; }
    $("d-match-err").textContent = "";
    // Their price is higher than ours: nothing to match, so it isn't sent as a price-match claim.
    const q = priced();
    if (q && total >= q.p.total) { s.matchOn = false; s.match = null; show("contact"); return; }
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
    $("d-helper-wrap").hidden = s.reason === "service" || !K.showHelper;
    $("d-email-wrap").hidden = !K.showEmail;
    $("d-helper-label").textContent = t(atDealer ? "helperDealer" : "helperPartner");
  }
  $("d-send").addEventListener("click", async () => {
    const err = $("d-contact-err"), name = $("d-cname").value.trim(), phone = $("d-cphone").value.trim(), email = $("d-cemail").value.trim();
    const question = $("d-question").value.trim();
    if (!name) { err.textContent = t("errName"); $("d-cname").focus(); return; }
    if (!phone && !email) { err.textContent = t("errPhone"); $("d-cphone").focus(); return; }
    if (phone.replace(/\D/g, "").length < 7 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = t("errContact"); $(phone ? "d-cphone" : "d-cemail").focus(); return; }
    if (s.mode === "question" && !question) { err.textContent = t("errQuestion"); $("d-question").focus(); return; }
    if (PREVIEW) { err.textContent = "Preview only: nothing is sent from the Kiosk editor."; return; }
    err.textContent = ""; $("d-send").disabled = true; $("d-send").textContent = t("sending");
    const q = s.mode === "price" ? priced() : null;
    const helper = s.reason === "service" ? s.advisor : $("d-helper").value.trim();
    try {
      const res = await fetch("/api/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        desk: true, lang, source: source(), name, phone, email, message: question, company: $("d-trap").value,
        info: s.mode === "question", ready: s.mode === "price" && s.want === "rent",
        reason: s.reason, helper, helperRole: s.reason === "service" ? "advisor" : "staff",
        ride: s.ride, pickup: s.pickup,
        options: q ? [{ itemId: q.f.item.id, model: s.model, mode: "dates", start: s.start, end: s.end, startTime: s.stime, endTime: s.etime }] : [],
        ...(s.match ? { match: s.match } : {}),
      }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "failed");
      const last4 = phone.replace(/\D/g, "").slice(-4);
      const day = iso => new Date(iso + "T12:00:00").toLocaleDateString(lang === "es" ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric" });
      const dates = q ? `${day(s.start)} – ${day(s.end)}` : "";
      $("d-done-title").textContent = t(s.mode === "question" ? "doneInfo" : "doneRent", { name: name.split(" ")[0] });
      // No phone given: we'll reply by email, so don't promise a call.
      const byEmail = !last4;
      $("d-done-text").textContent = (s.mode === "question" ? t(byEmail ? "doneTextInfoEmail" : "doneTextInfo", { phone: last4 ? ` (···${last4})` : "" })
        : t(byEmail ? "doneTextRentEmail" : "doneTextRent", { phone: last4 ? ` (···${last4})` : "", car: q.f.item.name, dates }))
        + (s.ride === "shuttle" ? t("doneShuttle") : "") + (s.match ? t("doneMatch") : "");
      show("done");
      if (!PREVIEW) countdown(K.resetDone);
    } catch (e) {
      err.textContent = e.message === "rate_limited" ? t("errRate") : e.message === "bad_contact" ? t("errContact") : t("errSend");
    } finally { $("d-send").disabled = false; $("d-send").textContent = t("send"); }
  });

  /* ---------- start over (privacy for the next guest) ---------- */
  let timer = null, idleAt = Date.now();
  let locked = false; // the dealership kiosk is waiting for its passcode
  function clearAll() {
    if (locked) { show(current === "offline" ? "offline" : "lock", true); return; }
    s = fresh(); history = []; rival = "";
    document.querySelectorAll(".desk input, .desk textarea").forEach(el => { if (el.type === "file") el.value = ""; else el.value = ""; });
    document.querySelectorAll("[aria-pressed]").forEach(el => { if (!el.dataset.lang) el.setAttribute("aria-pressed", "false"); });
    ["d-advisor-wrap", "d-pickup-wrap", "d-match-form", "d-proof-preview"].forEach(id => $(id).hidden = true);
    $("d-contact-err").textContent = ""; $("d-match-err").textContent = "";
    setLang(PREVIEW ? lang : "en");
    show("welcome", true); history = [];
  }
  function countdown(n) {
    clearInterval(timer);
    const tick = () => { $("d-reset-note").textContent = t("resetIn", { s: n }); if (n-- <= 0) { clearInterval(timer); clearAll(); } };
    tick(); timer = setInterval(tick, 1000);
  }
  $("d-new").addEventListener("click", () => { clearInterval(timer); clearAll(); });
  ["pointerdown", "keydown", "input"].forEach(ev => document.addEventListener(ev, () => { idleAt = Date.now(); }, { passive: true }));
  setInterval(() => { if (!PREVIEW && current !== "welcome" && current !== "done" && current !== "lock" && Date.now() - idleAt > K.resetIdle * 1000) clearAll(); }, 5000);
  // Prices or kiosk settings changed in staff? A tablet left on all day checks every 5 minutes, and
  // reloads only while it's sitting on the welcome screen with nobody using it.
  setInterval(async () => {
    if (PREVIEW || !site || (current !== "welcome" && current !== "offline") || Date.now() - idleAt < 60000) return;
    try {
      const fresh = await (await fetch("/api/site?for=desk", { cache: "no-store" })).json();
      // Boulder weather changed (rain, snow, wind)? Redo the decorations.
      const wk = x => { const st2 = R.settingsOf(x || {}), w = st2.weatherNow || {}; return [window.Decor ? window.Decor.themeFor(st2) : "", w.kind || "", !!w.windy].join("|"); };
      if (window.Decor && fresh && wk(fresh) !== decorSig) { decorSig = wk(fresh); site.settings.weatherNow = fresh.settings.weatherNow; window.Decor.stop(); window.Decor.start(R.settingsOf(fresh), { kiosk: true }); }
      if (fresh && fresh.version !== site.version && (current === "welcome" || current === "offline") && Date.now() - idleAt >= 60000) location.reload();
    } catch {}
  }, 5 * 60000);

  /* ---------- brochure on your phone ---------- */
  $("d-bro-btn").addEventListener("click", () => {
    const url = `${location.origin}/${slug ? slug + "/" : ""}brochure`;
    const q = window.qrcode(0, "M"); q.addData(url); q.make();
    const n = q.getModuleCount(); let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
    $("d-bro-qr").innerHTML = `<svg viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#0f1f3a"/></svg>`;
    history = ["welcome"]; show("brochure", true);
  });

  /* ---------- language and painting ---------- */
  function setLang(l) {
    lang = l; document.documentElement.lang = l;
    document.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", b.dataset.lang === l));
    paint();
  }
  document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => setLang(b.dataset.lang)));
  function paint() {
    if (!st) return;
    const banner = R.bannerOf(st, lang); $("d-banner").textContent = banner; $("d-banner").hidden = !banner;
    document.querySelectorAll("[data-t]").forEach(el => { el.textContent = t(el.dataset.t); });
    const miles = Number(st.shuttleMiles) || 15, tel = st.directPhone || st.phone;
    const perks = [K.perkMiles && t("perkMiles"), K.perkShuttle && t("perkShuttle", { miles }), K.perkTaxes && t("perkTaxes")].filter(Boolean);
    $("d-perks").innerHTML = perks.map(x => `<li>${R.esc(x)}</li>`).join("");
    $("d-perks").hidden = !K.showPerks || !perks.length;
    // Price notice from Business info (e.g. while switching rental systems), in the screen's language.
    { const n = R.priceNoticeOf(settings(), lang); $("d-welcome-notice").hidden = !n; $("d-welcome-notice").textContent = n; }
    document.querySelector('[data-go="question"]').hidden = !K.showQuestion;
    // Requests switched off in staff → Server: nothing can be sent, so the kiosk only offers a call.
    const off = st.requestsOn === false;
    document.querySelectorAll('[data-screen="welcome"] [data-go]').forEach(b => { if (off) b.hidden = true; });
    if (off) { document.querySelector('[data-screen="welcome"] h1').textContent = t("offTitle"); document.querySelector('[data-screen="welcome"] p').textContent = t("offSub"); }
    $("d-bro-btn").hidden = !K.showBrochure;
    $("d-ride-shuttle-sub").textContent = t("rideShuttleSub", { miles });
    $("d-ride-here").hidden = !atDealer;
    if (atDealer) {
      const sp = R.servicePageOf(site);
      $("d-from-leisure").textContent = fromPrice("") ? t("fromPrice", { price: fromPrice("") }) : "";
      $("d-from-service").textContent = sp && fromPrice(sp) ? t("fromPrice", { price: fromPrice(sp) }) : "";
    }
    for (const id of ["d-call-1", "d-call-2"]) { const a = $(id); a.hidden = !tel || (!K.showCall && st.requestsOn !== false); /* always offer the call when requests are off */ if (tel) { a.href = "tel:" + tel.replace(/[^\d+]/g, ""); a.textContent = "📞 " + t("call", { phone: tel }); } }
    $("d-match-note").textContent = st.priceMatchNote || "";
    if (current === "car") drawCars();
    if (current === "dates") drawDates();
    if (current === "match") { drawRivals(); drawCompare(); }
    if (current === "contact") drawContact();
  }

  /* ---------- look (Website → Kiosk) ---------- */
  /* Rotating welcome photos (Website → Kiosk → Rotate through several photos): two layers that
     cross-fade. Each next photo is downloaded before it's shown, so it never flashes in half-loaded. */
  let slideTimer = 0, slideKey = "";
  function slideshow(urls, secs) {
    const hero = $("d-hero"), key = urls.join("|") + "@" + secs;
    if (key === slideKey) return; slideKey = key;
    clearInterval(slideTimer); hero.querySelectorAll(".d-slide").forEach(x => x.remove());
    if (!urls.length) return;
    const a = document.createElement("div"), b = document.createElement("div");
    a.className = b.className = "d-slide"; a.setAttribute("aria-hidden", "true"); b.setAttribute("aria-hidden", "true");
    hero.prepend(b); hero.prepend(a);
    let i = 0, front = a, back = b;
    front.style.backgroundImage = `url("${urls[0]}")`; front.classList.add("on");
    slideTimer = setInterval(() => {
      const next = urls[(i + 1) % urls.length], img = new Image();
      img.onload = () => { i = (i + 1) % urls.length; back.style.backgroundImage = `url("${next}")`; back.classList.add("on"); front.classList.remove("on"); [front, back] = [back, front]; };
      img.src = next;
    }, Math.max(3, secs) * 1000);
  }
  function applyLook() {
    document.documentElement.classList.toggle("look-toyota", R.settingsOf(site).look !== "classic");
    const design = R.designOf(site, slug);
    const accent = K.accent || design.accent;
    document.documentElement.style.setProperty("--d-brand", accent || "#c8102e");
    const desk = $("desk");
    desk.dataset.layout = K.layout; desk.dataset.theme = K.theme; desk.dataset.size = K.size;
    document.documentElement.dataset.theme = K.theme;
    const content = R.pageContent(site, slug);
    const own = (content && content.photo) || st.heroPhoto;
    const photo = K.photo || own;
    const list = (K.photos || []).map(p => p === "page" ? own : p).filter(Boolean);
    $("d-hero").style.backgroundImage = photo && K.layout !== "none" && list.length < 2 ? `url("${R.photoUrl(photo)}")` : "";
    slideshow(K.layout !== "none" && list.length >= 2 ? list.map(R.photoUrl) : [], K.rotateSecs || 8);
    document.title = `${t("welcomeTitle")} – ${$("d-name").textContent}`;
  }

  /* ---------- preview inside the staff Kiosk editor ---------- */
  // Opened with ?preview=1, the page uses the editor's unsaved settings, never sends anything,
  // never clears itself, and lets the editor jump to any screen.
  const PREVIEW = new URLSearchParams(location.search).get("preview") === "1";
  function readDraft() { try { return JSON.parse(localStorage.getItem("kioskDraft") || "null"); } catch { return null; } }
  if (PREVIEW) {
    addEventListener("storage", e => { if (e.key === "kioskDraft" && site) { const k = readDraft(); if (k) { site.settings.kiosk = k; K = R.kioskOf(site); applyLook(); show(current, true); } } });
    window.deskPreview = {
      show(name) {
        if (!site) return;
        if (name === "welcome") { clearAll(); return; }
        if (name === "brochure") { $("d-bro-btn").click(); return; }
        s.mode = name === "contact-question" ? "question" : "price"; s.want = s.mode === "question" ? "info" : "rent";
        if (!s.item) { const v = view(); const it = (v.sections || []).flatMap(x => x.items || [])[0]; if (it) s.item = it.id; }
        if (name === "done") {
          $("d-done-title").textContent = t("doneRent", { name: "Maria" });
          $("d-done-text").textContent = t("doneTextRent", { phone: " (···0142)", car: "Corolla Cross", dates: "Fri, Dec 12 – Mon, Dec 15" }) + t("doneShuttle");
          $("d-reset-note").textContent = t("resetIn", { s: K.resetDone });
        }
        if (name === "ride") { $("d-pickup-wrap").hidden = true; }
        if (name === "match") { $("d-match-form").hidden = false; }
        show(name === "contact-question" ? "contact" : name, true);
      },
      lang: l => setLang(l),
    };
  }

  R.trackTaps(`kiosk:${slug || "main"}`, { '[data-go="price"]': "price", '[data-go="question"]': "question", "#d-bro-btn": "brochure-qr", '[data-lang="es"]': "spanish" });

  /* ---------- unlock (dealership kiosk passcode) ---------- */
  $("d-lock-form").addEventListener("submit", async e => {
    e.preventDefault();
    const code = $("d-lock-code").value.trim(), err = $("d-lock-err");
    if (!code) { err.textContent = "Enter the passcode."; return; }
    $("d-lock-go").disabled = true; err.textContent = "";
    try {
      const r = await fetch("/api/kiosk/unlock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      if (r.ok) { location.reload(); return; }
      err.textContent = r.status === 429 ? "Too many tries. Wait 15 minutes and try again." : "That passcode isn't right.";
      $("d-lock-code").value = ""; $("d-lock-code").focus();
    } catch { err.textContent = "Couldn't check the passcode. Check the internet connection."; }
    finally { $("d-lock-go").disabled = false; }
  });

  /* ---------- start ---------- */
  fetch("/api/site?for=desk").then(r => r.json()).then(data => {
    site = data; st = R.settingsOf(site);
    document.documentElement.classList.toggle("reserve-only", R.reserveOnly(site, slug)); // no prices on this page's kiosk
    if (window.Decor && !PREVIEW) { window.Decor.start(st, { kiosk: true }); const w = st.weatherNow || {}; decorSig = [window.Decor.themeFor(st), w.kind || "", !!w.windy].join("|"); } // holiday decorations and live weather (no "hide" button on the kiosk)
    if (PREVIEW) { const k = readDraft(); if (k) site.settings.kiosk = k; }
    K = R.kioskOf(site);
    const p = R.partnerOf(site, slug);
    $("d-name").textContent = p ? p.label : (st.businessName || "Rentals");
    $("d-sub").textContent = p ? `with ${st.businessName || "Corwin Toyota"}` : (st.address ? st.address.split("\n")[0] : "");
    if (p && p.logo) { $("d-logo").src = `/logos/${p.logo}`; $("d-logo").hidden = false; $("d-mark").hidden = true; }
    else $("d-mark").textContent = ($("d-name").textContent.match(/\b\w/g) || ["R"]).slice(0, 2).join("").toUpperCase();
    // Dealership kiosk in the Toyota look: the real Corwin Toyota Boulder logo and Rent a Toyota mark.
    const logos = !p && st.look !== "classic" && /corwin/i.test(st.businessName || "");
    document.documentElement.classList.toggle("d-logos", logos);
    if (logos && !$("d-brandlogo")) $("d-name").insertAdjacentHTML("beforebegin", `<img id="d-brandlogo" class="d-brandlogo" src="/img/brand/corwin-toyota-boulder.png" alt="${R.esc(st.businessName)}">`);
    // A partner business's kiosk: their logo (or name), a red slash, then Corwin Toyota Boulder's logo.
    const coBrand = !!p && p.kind === "location" && st.look !== "classic" && /corwin/i.test(st.businessName || "");
    document.documentElement.classList.toggle("d-cobrand", coBrand);
    if (coBrand && !$("d-co-us")) $("d-name").parentElement.insertAdjacentHTML("afterend", `<span class="d-co-slash" aria-hidden="true"></span><img id="d-co-us" class="d-co-us" src="/img/brand/corwin-toyota-boulder.png" alt="${R.esc(st.businessName)}">`);
    document.documentElement.classList.toggle("d-cobrand-logo", coBrand && !!p.logo);
    applyLook();
    // Website switched off in staff → Server: customers get a "call us" screen (staff still see the kiosk).
    if (st.visitorSiteOn === false && !PREVIEW) {
      fetch("/api/me").then(r => {
        if (r.ok) return;
        $("d-off-title").textContent = st.businessName || "Rentals";
        $("d-off-text").textContent = st.offlineMessage || "Our rental prices page is being updated. Please call us for a quote.";
        const tel = st.directPhone || st.phone;
        if (tel) { $("d-off-call").href = "tel:" + tel.replace(/[^\d+]/g, ""); $("d-off-call").textContent = "📞 " + tel; $("d-off-call").hidden = false; }
        document.querySelector(".d-lang").hidden = true; locked = true; show("offline", true);
      }).catch(() => {});
    }
    // Dealership kiosk with a passcode set, on a tablet that hasn't been unlocked yet.
    if (data.kioskLocked && atDealer) { locked = true; document.querySelector(".d-lang").hidden = true; show("lock", true); return; }
    show("welcome", true);
    if (PREVIEW) parent.postMessage({ deskReady: true }, location.origin);
  }).catch(() => { document.body.innerHTML = "<p style='padding:24px;font:18px system-ui'>Couldn't load. Please call us.</p>"; });
})();
