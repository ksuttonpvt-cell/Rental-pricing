(function () {
  const R = window.Rates;
  const $ = id => document.getElementById(id);
  let site = null;
  // (Spanish pages live under /es: /es/hotels is the hotels page in Spanish.)
  const slug = location.pathname.replace(/^\/es(?=\/|$)/i, "").replace(/^\/+|\/+$/g, "").toLowerCase();
  // Keep the anonymous marketing labels for this arrival, then remove them from the address bar
  // so a link copied from the page doesn't accidentally inherit its original attribution.
  let arrival = { src: "", campaign: "", post: "" };
  try {
    arrival = R.arrivalTags(location.href);
    if (arrival.changed) history.replaceState(history.state, "", arrival.cleanPath);
  } catch {}

  const PREVIEW_PAGE = new URLSearchParams(location.search).get("preview") === "1";
  /* Estimate: one vehicle and one rental length. The vehicle button opens a window comparing every
     vehicle on this page for the same days. "builder" keeps the calls the rest of the page makes. */
  let lastRows = [];
  const DAY = 86400000;
  const todayIso = () => { const t = new Date(); return R.isoDate(new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()))); };
  const addIso = (iso, n) => R.isoDate(new Date(R.parseDate(iso).getTime() + n * DAY));
  const QUICK = [[1, "1 day"], [2, "2 days"], [3, "3 days"], [7, "1 week"], [14, "2 weeks"], [21, "3 weeks"]];
  // promoSel: the special the visitor picked (undefined = the best one for their days, "" = none);
  // groupSel: their group discount (military, students...), "" = none.
  const est = { view: null, itemId: "", mode: "days", days: 3, start: "", end: "", startTime: "", endTime: "", model: "", clamped: false, promoSel: undefined, groupSel: "" };
  const estDays = () => est.mode === "dates" ? R.daysBetween(est.start, est.end) : R.cleanDays(est.days);
  // With dates picked, date pricing (holidays) applies from the pick-up day.
  const estStart = () => est.mode === "dates" ? est.start : R.daysStart(); // by days: from tomorrow
  const priceOf = (item, days) => R.priceFor(item, days, R.settingsOf(est.view), undefined, estStart(), chosenFor(item, days));
  /* Specials (Staff → Specials): on for a while, then gone by themselves. Visitors pick which special
     or group discount they want (one per rental unless discountStack); a package is for exactly its
     length. Anyone who sends a request while a special is showing gets its price. */
  const promosLive = () => !!site && !PREVIEW_PAGE;
  const fitsFor = item => promosLive() ? R.promosFit(site, slug, item) : [];
  const groupsLive = () => promosLive() ? R.groupsOf(site.settings) : [];
  const stackOk = () => !!(site && site.settings.discountStack);
  function chosenFor(item, days) {
    if (!promosLive()) return [];
    let p = est.promoSel === undefined ? R.promoFor(site, slug, item, new Date(), days) : fitsFor(item).find(x => x.id === est.promoSel) || null;
    if (p && !R.promoApplies(p, days)) p = null;
    const g = groupsLive().find(x => x.id === est.groupSel) || null;
    if (p && g && !stackOk()) p = null;
    return [p, R.groupDisc(g)].filter(Boolean);
  }
  // Best rate special for a vehicle card (packages show as words, not a crossed-out day rate).
  const promoOf = item => promosLive() ? R.promoFor(site, slug, item) : null;
  const isEs = () => window.SiteLang === "es";
  const promoName = p => isEs() && p.nameEs ? p.nameEs : p.name;
  const promoText = p => isEs() && p.textEs ? p.textEs : p.text;
  const promoEnds = p => R.promoEnds(p, isEs() ? "es" : "en") || (isEs() ? "Por tiempo limitado" : "Limited time");
  /* Models on a vehicle card (Staff → Fleet → How many you own): what you get, and how many are free today. */
  const AVAIL_NOTE = () => isEs() ? "La disponibilidad puede no estar al día: un vehículo puede aparecer disponible y ya estar rentado antes de que se actualice nuestra lista. El vehículo se aparta solo cuando confirmamos su renta." : "Availability may not be up to date: a vehicle can show as available but already be out, before our list catches up. A vehicle is only held for you once we confirm your rental.";
  const specLine = m => [m.seats ? (isEs() ? `${m.seats} asientos` : `${m.seats} seats`) : "", m.drive, m.fuel].filter(Boolean).join(" · ");
  function availWord(left) {
    if (left === null || left === undefined) return "";
    return left <= 0 ? `<span class="m-av none">${isEs() ? "Sin disponibilidad" : "None available"}</span>` : `<span class="m-av ok">${left} ${isEs() ? (left === 1 ? "disponible" : "disponibles") : "available"}</span>`;
  }
  function modelsHtml(st, it) {
    const list = R.modelsOf(st, it.name, it.detail || ""); if (!list.length) return "";
    const today = R.storeNow().iso, show = !PREVIEW_PAGE && st.autoFull !== false;
    return `<div class="vcard-mlist"><p class="vcard-mh">${list.some(m => Number(m.n) > 0) ? (isEs() ? "Modelos en este grupo (hoy)" : "Models in this group (today)") : (isEs() ? "Modelos en este grupo" : "Models in this group")}</p>${list.map(m => {
      const left = show ? R.modelFree(st, it.name, m.name, today, 1) : null;
      return `<button type="button" class="m-chip" data-item="${R.esc(it.id)}" data-model-pick="${R.esc(m.name)}" data-no-tr><b>${R.esc(m.name)}</b><small>${R.esc(specLine(m))}${m.note ? ` · ${R.esc(m.note)}` : ""}</small>${availWord(left)}</button>`;
    }).join("")}</div>`;
  }
  function estRows() {
    if (!est.view) return [];
    const f = R.findItem(est.view, est.itemId); if (!f) return [];
    const days = estDays();
    const ml = R.modelsOf(R.settingsOf(est.view), f.item.name, f.item.detail || ""), model = ml.some(m => m.name === est.model) ? est.model : "";
    return [{ n: 1, id: "est", item: f.item, section: f.section, model, days, mode: est.mode, start: est.start, end: est.end, ...(est.mode === "dates" ? { startTime: est.startTime, endTime: est.endTime } : {}), p: priceOf(f.item, days) }];
  }
  /* "Specials and discounts" in the estimate: the visitor picks one (or a special plus a group discount
     when Staff allows both). Picking a package sets the rental to its length. */
  function drawDeals(r) {
    const box = $("est-deals"); if (!box) return;
    const fits = fitsFor(r.item), groups = groupsLive(), es = isEs();
    box.hidden = !fits.length && !groups.length; if (box.hidden) { box.innerHTML = ""; return; }
    const curG = r.p.group || "", curP = r.p.promo || (fits.some(x => x.id === est.promoSel) ? est.promoSel : "");
    const pRow = p => { const ok = R.promoApplies(p, r.days);
      return `<label class="deal${ok ? "" : " deal-off"}"><input type="radio" name="${stackOk() ? "est-sp" : "est-deal"}" value="p:${R.esc(p.id)}" ${curP === p.id ? "checked" : ""}>
        <span><b>${R.esc(promoName(p))}</b> · ${R.esc(R.promoDeal(p, es ? "es" : "en"))}${p.kind === "package" ? (es ? " (tarifa, antes de impuestos y cargos)" : " (rate, before taxes and fees)") : ""}
        <small><span data-ends="${R.esc(p.id)}">${R.esc(promoEnds(p))}</span>${ok ? "" : ` · ${es ? `solo para ${p.days} días exactos` : `only for exactly ${R.plural(Number(p.days), "day")}`}`}</small></span></label>`; };
    const gRow = g => `<label class="deal"><input type="radio" name="${stackOk() ? "est-gp" : "est-deal"}" value="g:${R.esc(g.id)}" ${curG === g.id ? "checked" : ""}>
        <span><b>${R.esc((es && g.nameEs) || g.name)}</b> · ${es ? `${g.pct}% de descuento en la tarifa` : `${g.pct}% off the rate`}${g.idNote ? `<small>${R.esc((es && g.idNoteEs) || g.idNote)}</small>` : ""}</span></label>`;
    // "None" = no special or group discount; when date pricing is a discount right now, that's what they get.
    const sd = R.seasonOn(R.settingsOf(est.view), est.mode === "dates" ? est.start : R.daysStart()), sdOn = sd && Number(sd.pct) < 0;
    const none = (name, checked) => `<label class="deal"><input type="radio" name="${name}" value="" ${checked ? "checked" : ""}><span>${sdOn ? `<b>${es ? "Solo" : "Just the"} ${R.esc(sd.name || (es ? "descuento de temporada" : "date discount"))}</b> · ${-Number(sd.pct)}% ${es ? "de descuento" : "off"}<small>${es ? "No se combina con los demás descuentos." : "Doesn't combine with the other discounts."}</small>` : (es ? "Ninguno" : "None")}</span></label>`;
    box.innerHTML = stackOk()
      ? (fits.length ? `<p class="deals-h">${es ? "Especiales" : "Specials"}</p>${fits.map(pRow).join("")}${none("est-sp", !curP)}` : "")
        + (groups.length ? `<p class="deals-h">${es ? "Descuentos" : "Discounts"}</p>${groups.map(gRow).join("")}${none("est-gp", !curG)}` : "")
      : `<p class="deals-h">${es ? "Especiales y descuentos (elija uno)" : "Specials and discounts (pick one)"}</p>${fits.map(pRow).join("")}${groups.map(gRow).join("")}${none("est-deal", !curP && !curG)}`;
  }
  function pickDeal(v, field) {
    const [kind, id] = v ? [v.slice(0, 1), v.slice(2)] : ["", ""];
    if (field === "est-sp" || (field === "est-deal" && (kind === "p" || !kind))) est.promoSel = kind === "p" ? id : "";
    if (field === "est-gp" || (field === "est-deal" && (kind === "g" || !kind))) est.groupSel = kind === "g" ? id : "";
    if (field === "est-deal") { if (kind === "p") est.groupSel = ""; if (kind === "g") est.promoSel = ""; }
    const f = kind === "p" && R.findItem(est.view, est.itemId), p = f && fitsFor(f.item).find(x => x.id === id);
    if (p && p.kind === "package") { const n = Number(p.days); if (est.mode === "dates") est.end = addIso(est.start, n); else est.days = n; }
    estRender();
  }
  function estRender() {
    const rows = estRows(); lastRows = rows;
    const r = rows[0];
    try { if (!$("req-form").hidden) needDate(); } catch {} // (switching days/dates with the form open)
    // A pick-up date on a day the store is closed: say so next to the dates.
    { const why = est.view && est.mode === "dates" && est.start ? R.closedOn(R.settingsOf(est.view), est.start) : "";
      $("est-closed").hidden = !why; if (why) $("est-closed").textContent = closedMsg(est.start); }
    // Every one of this vehicle is already reserved on one of their days (Calendar in staff).
    { const f = est.view && est.mode === "dates" ? R.findItem(est.view, est.itemId) : null, day = f ? R.fullFor(R.settingsOf(site), f.item, est.start, est.end) : "";
      const st2 = R.settingsOf(site), counted = f && R.dayStatus(st2, f.item, est.start);
      let lastDay = ""; if (counted && !day) for (let d = est.start; d < (est.end > est.start ? est.end : R.addDaysIso(est.start, 1)); d = R.addDaysIso(d, 1)) if (R.dayStatus(st2, f.item, d) === "last") { lastDay = d; break; }
      drawDeals(r);
      { const p = r.p.promo && fitsFor(r.item).find(x => x.id === r.p.promo), g = r.p.group && groupsLive().find(x => x.id === r.p.group);
        $("est-promo").hidden = !(p || g);
        if (p || g) $("est-promo").innerHTML = `${isEs() ? "Ahorra" : "You save"} <b>${R.fmt(r.p.saved)}</b>${isEs() ? " en la tarifa" : " on the rate"}.`
          + (p ? ` <span data-ends="${R.esc(p.id)}">${R.esc(promoEnds(p))}</span>. ${isEs() ? "Envíe su solicitud antes de que termine para mantener este precio." : "Send your request before it ends to keep this price."}` : "")
          + (g ? ` ${R.esc((isEs() && g.idNoteEs) || g.idNote || (isEs() ? "Muestre su identificación al recoger." : "Show your ID at pickup."))}` : ""); }
      $("est-full").hidden = !counted;
      $("est-full").classList.toggle("est-ok", !!counted && !day && !lastDay);
      if (day) $("est-full").textContent = `All our ${f.item.name} are reserved on ${shortDate(day)}. You can still send a request and we'll check, or try other dates.`;
      else if (lastDay) $("est-full").textContent = `Only one left on ${shortDate(lastDay)}. Send your request soon.`;
      else if (counted) $("est-full").textContent = "Good news: it's available for your dates."; }
    // Holiday/busy-week pricing is by date: tell people pricing by number of days.
    { const up = est.view ? R.upcomingSeasons(R.settingsOf(est.view)) : [];
      const fmtD = iso => R.parseDate(iso).toLocaleDateString(window.SiteLang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" });
      $("est-season").hidden = !(up.length && est.mode === "days");
      const onNow = R.seasonOn(R.settingsOf(est.view));
      $("est-season").innerHTML = up.slice(0, 2).map(s => `<span data-no-tr>${R.esc(s.name || (s.pct > 0 ? "Holiday pricing" : "Special dates"))}, ${R.esc(fmtD(s.from))}–${R.esc(fmtD(s.to))}: ${s.pct > 0 ? "+" : ""}${Number(s.pct)}%.</span> `).join("")
        + (onNow ? `<span>Included for a pick-up tomorrow. Pick your dates for the exact price.</span>` : `<span>Pick your dates for the exact price.</span>`); }
    $("est-quick").innerHTML = QUICK.map(([n, l]) => `<button type="button" data-days="${n}" aria-pressed="${est.mode === "days" && R.cleanDays(est.days) === n}">${l}</button>`).join("");
    $("est-mode").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === est.mode)));
    $("est-days-wrap").hidden = est.mode !== "days"; $("est-dates-wrap").hidden = est.mode !== "dates";
    if (document.activeElement !== $("est-days")) $("est-days").value = String(R.cleanDays(est.days));
    $("est-start").value = est.start; $("est-end").value = est.end; $("est-start").min = todayIso();
    fillTimes($("est-stime"), est.start, "startTime"); fillTimes($("est-etime"), est.end, "endTime");
    const asked = est.mode === "dates" ? Math.round((R.parseDate(est.end) - R.parseDate(est.start)) / DAY) : Math.round(Number(est.days));
    $("est-note").hidden = !(asked > R.MAX_DAYS || est.clamped);
    $("est-note").textContent = est.clamped ? `Rentals are ${R.MAX_DAYS} days at most, so we moved the return date to fit.` : `Rentals must be shorter than 30 days, so this is priced for ${R.MAX_DAYS}.`;
    if (!r) { $("est-veh-name").textContent = "Pick a vehicle"; $("q-total").textContent = "–"; return; }
    const st = R.settingsOf(est.view), daily = R.rates(r.item, st).daily;
    $("est-veh-name").textContent = r.item.name;
    $("est-veh-sub").textContent = [r.item.detail, R.reserveOnly(site, slug) ? "" : `${R.fmt(daily)}/day`].filter(Boolean).join(" · ");
    $("q-total-label").textContent = `Your total · ${R.lenName(r.days)}`;
    $("q-total").textContent = R.fmt(r.p.total);
    $("q-sub").textContent = `${R.fmt(R.round2(r.p.total / r.days))}/day ${R.hasFees(st) ? "with taxes and fees" : ""} · No mileage fee`;
    $("q-summary").innerHTML = [...r.p.lines, ...r.p.feeLines].map(([l, a]) => `<li><span>${R.esc(l)}</span><span>${R.fmt(a)}</span></li>`).join("")
      + `<li class="combined"><span>Total</span><span class="amt">${R.fmt(r.p.total)}</span></li>`;
    renderCompare();
    if ($("veh-dlg").open) renderVehList();
  }
  const builder = {
    // Event pages open priced for the event dates (once; visitors can change them).
    setEvent(ev) {
      if (!ev || est.eventSet) return; est.eventSet = true;
      const first = ev.from > todayIso() ? ev.from : todayIso();
      if (ev.to > first) { est.mode = "dates"; est.start = first; est.end = ev.to; }
    },
    setSite(v) {
      est.view = v;
      if (!est.start) { est.start = addIso(todayIso(), 1); est.end = addIso(est.start, 3); }
      const st = R.settingsOf(v), items = R.allItems(v), open = items.filter(x => !R.isBookedUp(st, x.item, estStart()));
      const cur = R.findItem(v, est.itemId);
      if ((!cur || R.isBookedUp(st, cur.item, estStart())) && items.length) est.itemId = (open[0] || items[0]).item.id;
      estRender();
    },
    rows: estRows,
    quote(id) { est.itemId = id; estRender(); },
    quoteDates(id, start, end) { est.itemId = id; if (start && end && end > start) { est.mode = "dates"; est.start = start; est.end = end; fixDates(); } estRender(); },
  };
  $("est-deals").addEventListener("change", e => { if (e.target.type === "radio") pickDeal(e.target.value, e.target.name); });
  $("est-mode").addEventListener("click", e => { const b = e.target.closest("[data-mode]"); if (!b) return; if (b.dataset.mode === "dates" && est.mode === "days") { est.end = addIso(est.start, R.cleanDays(est.days)); } if (b.dataset.mode === "days" && est.mode === "dates") est.days = R.daysBetween(est.start, est.end); est.mode = b.dataset.mode; estRender(); });
  $("est-quick").addEventListener("click", e => { const b = e.target.closest("[data-days]"); if (!b) return; est.mode = "days"; est.days = Number(b.dataset.days); estRender(); });
  $("est-minus").addEventListener("click", () => { est.days = Math.max(1, R.cleanDays(est.days) - 1); estRender(); });
  $("est-plus").addEventListener("click", () => { est.days = Math.min(R.MAX_DAYS, R.cleanDays(est.days) + 1); estRender(); });
  $("est-days").addEventListener("input", () => { const n = Number($("est-days").value); if (n > 0) { est.days = n; estRender(); } });
  // Pick-up today or later, return after pick-up, and at most MAX_DAYS days.
  function fixDates() {
    est.clamped = false;
    if (!est.start || est.start < todayIso()) est.start = todayIso();
    if (!est.end || est.end <= est.start) est.end = addIso(est.start, 1);
    // (daysBetween already caps at MAX_DAYS, so count the raw days here.)
    if (Math.round((R.parseDate(est.end) - R.parseDate(est.start)) / DAY) > R.MAX_DAYS) { est.end = addIso(est.start, R.MAX_DAYS); est.clamped = true; }
  }
  // Pick-up / return time: optional, half hours while we're open that day ("Any time" = not sure yet).
  function fillTimes(sel, iso, key) {
    if (!sel || !est.view) return;
    const slots = R.timeSlots(R.settingsOf(est.view), iso);
    if (est[key] && !slots.includes(est[key])) est[key] = "";
    const es = window.SiteLang === "es";
    sel.innerHTML = `<option value="">${slots.length ? (es ? "Cualquier hora" : "Any time") : (es ? "Cerrado ese día" : "Closed that day")}</option>` + slots.map(t => `<option value="${t}"${t === est[key] ? " selected" : ""}>${R.timeName(t)}</option>`).join("");
  }
  [["est-stime", "startTime"], ["est-etime", "endTime"]].forEach(([id, key]) => $(id).addEventListener("change", () => { est[key] = $(id).value; }));
  ["est-start", "est-end"].forEach(id => $(id).addEventListener("change", () => {
    if ($("est-start").value === est.start && $("est-end").value === est.end) return; // nothing changed (keeps the note)
    est.start = $("est-start").value || est.start; est.end = $("est-end").value || est.end;
    fixDates(); estRender();
  }));
  // Days box: show the number we're actually pricing once they leave the box (0, -5, 2.5 or blank).
  $("est-days").addEventListener("change", () => { est.days = R.cleanDays($("est-days").value || est.days); $("est-days").value = String(est.days); estRender(); });

  /* Vehicle window: every vehicle on this page, priced for the same days, with taxes and fees. */
  function renderVehList() {
    const days = estDays(), st = R.settingsOf(est.view);
    $("veh-dlg-sub").textContent = `Same ${R.lenName(days)} for each one${R.hasFees(st) ? ", with taxes and fees" : ""}. Tap one to pick it.`;
    const secs = (est.view.sections || []).filter(s => (s.items || []).length);
    $("veh-list").innerHTML = secs.map(sec => `${secs.length > 1 ? `<div class="veh-group">${R.esc(sec.title)}</div>` : ""}` + sec.items.map(it => {
      const p = priceOf(it, days), on = it.id === est.itemId, ph = R.itemPhoto(it), booked = R.isBookedUp(st, it, estStart());
      if (booked) return `<div class="veh-row booked" aria-disabled="true">
        ${ph ? `<img src="${R.esc(ph)}" alt="">` : `<span class="veh-ph" aria-hidden="true"></span>`}
        <span class="veh-name"><b>${R.esc(it.name)}</b>${it.detail ? `<small>${R.esc(it.detail)}</small>` : ""}</span>
        <span class="veh-price"><small class="booked-tag">${R.bookedUntil(st, it) ? `Available <span data-no-tr>${R.esc(shortDate(R.bookedUntil(st, it)))}</span>` : "Booked up right now"}</small></span><span class="veh-check" aria-hidden="true"></span></div>`;
      return `<button type="button" class="veh-row${on ? " on" : ""}" role="option" aria-selected="${on}" data-pick="${R.esc(it.id)}">
        ${ph ? `<img src="${R.esc(ph)}" alt="">` : `<span class="veh-ph" aria-hidden="true"></span>`}
        <span class="veh-name"><b>${R.esc(it.name)}</b>${sec.kind === "special" ? ` <em class="veh-tag">Special</em>` : ""}${it.detail ? `<small>${R.esc(it.detail)}</small>` : ""}</span>
        <span class="veh-price money"><b>${R.fmt(p.total)}</b><small>${R.fmt(R.round2(p.total / days))}/day</small></span>
        <span class="veh-check" aria-hidden="true">${on ? "✓" : ""}</span></button>`;
    }).join("")).join("");
  }
  $("est-veh").addEventListener("click", () => { if (!est.view) return; renderVehList(); $("veh-dlg").showModal(); const on = $("veh-list").querySelector(".on"); if (on) on.focus(); });
  $("veh-dlg-close").addEventListener("click", () => $("veh-dlg").close());
  $("veh-dlg").addEventListener("click", e => { if (e.target === $("veh-dlg")) $("veh-dlg").close(); });
  $("veh-list").addEventListener("click", e => { const b = e.target.closest("[data-pick]"); if (!b) return; est.itemId = b.dataset.pick; $("veh-dlg").close(); estRender(); $("est-veh").focus(); });

  let photoFor = it => R.itemPhoto(it);
  /* Page look from the design editor: accent color, photo side, background photo, price-row photos. */
  function applyLook(d) {
    const root = document.documentElement.style;
    if (/^#[0-9a-f]{6}$/i.test(d.accent || "")) {
      const n = parseInt(d.accent.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
      root.setProperty("--accent", d.accent);
      root.setProperty("--accent-ink", lum > 0.6 ? "#111" : "#fff");
      root.setProperty("--accent-soft", `color-mix(in srgb, ${d.accent} 14%, var(--bg))`);
    }
    $("hero").classList.toggle("side-left", d.photoSide === "left");
    const bg = R.bgUrl(d);
    $("page-bg").hidden = !bg;
    if (bg) {
      $("page-bg").style.backgroundImage = `url("${bg}")`;
      $("page-bg-fade").style.opacity = String(Math.min(1, Math.max(0, (Number(d.bgFade) || 0) / 100)));
    }
    photoFor = it => d.rowPhotos === false ? "" : R.itemPhoto(it);
  }

  /* "Who's renting?" tiles on the main page: one per partner category, with its starting price. */
  const ICONS = {
    shop: '<path d="M14 7l3-3 3 3-3 3M17 4v7M4 20l8-8"/>',
    hotel: '<path d="M3 20h18M5 20V8l7-4 7 4v12M9 20v-5h6v5"/>',
    travel: '<path d="M2 16l20-8-6 12-3-5-5-2"/>',
    service: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    other: '<circle cx="12" cy="12" r="8"/><path d="M8 12h8M12 8v8"/>',
    mountain: '<path d="M3 20l6-11 4 7 2-3 6 7z"/><path d="M8 11l1.5 1.5L11 11"/>',
  };
  const iconFor = c => /ski|mountain/i.test(c.slug + c.label) ? "mountain" : /body|repair|collision|shop/i.test(c.slug + c.label) ? "shop" : /hotel|guest|stay/i.test(c.slug + c.label) ? "hotel" : /travel|agen|business/i.test(c.slug + c.label) ? "travel" : /service|loaner/i.test(c.slug + c.label) ? "service" : "other";
  // Starter on the main page: "What brings you in?" Hotel guests and shop customers pick their
  // hotel or shop and go to its own page, so they see its prices (a special deal if it has one)
  // and their request counts for that partner. A trip goes straight to the regular prices.
  const fromPrice = (slug, st) => {
    const d = R.allItems(R.pageView(site, slug)).map(x => R.rates(x.item, R.settingsOf(R.pageView(site, slug))).daily).filter(n => n > 0);
    return d.length ? Math.min(...d) : 0;
  };
  const svg = k => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
  function starterGroups() {
    const cats = (site.partners || []).filter(c => c.slug && c.label);
    const svc = R.servicePageOf(site);
    const live = l => l.slug && l.active !== false;
    const hotels = cats.filter(c => iconFor(c) === "hotel");
    const shops = cats.filter(c => c.slug !== svc && iconFor(c) === "shop");
    const others = cats.filter(c => !hotels.includes(c) && !shops.includes(c) && c.slug !== svc && R.groupOf(c) === "leisure");
    const business = (c, l) => ({ slug: l.slug, name: l.name, logo: l.logo, own: !!l.useOwnPrices, cat: c });
    return {
      hotels: { cats: hotels, list: hotels.flatMap(c => (c.locations || []).filter(live).map(l => business(c, l))) },
      shops: { cats: shops, list: shops.flatMap(c => (c.locations || []).filter(live).map(l => business(c, l))) },
      svc, others,
    };
  }
  function renderWho(st) {
    const g = starterGroups();
    // Two sides with a wall between them: renting from us, or here for something else (shop, service).
    const rent = [{ id: "trip", ico: "travel", label: "A trip or visit", sub: "Explore Colorado: cars, SUVs, trucks" }];
    if (g.hotels.cats.length) rent.push({ id: "hotel", ico: "hotel", label: "Staying at a hotel", sub: "Your hotel's guest prices" });
    const other = [];
    if (g.shops.cats.length) other.push({ id: "shop", ico: "shop", label: "My car is in the shop", sub: "Body shop or repair shop prices" });
    if (g.svc) other.push({ id: "service", ico: "service", label: "Service at Corwin", sub: "A rental while we service your car", href: `/${g.svc}` });
    // Trips (ski, festivals...) go with renting; agents and businesses with "something else".
    g.others.forEach(c => (/agent|business|corporate|insur/i.test(c.slug + " " + c.label) ? other : rent).push({ id: "cat-" + c.slug, ico: iconFor(c), label: c.label, sub: "", href: `/${c.slug}` }));
    const box = o => { const inner = `<span class="sbox-ico">${svg(o.ico)}</span><span class="sbox-txt"><b>${R.esc(o.label)}</b>${o.sub ? `<small>${R.esc(o.sub)}</small>` : ""}</span><span class="sbox-go" aria-hidden="true">→</span>`;
      return o.href ? `<a class="starter-opt sbox" href="${R.esc(o.href)}">${inner}</a>` : `<button type="button" class="starter-opt sbox" data-start="${o.id}" aria-expanded="false">${inner}</button>`; };
    const side = (cls, title, list) => `<div class="split-side ${cls}"><p class="split-h">${title}</p><div class="split-boxes">${list.map(box).join("")}</div></div>`;
    $("starter-opts").innerHTML = other.length
      ? `<div class="split">${side("rent", "I'm here to rent a Toyota", rent)}
          <div class="split-wall" aria-hidden="true"><span class="wall-arrow l">←</span><span class="wall-line"></span><span class="wall-arrow r">→</span></div>
          ${side("else", "I'm here for something else", other)}</div>`
      : `<div class="split one">${side("rent", "I'm here to rent a Toyota", rent)}</div>`;
    $("starter").hidden = false;
    $("who").hidden = true;
    // First visit to the main page: only the "where are you coming from" choice shows; prices come
    // after they pick. Skipped when they come back in the same visit, or a link points into the page.
    let seen = false; try { seen = sessionStorage.getItem("rt_prices") === "1"; } catch {}
    if (!seen && !location.hash && new URLSearchParams(location.search).get("preview") !== "1") document.documentElement.classList.add("gate");
  }
  function openPrices(to) {
    step("prices");
    try { sessionStorage.setItem("rt_prices", "1"); } catch {}
    if (!document.documentElement.classList.contains("gate")) return false;
    document.documentElement.classList.remove("gate");
    const t = $(to || "sections"); if (t) setTimeout(() => t.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
    return true;
  }
  // "Get a price", "Compare" and other links into the page open the prices first.
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"], #starter-skip'); if (!a || !document.documentElement.classList.contains("gate")) return;
    const id = a.id === "starter-skip" ? "sections" : a.getAttribute("href").slice(1);
    if (id === "top" || id === "hero") return;
    e.preventDefault(); openPrices(id);
  });
  function showPicker(kind) {
    const g = starterGroups(), st = R.settingsOf(site);
    document.querySelectorAll("[data-start]").forEach(b => b.setAttribute("aria-expanded", String(b.dataset.start === kind)));
    if (kind === "trip") { $("who").hidden = true; if (!openPrices("sections")) { const t = $("sections"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); } if (window.Flow) setTimeout(() => window.Flow.open({}), 450); return; }
    const grp = kind === "hotel" ? g.hotels : g.shops;
    $("who-h").textContent = kind === "hotel" ? "Which hotel are you staying at?" : "Which shop has your car?";
    $("who-p").textContent = kind === "hotel" ? "Pick your hotel to see your prices. Some hotels have a special rate for their guests." : "Pick your body shop or repair shop to see your partner prices.";
    const card = (href, name, sub, from, logo, special) => `<a class="who-tile" href="${R.esc(href)}">
        ${logo ? `<img class="who-logo" src="/logos/${R.esc(logo)}" alt="">` : `<span class="who-ico">${svg(kind === "hotel" ? "hotel" : "shop")}</span>`}
        <b>${R.esc(name)}</b>${special ? `<span class="who-deal">Special rate</span>` : ""}
        ${sub ? `<span class="who-sub">${R.esc(sub)}</span>` : ""}
        ${from ? `<span class="who-from money">From ${R.fmt(from)}/day</span>` : ""}</a>`;
    const tiles = grp.list.map(b => card(`/${b.slug}`, b.name, b.cat.label, fromPrice(b.slug, st), b.logo, b.own && fromPrice(b.slug, st) < fromPrice(b.cat.slug, st)));
    // Not on the list: the general page for that kind (hotel guests, body shop, repair shop).
    grp.cats.forEach(c => tiles.push(card(`/${c.slug}`, grp.list.length ? `My ${kind === "hotel" ? "hotel" : c.label.toLowerCase()} isn't listed` : c.label, grp.list.length ? `${c.label} prices` : "", fromPrice(c.slug, st), "", false)));
    $("who-grid").innerHTML = tiles.join("");
    $("who").hidden = false;
    $("who").scrollIntoView({ behavior: "smooth", block: "start" });
    $("who").focus({ preventScroll: true });
  }
  document.addEventListener("click", e => { const b = e.target.closest("[data-start]"); if (b) showPicker(b.dataset.start); });

  /* "What you need" cards and the questions list (both from Business info). */
  function renderNeedsAndFaq(st) {
    const rv = R.reviewsOf(st);
    $("reviews").innerHTML = rv.map(r => `<figure class="review"><span class="review-stars" aria-hidden="true">★★★★★</span><blockquote data-no-tr>“${R.esc(r.text)}”</blockquote>${r.who ? `<figcaption data-no-tr>${R.esc(r.who)}</figcaption>` : ""}</figure>`).join("");
    $("reviews-sec").hidden = !rv.length;
    const needs = R.needCards(st);
    $("needs").innerHTML = needs.map(n => `<div class="need"><b>${R.esc(n.title)}</b>${n.text ? `<span>${R.esc(n.text)}</span>` : ""}</div>`).join("");
    $("needs-sec").hidden = !needs.length;
    const qa = R.faqItems(st);
    $("faq").innerHTML = qa.map(([q, a, link]) => `<details><summary>${R.esc(q)}</summary>${Array.isArray(a) ? `<ul>${a.map(x => typeof x === "object" ? `<li><b>${R.esc(x.b)}</b>${x.t ? ` <span>${R.esc(x.t)}</span>` : ""}</li>` : `<li>${R.esc(x)}</li>`).join("")}</ul>` : `<p>${R.esc(a)}</p>`}${link ? `<p><a href="${R.esc(link.href)}" target="_blank" rel="noopener">${R.esc(link.label)}</a></p>` : ""}</details>`).join("");
  }

  // A vehicle that's booked up: a label and a call button instead of "Price this".
  /* Availability for the next 2 weeks on a vehicle card (only vehicles counted in the staff Calendar):
     open, one left, booked, or closed. Built from dates only. */
  function availStrip(st, it, event) {
    const today = R.storeNow().iso; if (!R.dayStatus(st, it, today)) return "";
    const es = window.SiteLang === "es", word = { open: es ? "Disponible" : "Available", last: es ? "Queda 1" : "1 left", full: es ? "Reservado" : "Booked", closed: es ? "Cerrado" : "Closed" };
    // An event page shows the 2 weeks starting on the event's first day (or today, once it has started).
    const first = event && event.from > today ? event.from : today;
    const days = Array.from({ length: 14 }, (_, i) => R.addDaysIso(first, i));
    const md = iso => R.parseDate(iso).toLocaleDateString(es ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const head = first === today ? (es ? "Próximas 2 semanas" : "Next 2 weeks") : `${md(days[0])} – ${md(days[13])}`;
    return `<div class="avail" data-no-tr><span class="avail-h">${R.esc(head)}</span><div class="avail-days">${days.map(d => {
      const x = R.parseDate(d), closed = R.closedOn(st, d), s = closed ? "closed" : R.dayStatus(st, it, d);
      const label = x.toLocaleDateString(es ? "es-US" : "en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
      return `<span class="avd ${s}" title="${R.esc(label)}: ${word[s]}"><small>${R.esc(x.toLocaleDateString(es ? "es-US" : "en-US", { weekday: "narrow", timeZone: "UTC" }))}</small>${x.getUTCDate()}</span>`;
    }).join("")}</div></div>`;
  }
  // One color key under all the vehicle cards (instead of one per card, so the cards line up).
  function availKey() {
    const es = window.SiteLang === "es", word = { open: es ? "Disponible" : "Available", last: es ? "Queda 1" : "1 left", full: es ? "Reservado" : "Booked", closed: es ? "Cerrado" : "Closed" };
    return `<p class="avail-key" data-no-tr>${["open", "last", "full", "closed"].map(k => `<span><i class="${k}"></i>${word[k]}</span>`).join("")}</p>`;
  }
  function bookedHtml(st, cls, it) {
    const tel = st.directPhone || st.phone, until = R.bookedUntil(st, it), day = `<span class="nowrap" data-no-tr>${R.esc(shortDate(until))}</span>`;
    // With an "available again" date: ask for it from that day instead of calling.
    if (until) return `<span class="booked-tag">Booked up · available again ${day}</span><button type="button" class="${cls}" data-from="${R.esc(until)}" data-quote-from="${R.esc(it.id)}">Request from ${day}</button>`;
    return `<span class="booked-tag">Booked up right now</span>${tel ? `<a class="${cls}" href="${telHref(tel)}">Call for the next opening</a>` : `<span class="muted">Call us for the next opening.</span>`}`;
  }
  const shortDate = iso => R.parseDate(iso).toLocaleDateString(window.SiteLang === "es" ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  function telHref(p) { return "tel:" + String(p).replace(/[^\d+]/g, ""); }

  // The specials strip near the top: each special on now, with its countdown and a button to price it.
  function drawPromoBar(view, st) {
    const bar = $("promo-bar"); if (!bar) return;
    const items = R.allItems(view).map(x => x.item).filter(it => !R.isBookedUp(st, it));
    const cards = promoCards(view, st), groups = groupsLive();
    promoSig = cards.map(x => x.p.id + ":" + x.fit.map(i => i.id).join(",")).join("|");
    const es = isEs();
    // Date pricing that's a discount right now (e.g. "Sitting around discount, 10% off"): its own card.
    const sd = R.seasonOn(st), sdCard = sd && Number(sd.pct) < 0 && R.allItems(view).length ? `<article class="promo-card">
        <div class="promo-top"><span class="promo-tag">${es ? "Especial" : "Special"}</span><span class="promo-ends">${es ? "Hasta el" : "Through"} ${R.esc(R.parseDate(sd.to).toLocaleDateString(es ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" }))}</span></div>
        <h3>${R.esc(sd.name || (es ? "Precio especial" : "Special price"))}</h3>
        <p class="promo-deal"><b>${-Number(sd.pct)}% ${es ? "de descuento" : "off"}</b> · ${es ? "todos los vehículos" : "all vehicles"}</p>
        <p class="promo-fine">${es ? "Ya incluido en los precios de abajo. No se combina con otros descuentos." : "Already in the prices below. Doesn't combine with other discounts."}</p>
        <button class="btn primary price-btn" type="button" data-promo-prices>${es ? "Ver precios" : "See prices"}</button></article>` : "";
    bar.hidden = (!cards.length && !groups.length && !sdCard) || PREVIEW_PAGE;
    const groupCard = groups.length ? `<article class="promo-card promo-groups">
        <div class="promo-top"><span class="promo-tag">${es ? "Descuentos" : "Discounts"}</span></div>
        <h3>${R.esc(groups.map(g => (es && g.nameEs) || g.name).join(" · "))}</h3>
        <p class="promo-deal">${groups.map(g => `${R.esc((es && g.nameEs) || g.name)}: <b>${g.pct}%</b>`).join(" · ")} ${es ? "de descuento en la tarifa" : "off the rate"}</p>
        <p>${es ? "Elíjalo en el cálculo de abajo. Muestre su identificación al recoger." : "Pick it in the estimate below. Show your ID at pickup."}</p>
        <button class="btn primary price-btn" type="button" data-promo-groups>${es ? "Usar mi descuento" : "Use my discount"}</button></article>` : "";
    bar.innerHTML = cards.length || groups.length || sdCard ? `<div class="wrap promo-wrap">${sdCard}${cards.map(({ p, fit }) => {
      const one = fit.length === 1 ? fit[0] : null, was = one ? R.rates(one, st).daily : 0;
      if (p.kind === "package") { const n = Number(p.days), norm = one ? R.priceFor(one, n, st).rental : 0;
        return `<article class="promo-card">
        <div class="promo-top"><span class="promo-tag">${es ? "Especial" : "Special"}</span><span class="promo-ends" data-ends="${R.esc(p.id)}">${R.esc(promoEnds(p))}</span></div>
        <h3>${R.esc(promoName(p))}</h3>
        ${promoText(p) ? `<p>${R.esc(promoText(p))}</p>` : ""}
        <p class="promo-deal"><b>${R.esc(R.promoDeal(p, es ? "es" : "en"))}</b> · ${R.promoForAll(site, p) ? (es ? "todos los vehículos" : "all vehicles") : R.esc(fit.map(i => i.name).join(", "))}${one && norm > Number(p.amount) ? ` <s>${R.fmt(norm)}</s>` : ""}</p>
        <p class="promo-fine">${es ? "Tarifa por exactamente esa duración, más impuestos y cargos." : "Rate for exactly that length, plus taxes and fees."}</p>
        <button class="btn primary price-btn" type="button" data-promo-quote="${R.esc(fit[0].id)}" data-promo-id="${R.esc(p.id)}">${es ? "Ver este precio" : "Get this price"}</button>
      </article>`; }
      return `<article class="promo-card">
        <div class="promo-top"><span class="promo-tag">${isEs() ? "Especial" : "Special"}</span><span class="promo-ends" data-ends="${R.esc(p.id)}">${R.esc(promoEnds(p))}</span></div>
        <h3>${R.esc(promoName(p))}</h3>
        ${promoText(p) ? `<p>${R.esc(promoText(p))}</p>` : ""}
        <p class="promo-deal">${one && !R.promoForAll(site, p) ? `${R.esc(one.name)}: <s>${R.fmt(was)}</s> <b>${R.fmt(R.promoDaily(p, was))}</b>${isEs() ? "/día" : "/day"}` : `<b>${R.esc(R.promoDeal(p, isEs() ? "es" : "en"))}</b> · ${R.promoForAll(site, p) ? (isEs() ? "todos los vehículos" : "all vehicles") : R.esc(fit.map(i => i.name).join(", "))}`}</p>
        <button class="btn primary price-btn" type="button" data-promo-quote="${R.esc(fit[0].id)}" data-promo-id="${R.esc(p.id)}">${isEs() ? "Ver este precio" : "Get this price"}</button>
      </article>`; }).join("")}${groupCard}</div>` : "";
    const go = () => $("estimate").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    bar.querySelectorAll("[data-promo-quote]").forEach(b => b.addEventListener("click", () => {
      est.itemId = b.dataset.promoQuote; pickDeal("p:" + b.dataset.promoId, stackOk() ? "est-sp" : "est-deal"); go();
    }));
    bar.querySelectorAll("[data-promo-prices]").forEach(b => b.addEventListener("click", () => $("sections").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })));
    bar.querySelectorAll("[data-promo-groups]").forEach(b => b.addEventListener("click", () => { go(); setTimeout(() => { const el = $("est-deals"); if (el && !el.hidden) el.querySelector('input[value^="g:"]')?.focus(); }, 500); }));
  }
  // Each special on now, with the vehicles on this page it's for.
  function promoCards(view, st) {
    const items = R.allItems(view).map(x => x.item).filter(it => !R.isBookedUp(st, it));
    const ds = R.daysStart(), beats = (p, it) => p.kind === "package" || R.priceFor(it, 1, st, undefined, ds, p).rental < R.priceFor(it, 1, st, undefined, ds).rental;
    return R.promosOn(site, slug).map(p => ({ p, fit: items.filter(it => fitsFor(it).some(x => x.id === p.id) && beats(p, it)) })).filter(x => x.fit.length);
  }
  // Every 20 seconds: update countdowns; redraw when a special starts or ends.
  let promoSig = "";
  setInterval(() => {
    if (!site || PREVIEW_PAGE || document.hidden) return;
    const view = R.pageView(site, slug), st = R.settingsOf(view);
    const sig = promoCards(view, st).map(x => x.p.id + ":" + x.fit.map(i => i.id).join(",")).join("|");
    if (sig !== promoSig) { render(); return; }
    const all = R.promosOf(site.settings);
    document.querySelectorAll("[data-ends]").forEach(el => { const p = all.find(x => x.id === el.dataset.ends); if (p) el.textContent = promoEnds(p); });
  }, 20000);
  function render() {
    const st = R.settingsOf(site);
    document.documentElement.classList.toggle("look-toyota", st.look !== "classic");
    const view = R.pageView(site, slug);
    const partner = R.partnerOf(site, slug);
    { const url = R.dealerUrlOf(st), text = (window.SiteLang === "es" ? "Ir a " : "Go to ") + (st.businessName || "the dealership");
      const es = window.SiteLang === "es", short = es ? "Sitio de Corwin Toyota" : "Corwin Toyota site";
      const words = { "foot-dealer": text, "dealer-top": es ? "Visite Corwin Toyota" : "Visit Corwin Toyota" };
      for (const id of Object.keys(words)) { const a = $(id); if (!a) continue; a.hidden = !url; if (url) { a.href = url; a.innerHTML = `<span class="dl-long">${R.esc(words[id])}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>`; a.setAttribute("aria-label", `${words[id]} (${es ? "se abre en otra pestaña" : "opens in a new tab"})`); } } }
    const banner = R.bannerHtml(st, window.SiteLang, slug);
    $("site-banner").innerHTML = banner; $("site-banner").hidden = !banner;
    const name = st.businessName || "Rentals";
    const content = R.pageContent(site, slug);
    const design = R.designOf(site, slug);
    const pageTitle = content ? content.headline : (design.headline || "Explore Colorado in a Toyota");
    // The page title comes from the server (src/seo.js), so search engines and the browser tab agree.
    $("hero-title").textContent = pageTitle;
    if (st.visitorSiteOn === false) {
      $("brand").textContent = name;
      $("foot-name").textContent = `© ${new Date().getFullYear()} ${name}`;
      if (st.phone) { $("top-phone").hidden = false; $("top-phone").textContent = st.phone; $("top-phone").href = telHref(st.phone); }
      $("hero").hidden = true; $("mbar").hidden = true;
      document.querySelector("main").innerHTML = `<section class="panel offline">
        <h2>${R.esc(name)}</h2>
        <p class="lede" style="margin:0 auto 14px">${R.esc(st.offlineMessage || "Our rental prices page is being updated. Please call us for a quote.")}</p>
        ${st.phone ? `<p><a class="btn primary" href="${R.esc(telHref(st.phone))}">Call ${R.esc(st.phone)}</a></p>` : ""}
        ${st.address ? `<p class="muted" style="white-space:pre-line">${R.esc(st.address)}</p>` : ""}
        ${st.hours ? `<p class="muted" style="white-space:pre-line">${R.esc(R.hoursLines(st.hours).join("\n"))}</p>` : ""}
      </section>`;
      return;
    }
    applyLook(design);
    if (!content) {
      if (design.sub) $("hero-lede").textContent = design.sub;
    }
    // The page's photo is the banner behind the headline and price box.
    const heroPhoto = R.photoUrl(content ? content.photo : st.heroPhoto);
    if (heroPhoto) $("hero-bg").style.backgroundImage = `url("${heroPhoto}")`;
    if (content) {
      $("hero-lede").textContent = content.sub || "Rental prices, plus an estimate tool for any vehicle and any length of rental.";
      const list = (title, items, cls, ordered) => items.length ? `<div class="pi-block ${cls}">${title ? `<h2>${R.esc(title)}</h2>` : ""}<${ordered ? "ol" : "ul"}>${items.map(x => `<li>${R.esc(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}></div>` : "";
      const html = list("", content.benefits, "pi-benefits") + list(content.stepsTitle || "How it works", content.steps, "pi-steps", true) + list(content.whyTitle || "Why choose us", content.why, "pi-why");
      if (html) { $("partner-info").innerHTML = html; $("partner-info").hidden = false; }
    }
    // The real logos (owner's permission) in the Toyota look: Corwin Toyota Boulder and the Rent a Toyota mark.
    const coBrand = !!(partner && partner.kind === "location");
    if (st.look !== "classic" && /corwin/i.test(name) && coBrand) {
      // A partner business's page: their logo (or name), a red slash, then Corwin Toyota Boulder's logo.
      $("brand").innerHTML = (partner.logo ? `<img class="brand-plogo" src="/logos/${R.esc(partner.logo)}" alt="${R.esc(partner.label)}">` : `<span class="brand-pname">${R.esc(partner.label)}</span>`)
        + `<span class="brand-slash" aria-hidden="true"></span><img class="brand-logo" src="/img/brand/corwin-toyota-boulder.png" alt="${R.esc(name)}" width="1200" height="203">`;
      $("brand").classList.add("has-logo"); $("brand").setAttribute("data-no-tr", "");
    } else if (st.look !== "classic" && /corwin/i.test(name)) {
      $("brand").innerHTML = `<img class="brand-logo" src="/img/brand/corwin-toyota-boulder.png" alt="${R.esc(name)}" width="1200" height="203"><span class="rat-lock"><img src="/img/brand/toyota-mark.svg" alt="" width="40" height="40">Rent a Toyota</span>`;
      $("brand").classList.add("has-logo"); $("brand").setAttribute("data-no-tr", "");
    } else { $("brand").textContent = name; $("brand").classList.remove("has-logo"); }
    $("foot-name").textContent = `© ${new Date().getFullYear()} ${name}`;
    if (content && content.badge) $("tagline").textContent = content.badge;
    else if (!content && design.badge) $("tagline").textContent = design.badge;
    else if (st.tagline) $("tagline").textContent = st.tagline;
    $("top-hours").textContent = R.hoursLines(st.hours)[0] || "";
    if (st.phone) { $("top-phone").hidden = false; $("top-phone").textContent = st.phone; $("top-phone").href = telHref(st.phone); }
    if (st.phone) { $("mbar-call").hidden = false; $("mbar-call").href = telHref(st.phone); $("mbar-call").textContent = "Call"; }
    const chips = [];
    if (st.shuttleOn !== false && st.shuttleUrl) chips.push(Number(st.shuttleMiles) ? `Free courtesy shuttle within ${Number(st.shuttleMiles)} mi` : "Free courtesy shuttle");
    if (R.hasFees(st)) chips.push("Taxes & fees shown up front");
    if (st.roadsidePhone) chips.push("24-hour roadside assistance");
    chips.push("Late-model Toyotas");
    $("hero-chips").innerHTML = chips.map(c => `<li>${R.esc(c)}</li>`).join("");

    // (With the logos look, a partner's logo is in the header next to ours, so not repeated here.)
    if (partner && partner.logo && !$("brand").querySelector(".brand-plogo")) { const img = $("partner-logo"); img.src = `/logos/${partner.logo}`; img.alt = `${partner.label} logo`; img.hidden = false; }
    if (partner && partner.message) { $("partner-banner").hidden = false; $("partner-banner").textContent = partner.message; }

    const mount = $("sections");
    mount.innerHTML = "";
    const sections = view.sections || [];
    if (!sections.length) mount.innerHTML = `<div class="empty">Prices are being updated. Please call us for a quote.</div>`;
    sections.forEach(sec => {
      const items = sec.items || [];
      if (!items.length) return;
      const el = document.createElement("section");
      el.className = "price-section";
      let body;
      if (sec.kind === "special") {
        body = `<div class="card-grid">${items.map(it => {
          const r = R.rates(it, st);
          const booked = R.isBookedUp(st, it);
          return `<article class="special${booked ? " booked" : ""}">
            ${photoFor(it) ? `<img class="card-photo" src="${R.esc(photoFor(it))}" alt="${R.esc(it.name)}" loading="lazy">` : ""}
            <span class="tag">${R.esc(it.tag || "Special")}</span>
            <h3>${R.esc(it.name)}</h3>
            ${it.detail ? `<p>${R.esc(it.detail)}</p>` : ""}
            <div class="price"><span class="big money">${R.fmt(r.daily)}</span><span class="unit">per day</span></div>
            <span class="wk money">${r.week === null ? "Daily rate only" : R.fmt(r.week) + " for 7 days"}</span>
            ${booked ? bookedHtml(st, "btn small", it) : `<button class="btn small primary price-btn" data-quote="${R.esc(it.id)}">${R.reserveOnly(site, slug) ? (isEs() ? "Pedir reservación" : "Request a reservation") : "Price this"}</button>`}
          </article>`;
        }).join("")}</div>`;
      } else {
        // Vehicle cards: name, models, daily and 7-day price, and a 3-day total with fees.
        body = `<div class="fleet">${items.map(it => {
            const r = R.rates(it, st);
            const photo = photoFor(it), booked = R.isBookedUp(st, it);
            const promo = booked ? null : promoOf(it), fits = booked ? [] : fitsFor(it);
            const ds = R.daysStart(), season = R.seasonOn(st);
            const three = R.priceFor(it, 3, st, undefined, ds, promosLive() ? R.promoFor(site, slug, it, new Date(), 3) : null).total;
            const p7 = promosLive() ? R.promoFor(site, slug, it, new Date(), 7) : null;
            // Date pricing on now (e.g. 10% off this week) changes the day and 7-day rates shown.
            const k = season ? 1 + Math.max(-50, Math.min(100, Number(season.pct))) / 100 : 1;
            // One discount per rental: a special replaces the date discount (it only shows when it's cheaper).
            const pDay = promo ? R.promoDaily(promo, r.daily) : R.round2(r.daily * (season && season.pct > 0 ? k : season ? k : 1)), pWeek = r.week === null ? null : (p7 || season ? R.priceFor(it, 7, st, undefined, ds, p7).rental : r.week);
            const seasonTag = season && !promo ? `<span class="vcard-season" data-no-tr>${R.esc(season.name || (season.pct < 0 ? "Special price" : "Holiday pricing"))}: ${season.pct < 0 ? `${-season.pct}% off all vehicles` : `+${season.pct}%`} through ${R.esc(R.parseDate(season.to).toLocaleDateString(isEs() ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" }))}</span>` : "";
            // Only label specials that actually set the price (a weaker one than the date discount isn't used).
            const beats = p => p.kind === "package" || R.priceFor(it, 1, st, undefined, ds, p).rental < R.priceFor(it, 1, st, undefined, ds).rental;
            const shown = fits.filter(beats), lead = promo && shown.includes(promo) ? promo : shown[0];
            return `<article class="vcard${photo ? "" : " no-photo"}${booked ? " booked" : " can-price"}${lead ? " has-promo" : ""}"${booked ? "" : ` data-card-quote="${R.esc(it.id)}"`}>
              ${lead ? `<span class="vcard-promo" data-no-tr>${R.promoForAll(site, lead) ? `${R.esc(R.promoDeal(lead, isEs() ? "es" : "en"))} ${isEs() ? "en todos los vehículos" : "all vehicles"}` : `${R.esc(promoName(lead))}: ${R.esc(R.promoDeal(lead, isEs() ? "es" : "en"))}`} · <span data-ends="${R.esc(lead.id)}">${R.esc(promoEnds(lead))}</span>${shown.length > 1 ? ` · ${isEs() ? `+${shown.length - 1} más` : `+${shown.length - 1} more`}` : ""}</span>` : ""}
              ${photo ? `<img class="vcard-photo" src="${R.esc(photo)}" alt="${R.esc(it.name)}" loading="lazy">` : ""}
              <div class="vcard-body">
                <h3>${R.esc(it.name)}</h3>
                ${modelsHtml(st, it) || (it.detail ? `<p class="vcard-models">${R.esc(it.detail)}</p>` : "")}
                ${seasonTag}
                <div class="vcard-prices">
                  <div>${promo || (season && season.pct < 0) ? `<s class="vcard-was money">${R.fmt(r.daily)}</s> ` : ""}<span class="vcard-day money">${R.fmt(pDay)}</span><span class="unit">/day</span></div>
                  <div class="vcard-week">${r.week === null ? `<span class="unit">Daily rate only</span>` : `<span class="unit">7 days:</span><b class="money">${R.fmt(pWeek)}</b>`}</div>
                </div>
                <p class="vcard-est money">3 days: <b>${R.fmt(three)}</b> ${R.hasFees(st) ? "with taxes and fees" : ""}</p>
                ${booked ? "" : availStrip(st, it, R.eventOf(content))}
              </div>
              ${booked ? `<div class="vcard-booked">${bookedHtml(st, "btn", it)}</div>` : `<button class="btn primary price-btn" data-quote="${R.esc(it.id)}">${R.reserveOnly(site, slug) ? (isEs() ? "Pedir reservación" : "Request a reservation") : "Price this"}</button>`}
            </article>`;
          }).join("")}</div>${items.some(it => R.modelsOf(st, it.name, it.detail || "").some(m => Number(m.n) > 0)) ? `<p class="fleet-avnote">ⓘ ${R.esc(AVAIL_NOTE())}</p>` : ""}${items.some(it => !R.isBookedUp(st, it) && R.dayStatus(st, it, R.storeNow().iso)) ? availKey() : ""}`;
      }
      const heading = content && content.pricingTitle && sec === sections.find(x => (x.items || []).length) ? content.pricingTitle : sec.title;
      el.innerHTML = `<div class="section-head"><h2>${R.esc(heading)}</h2>${sec.note ? `<p>${R.esc(String(sec.note).split("{discount}").join(String(Number(st.weeklyDiscount) || 0)))}</p>` : ""}</div>${body}`;
      mount.appendChild(el);
    });
    drawPromoBar(view, st);
    // "Partner with us" invitation: on the main page and leisure pages, not on a partner business's own page.
    { const pc = R.partnerOf(site, slug), cat = pc && (pc.kind === "location" ? pc.category : pc);
      const show = !PREVIEW_PAGE && (!slug || (cat && R.groupOf(cat) === "leisure" && pc.kind !== "location"));
      const es = window.SiteLang === "es";
      $("partner-band").hidden = !show; $("foot-partner").hidden = !!(pc && pc.kind === "location");
      $("partner-band-link").href = es ? "/es/partner" : "/partner"; $("foot-partner").href = es ? "/es/partner" : "/partner"; }
    { const n = R.priceNoticeOf(st, window.SiteLang === "es" ? "es" : "en");
      for (const id of ["price-notice", "est-notice"]) { const el = $(id); if (el) { el.hidden = !n; el.textContent = n; } } }
    mount.querySelectorAll("[data-quote-from]").forEach(b => b.addEventListener("click", () => {
      builder.quoteDates(b.dataset.quoteFrom, b.dataset.from, R.addDaysIso(b.dataset.from, 3));
      $("estimate").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }));
    // A model on a card: price that vehicle with that model as their choice, in the step-by-step pop-up.
    mount.querySelectorAll("[data-model-pick]").forEach(b => b.addEventListener("click", () => {
      est.itemId = b.dataset.item; est.model = b.dataset.modelPick; estRender();
      if (window.Flow) window.Flow.open({ at: "when" }); else $("estimate").scrollIntoView({ block: "start" });
    }));
    mount.querySelectorAll("[data-card-quote]").forEach(card => card.addEventListener("click", e => {
      if (e.target.closest("a, button, input, select, summary")) return;
      const b = card.querySelector("[data-quote]"); if (b) b.click();
    }));
    mount.querySelectorAll("[data-quote]").forEach(b => b.addEventListener("click", () => {
      builder.quote(b.dataset.quote);
      if (R.reserveOnly(site, slug) && window.Flow) { window.Flow.open({ ready: true, at: "when" }); return; } // reservation-only page: straight to reserving
      $("estimate").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }));

    $("terms").textContent = st.terms || "";
    // "Start your rental": the rental software's own form when there is a link,
    // otherwise our request form set to "I'm ready to rent".
    const ownStart = !/^https:\/\//.test(st.startUrl || "");
    if (!ownStart || st.requestsOn !== false) {
      for (const id of ["start-link", "top-start"]) {
        const a = $(id); a.textContent = st.startLabel || "Start your rental"; a.hidden = false;
        if (ownStart) { a.href = "#req-form"; a.removeAttribute("target"); a.onclick = e => { e.preventDefault(); goReady(); }; }
        else { a.href = st.startUrl; a.target = "_blank"; a.rel = "noopener"; }
      }
    }
    setupPriceMatch(st);
    // Brochure QR codes open /<page>#compare: go straight to the compare box once prices are in.
    if (location.hash === "#compare" && !PREVIEW_PAGE) setTimeout(() => {
      const box = !$("pm-box").hidden ? $("pm-box") : $("estimate");
      box.scrollIntoView({ behavior: "auto", block: "start" });
      const first = $("pm-rivals").querySelector("button");
      if (!$("pm-box").hidden && first && matchMedia("(pointer: fine)").matches) first.focus({ preventScroll: true });
    }, 150);
    if (st.shuttleOn !== false && /^https:\/\//.test(st.shuttleUrl || "")) {
      const miles = Number(st.shuttleMiles);
      $("shuttle-note").textContent = R.shuttleNote(miles || 15, isEs() ? "es" : "en"); $("shuttle-note").setAttribute("data-no-tr", "");
      $("shuttle-link").href = st.shuttleUrl; $("shuttle-box").hidden = false;
      $("r-shuttle-wrap").hidden = false;
      $("r-shuttle-text").textContent = `I'd like the free shuttle ride to pick it up${miles ? ` (within ${miles} miles)` : ""}`;
      $("v-shuttle").href = st.shuttleUrl; $("v-shuttle-wrap").hidden = false;
      if (miles) $("v-shuttle").textContent = `Need a ride? Request a free shuttle (within ${miles} miles)`;
    } else if (st.directPhone || st.phone) {
      // Shuttle switched off: the same spot becomes a way to call the dealership about a ride.
      const tel = st.directPhone || st.phone;
      const miles = Number(st.shuttleMiles) || 15;
      $("shuttle-note").textContent = R.shuttleNote(miles, isEs() ? "es" : "en"); $("shuttle-note").setAttribute("data-no-tr", "");
      $("est-ride").setAttribute("data-no-tr", "");
      $("est-ride").innerHTML = isEs() ? `¿Necesita transporte? Transporte de cortesía gratis dentro de ${miles} millas: <a href="${R.esc(telHref(tel))}">llame al ${R.esc(tel)}</a> para coordinarlo. Como es una cortesía, la recogida puede tardar; considere tiempo extra.`
        : `Need a ride? Free courtesy shuttle within ${miles} miles: <a href="${R.esc(telHref(tel))}">call ${R.esc(tel)}</a> to arrange it. Because it's a courtesy, pickup can take a while, so plan extra time.`;
      $("est-ride").hidden = false;
    }
    renderNeedsAndFaq(st);
    if (st.directPhone) { $("v-direct-wrap").hidden = false; $("v-direct").textContent = st.directPhone; $("v-direct").href = telHref(st.directPhone); }
    if (st.roadsidePhone) { $("v-roadside").hidden = false; $("v-roadside").textContent = `Toyota 24-hour roadside assistance: ${st.roadsidePhone} (towing covered up to 25 miles)`; }
    $("v-address").textContent = st.address || "";
    $("v-hours").textContent = R.hoursLines(st.hours).join("\n");
    if (st.phone) { $("v-phone").hidden = false; $("v-phone").textContent = st.phone; $("v-phone").href = telHref(st.phone); }
    // "Text us": opens their texting app with a message about what they're looking at. Staff answer
    // from their phone, like any text.
    const tp = st.textPhone;
    ["mbar-text", "est-text"].forEach(id => { $(id).hidden = !tp; });
    $("v-text-wrap").hidden = !tp;
    if (tp) { $("v-text").textContent = tp; $("mbar").classList.add("three"); ["mbar-text", "est-text", "v-text"].forEach(id => { $(id).href = smsHref(textBody(false)); }); } else $("mbar").classList.remove("three");
    if (st.email) { $("v-email").hidden = false; $("v-email").textContent = st.email; $("v-email").href = "mailto:" + st.email; }
    const map = st.mapUrl || (st.address ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent((st.businessName ? st.businessName + " " : "") + st.address) : "");
    if (map) { $("v-map").hidden = false; $("v-map").href = map; }
    $("visit-card").hidden = !(st.address || st.phone || st.email || st.hours);

    $("cb-wrap").hidden = st.requestsOn === false;
    if (st.requestsOn === false) {
      $("est-email").hidden = true; $("req-form").hidden = false;
      $("req-form").innerHTML = `<h3 style="font-size:20px;margin-bottom:4px">Ready to book?</h3><p class="muted" style="margin:0;font-size:14px">${(st.directPhone || st.phone) ? `Call us at <a href="${R.esc(telHref(st.directPhone || st.phone))}">${R.esc(st.directPhone || st.phone)}</a> and mention these options.` : "Contact us and mention these options."}</p>`;
    }
    builder.setEvent(R.eventOf(content));
    // Reservation-only page: no prices anywhere, buttons say "Reserve".
    document.documentElement.classList.toggle("reserve-only", R.reserveOnly(site, slug));
    builder.setSite(view);
    if (!partner) renderWho(st);
  }


  const smooth = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  // Request form: "Just a quote" or "I'm ready to rent". It stays closed until one of the buttons opens it.
  function setKind() {
    const ready = $("r-ready").checked;
    $("r-title").textContent = ready ? "Ready to rent" : "Email me this quote";
    $("r-intro").textContent = ready ? "Send us your details and we'll reach out to confirm and get your paperwork started." : "Leave your email (or phone) and we'll send you this quote and answer any questions.";
    $("r-send").textContent = ready ? "Send: I'm ready to rent" : "Send me the quote";
  }
  document.querySelectorAll('input[name="r-kind"]').forEach(r => r.addEventListener("change", setKind));
  // Priced by number of days (no dates)? Ask for the pick-up date, so staff can check what's free
  // (and date pricing applies) on the first call.
  function needDate() {
    const rows = builder.rows(), need = !!rows.length && rows.every(r => r.mode !== "dates");
    // Optional (owner: people who don't know their date yet were leaving without sending).
    $("r-date-wrap").hidden = !need; $("r-date").required = false; $("r-date").min = todayIso();
    return need;
  }
  function closedMsg(d) { return `We're closed on ${R.closedOn(R.settingsOf(site), d)}. Please pick another pick-up date.`; }
  // Tell them right away if the pick-up date they chose is a closed day.
  $("r-date").addEventListener("change", () => {
    const d = $("r-date").value, why = d && R.closedOn(R.settingsOf(site), d), out = $("r-msg-out");
    if (why) { out.className = "note-err"; out.textContent = closedMsg(d); } else if (/pick another pick-up date|Elija otra fecha/.test(out.textContent)) out.textContent = "";
  });
  function openForm(ready, focusId) {
    if (window.Flow && !PREVIEW_PAGE && site && R.settingsOf(site).requestsOn !== false && !$("req-form").closest("#flow")) { window.Flow.open({ ready, at: focusId === "pm-proof" ? "details" : "" }); return; }
    $("req-form").hidden = false; needDate(); step("form");
    if (ready) $("r-ready").checked = true; else $("req-form").querySelector('input[value="quote"]').checked = true;
    setKind();
    $("req-form").scrollIntoView({ behavior: smooth(), block: "start" });
    setTimeout(() => { const f = $(focusId || "r-name"); if (f) f.focus({ preventScroll: true }); }, 400);
  }
  function goReady() { openForm(true); }
  $("est-email").addEventListener("click", () => openForm(false));
  // Text message they start with: what they're pricing right now, if anything.
  function textBody(withQuote) {
    const es = window.SiteLang === "es", st = R.settingsOf(site || {}), biz = st.businessName || "Corwin Toyota";
    const f = withQuote && est.view ? R.findItem(est.view, est.itemId) : null, days = estDays();
    let what = "";
    if (f && f.item) {
      const when = est.mode === "dates" && est.start && est.end ? (es ? ` del ${R.niceDate(est.start)} al ${R.niceDate(est.end)}` : ` from ${R.niceDate(est.start)} to ${R.niceDate(est.end)}`) : (es ? ` por ${days} ${days === 1 ? "día" : "días"}` : ` for ${R.lenName(days)}`);
      what = es ? ` Me interesa rentar ${f.item.name}${when}.` : ` I'm interested in renting the ${f.item.name}${when}.`;
    } else what = es ? " Me interesa rentar un vehículo." : " I'm interested in a rental.";
    return (es ? `Hola ${biz},` : `Hi ${biz},`) + what + (es ? " Mi nombre es " : " My name is ");
  }
  const smsHref = body => { const n = String(R.settingsOf(site || {}).textPhone || "").replace(/[^\d+]/g, ""); return `sms:${n}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(body)}`; };
  // The link is filled in at the moment of the tap, so it carries the latest choice.
  document.addEventListener("pointerdown", e => { const a = e.target.closest("#mbar-text, #est-text, #v-text"); if (a) a.href = smsHref(textBody(a.id !== "v-text")); }, true);
  document.addEventListener("focusin", e => { const a = e.target.closest && e.target.closest("#mbar-text, #est-text, #v-text"); if (a) a.href = smsHref(textBody(a.id !== "v-text")); });
  $("r-cancel").addEventListener("click", () => { $("req-form").hidden = true; $("estimate").scrollIntoView({ behavior: smooth(), block: "start" }); });

  /* Compare with other companies: our estimate on one line, theirs on the next. */
  let rival = "";
  function setupPriceMatch(st) {
    const on = !!st.priceMatchNote;
    $("pm-box").hidden = !on;
    $("pm-fields").hidden = !on || st.requestsOn === false;
    if (!on) return;
    $("pm-note").textContent = st.priceMatchNote;
    $("cmp-us").textContent = st.businessName ? st.businessName.replace(/ Boulder$/, "") : "Us";
    $("pm-rivals").innerHTML = [...R.RIVALS.map(r => r.name), "Other"].map(n => `<button type="button" class="cmp2-co" data-co="${R.esc(n)}" aria-pressed="false">${R.esc(n)}</button>`).join("");
    const miles = Number(st.shuttleMiles) || 0;
    $("cmp-incl").innerHTML = ["No mileage fee", R.hasFees(st) ? "Taxes and fees included" : "", miles ? `Free courtesy shuttle within ${miles} miles (call; times vary)` : ""]
      .filter(Boolean).map(x => `<li>${R.esc(x)}</li>`).join("");
    $("pm-company").innerHTML = `<option value="">Pick one…</option>` + R.RIVALS.map(r => `<option>${R.esc(r.name)}</option>`).join("") + `<option value="other">Another company</option>`;
    renderCompare();
  }
  const rivalName = () => rival === "Other" ? ($("cmp-other").value.trim() || "the other company") : rival;
  function renderCompare() {
    if ($("pm-box").hidden) return;
    const r = lastRows[0];
    $("pm-rivals").querySelectorAll("[data-co]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.co === rival)));
    $("cmp-other-wrap").hidden = rival !== "Other";
    $("cmp-days-h").textContent = r ? `Same ${R.lenName(r.days)}` : "Same days";
    $("cmp-ours-car").textContent = r ? r.item.name : "";
    $("cmp-ours").textContent = r ? R.fmt(r.p.total) : "–";
    $("cmp-ours-day").textContent = r ? R.fmt(R.round2(r.p.total / r.days)) : "";
    const link = R.RIVALS.find(x => x.name === rival);
    $("cmp-them").innerHTML = rival ? `<b>${R.esc(rivalName())}</b>${link ? `<a href="${R.esc(link.url)}" target="_blank" rel="noopener">Look up their price ↗</a>` : "<small>Type their total</small>"}` : `<b>Their price</b><small>Pick a company above</small>`;
    const theirs = Number($("cmp-total").value), out = $("cmp-result");
    $("cmp-them-day").textContent = r && theirs > 0 ? R.fmt(R.round2(theirs / r.days)) : "–";
    const reqOn = !!$("pm-fields") && !$("pm-fields").hidden; // the form is replaced by a "call us" note when requests are off
    if (!r || !(theirs > 0)) { out.className = "cmp2-result"; out.textContent = "Pick a company, look up the same kind of vehicle and days, and type their total."; return; }
    const diff = R.round2(theirs - r.p.total), co = rival ? rivalName() : "them";
    if (diff < -0.005) {
      out.className = "cmp2-result match";
      out.innerHTML = `<b>${R.esc(co)} is ${R.fmt(-diff)} less. We'll match it.</b>${reqOn ? ` <button type="button" class="linkish" id="cmp-send">Send it for a price match →</button>` : ""}`;
    } else {
      out.className = "cmp2-result good";
      out.innerHTML = `<b>✓ ${diff > 0.005 ? `We're ${R.fmt(diff)} less than ${R.esc(co)}.` : "Same price, and ours has no mileage fee."}</b> <span>If theirs is ever lower, we'll match it.</span>`;
    }
  }
  $("pm-rivals").addEventListener("click", e => { const b = e.target.closest("[data-co]"); if (!b) return; rival = b.dataset.co; renderCompare(); if (rival === "Other") $("cmp-other").focus(); else $("cmp-total").focus(); });
  ["cmp-total", "cmp-other"].forEach(id => $(id).addEventListener("input", renderCompare));
  $("pm-company").addEventListener("change", () => { $("pm-other-wrap").hidden = $("pm-company").value !== "other"; });
  // Lower price found: carry the company and total into the price-match request.
  $("pm-box").addEventListener("click", e => {
    if (!e.target.closest("#cmp-send")) return;
    const theirs = Number($("cmp-total").value);
    if (rival && rival !== "Other") $("pm-company").value = rival;
    else if (rival === "Other") { $("pm-company").value = "other"; $("pm-other").value = $("cmp-other").value.trim(); }
    $("pm-other-wrap").hidden = $("pm-company").value !== "other";
    if (theirs > 0) $("pm-total").value = String(theirs);
    $("pm-fields").open = true;
    openForm(false, "pm-proof");
  });
  /* "Call me back": name, phone and best time; staff call them. Sends what they were looking at. */
  $("cb-open").addEventListener("click", () => {
    const open = $("cb-form").hidden;
    $("cb-form").hidden = !open; $("cb-open").setAttribute("aria-expanded", String(open));
    if (open) setTimeout(() => $("cb-name").focus(), 50);
  });
  $("cb-form").addEventListener("submit", async e => {
    e.preventDefault();
    const out = $("cb-out"), name = $("cb-name").value.trim(), phone = $("cb-phone").value.trim();
    if (!name) { out.className = "note-err"; out.textContent = "Please enter your name."; $("cb-name").focus(); return; }
    if (phone.replace(/\D/g, "").length < 7) { out.className = "note-err"; out.textContent = "Please enter a phone number we can call."; $("cb-phone").focus(); return; }
    if ($("cb-send").disabled) return;
    $("cb-send").disabled = true; out.className = ""; out.textContent = "Sending…";
    try {
      const rows = builder.rows();
      const res = await fetch("/api/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        callback: true, name, phone, bestTime: $("cb-time").value, source: slug || "", company: $("cb-company").value, lang: window.SiteLang === "es" ? "es" : "en",
        options: rows.map(r => ({ itemId: r.item.id, model: r.model || "", mode: r.mode, days: r.days, start: r.start, end: r.end, startTime: r.startTime || "", endTime: r.endTime || "", promoId: r.p.promo || "", groupId: r.p.group || "" })),
      }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "failed");
      out.className = "note-ok"; out.textContent = `Thanks, ${name.split(" ")[0]}! We'll call you${$("cb-time").value !== "anytime" ? " in the " + $("cb-time").value : " soon"}.`;
      $("cb-name").value = ""; $("cb-phone").value = "";
    } catch (err) {
      out.className = "note-err";
      out.textContent = err.message === "rate_limited" ? "Too many requests. Please call us instead." : err.message === "bad_contact" ? "Please enter a phone number we can call." : "Couldn't send. Please try again or call us.";
    } finally { $("cb-send").disabled = false; }
  });

  // Shrinks a photo or screenshot so it uploads fast (and drops hidden photo details like location).
  async function proofImage(file) {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { throw new Error("proof_bad"); }
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.85);
  }
  async function readMatch() {
    if ($("pm-fields").hidden || !$("pm-fields").open) return null;
    const pick = $("pm-company").value, total = Number($("pm-total").value);
    const company = pick === "other" ? $("pm-other").value.trim() : pick;
    const file = $("pm-proof").files[0], url = $("pm-url").value.trim();
    if (!pick && !total && !file && !url) return null; // opened but left empty
    if (!company) throw Object.assign(new Error("Pick the company that gave you the lower price."), { el: pick === "other" ? "pm-other" : "pm-company" });
    if (!(total > 0)) throw Object.assign(new Error("Enter their total price, with taxes and fees."), { el: "pm-total" });
    if (url && !/^https?:\/\//.test(url)) throw Object.assign(new Error("The link should start with https://"), { el: "pm-url" });
    return { company, total, url, proof: file ? await proofImage(file) : "" };
  }

  // After a request: what happens next, so they don't wonder (or go book somewhere else while waiting).
  function showNext() {
    const st = R.settingsOf(site), tel = st.directPhone || st.phone;
    const li = (b, t) => `<li><b>${R.esc(b)}</b> <span>${t}</span></li>`;
    $("r-next").innerHTML = `<h4>What happens next</h4><ol>
      ${li("We reach out.", R.esc(st.replyPromise || "We'll call or text you within 2 business hours.") + (st.hours ? `<br><span class="muted">Hours: <span data-no-tr>${R.esc(st.hours)}</span></span>` : ""))}
      ${li("We confirm the vehicle and dates.", R.esc(R.fasterPickup))}
      ${li("You pick up in Boulder.", R.esc(R.payNote()))}
      </ol>${tel ? `<p class="muted">Can't wait? <a href="${R.esc(telHref(tel))}">Call ${R.esc(tel)}</a></p>` : ""}`;
    $("r-next").hidden = false;
  }
  // What they've typed is kept in this tab (sessionStorage: gone when the tab closes), so leaving the
  // page and coming back doesn't lose it. Cleared once the request is sent.
  // "How did you hear about us?" choices (optional), in the page's language.
  $("r-heard").innerHTML = `<option value="">${window.SiteLang === "es" ? "Elija una opción" : "Pick one"}</option>` + R.HEARD.map(([k, en, es]) => `<option value="${k}">${R.esc(window.SiteLang === "es" ? es : en)}</option>`).join("");
  $("r-heard").setAttribute("data-no-tr", "");
  const DRAFT_KEY = "reqDraft", DRAFT_FIELDS = ["r-name", "r-phone", "r-email", "r-msg", "r-date", "r-heard"];
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    if (d) DRAFT_FIELDS.forEach(id => { if (d[id] && $(id) && !$(id).value) $(id).value = d[id]; });
  } catch {}
  $("req-form").addEventListener("input", e => {
    if (!DRAFT_FIELDS.includes(e.target.id)) return;
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(Object.fromEntries(DRAFT_FIELDS.map(id => [id, $(id).value])))); } catch {}
  });
  $("req-form").addEventListener("submit", async e => {
    e.preventDefault();
    $("r-next").hidden = true;
    const out = $("r-msg-out");
    const name = $("r-name").value.trim(), phone = $("r-phone").value.trim(), email = $("r-email").value.trim();
    if (!name) { out.className = "note-err"; out.textContent = "Please enter your name."; $("r-name").focus(); return; }
    if (!phone && !email) { out.className = "note-err"; out.textContent = "Please enter a phone number or email so we can reach you."; $("r-phone").focus(); return; }
    const phoneOk = phone.replace(/\D/g, "").length >= 7, emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!phoneOk && !emailOk) { out.className = "note-err"; out.textContent = "Please check the phone number or email so we can reach you."; $(phone ? "r-phone" : "r-email").focus(); return; }
    if ($("r-send").disabled) return; // already sending
    $("r-send").disabled = true;
    const rows = builder.rows();
    if (!rows.length) { out.className = "note-err"; out.textContent = "Pick at least one vehicle first."; $("r-send").disabled = false; return; }
    const pick = needDate() ? $("r-date").value : "";
    if (pick && pick < todayIso()) { out.className = "note-err"; out.textContent = "That pick-up date has passed. Pick another, or leave it blank."; $("r-date").focus(); $("r-send").disabled = false; return; }
    // Not on a day the store is closed (Sundays, holidays...).
    const closedPick = [pick, ...rows.filter(r => r.mode === "dates").map(r => r.start)].find(d => d && R.closedOn(R.settingsOf(site), d));
    if (closedPick) { out.className = "note-err"; out.textContent = closedMsg(closedPick); (pick ? $("r-date") : $("est-start") || $("r-send")).focus(); $("r-send").disabled = false; return; }
    let match = null;
    try { match = await readMatch(); } catch (err) {
      out.className = "note-err";
      out.textContent = err.message === "proof_bad" ? "We couldn't read that picture. Try a screenshot (PNG or JPG)." : err.message;
      if (err.el) $(err.el).focus();
      $("r-send").disabled = false;
      return;
    }
    out.className = ""; out.textContent = "Sending…";
    try {
      const res = await fetch("/api/requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, phone, email, message: $("r-msg").value.trim(), company: $("r-company").value, lang: window.SiteLang === "es" ? "es" : "en", heard: $("r-heard").value,
          ready: $("r-ready").checked, shuttle: !$("r-shuttle-wrap").hidden && $("r-shuttle").checked, ...(match ? { match } : {}),
          source: slug || "", combined: false,
          options: rows.map(r => Object.assign(pick ? { itemId: r.item.id, model: r.model, mode: "dates", start: pick, end: R.addDaysIso(pick, r.days) } : { itemId: r.item.id, model: r.model, mode: r.mode, days: r.days, start: r.start, end: r.end, startTime: r.startTime || "", endTime: r.endTime || "" }, { promoId: r.p.promo || "", groupId: r.p.group || "" }))
        })
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "failed");
      out.className = "note-ok"; step("sent");
      out.textContent = R.reserveOnly(site, slug) ? (isEs() ? "Listo: recibimos su solicitud de reservación. No está confirmada hasta que le contactemos por teléfono, mensaje de texto o correo." : "Got it: your reservation request is in. It isn't confirmed until we reach out to you by phone, text or email.") : $("r-ready").checked ? "Got it, you're ready to rent. We'll reach out soon to confirm, and we can send you a link to finish your paperwork before you come in." : "Request sent. We'll be in touch soon.";
      if (match) out.textContent += " We'll check the lower price and confirm the match with you.";
      // Sent after hours: say when we'll be back, so nobody waits by the phone tonight.
      const on = R.openNow(R.settingsOf(site));
      if (!on.open && on.when) { const sp = document.createElement("span"); sp.setAttribute("data-no-tr", ""); sp.textContent = window.SiteLang === "es" ? ` Ahora estamos cerrados. Le contactaremos cuando abramos, ${on.whenEs}.` : ` We're closed right now. We'll get back to you after we open, at ${on.when}.`; out.append(sp); }
      showNext();
      $("req-form").reset(); $("pm-fields").open = false; $("pm-other-wrap").hidden = true; setKind();
      try { sessionStorage.removeItem(DRAFT_KEY); } catch {}
    } catch (err) {
      out.className = "note-err";
      out.textContent = err.message === "rate_limited" ? "Too many requests. Please call us instead."
        : err.message === "bad_contact" ? "Please check the phone number or email so we can reach you."
        : err.message === "proof_too_big" ? "That screenshot is too large. Try a smaller one, or send the link instead."
        : err.message === "proof_bad" ? "We couldn't read that picture. Try a screenshot (PNG or JPG)."
        : "Couldn't send. Please try again or call us.";
    } finally { $("r-send").disabled = false; }
  });

  // Design editor preview: the staff page puts its unsaved design in this browser's storage,
  // and this page (opened in the editor with ?preview=1) shows it and reloads when it changes.
  // Footer: this page's printable brochure (/brochure or /<partner>/brochure).
  { const sl = slug; const a = $("foot-brochure"); if (a) a.href = `/${sl ? sl + "/" : ""}brochure`; }
  // Which buttons people use (anonymous counts for the weekly review).
  /* Where visitors drop off (anonymous, once per visit): landed → saw prices → priced a vehicle →
     opened the request form → sent it; "contact" = tapped call or text instead. */
  function step(name) { R.trackStep(`page:${slug || "main"}`, name); }
  R.trackVisit(`page:${slug || "main"}`, /^\/es(\/|$)/.test(location.pathname) ? "es" : "en", arrival.src, arrival.campaign, arrival.post);
  step("landed");
  document.addEventListener("click", e => {
    const el = e.target.closest && e.target.closest("a, button, select, input"); if (!el) return;
    const href = el.getAttribute("href") || "";
    if (/^(tel|sms):/.test(href)) step("contact");
    if (el.closest("#estimate") || el.matches("[data-quote], [data-quote-from], [data-pick]")) step("priced");
  }, true);
  document.addEventListener("change", e => { if (e.target.closest && e.target.closest("#estimate")) step("priced"); }, true);
  R.trackTaps(`page:${slug || "main"}`, { "#starter-skip": "all-prices", "[data-start]": "starter", ".starter-opt[href]": "starter", "#start-link, #top-start": "start", "#est-email": "email", "#est-veh": "vehicles",
    "[data-co]": "compare", ".cmp2-table a": "lookup", "#v-map": "directions", "#foot-brochure": "brochure", "#cb-open": "callback" });
  const PREVIEW = new URLSearchParams(location.search).get("preview") === "1";
  if (PREVIEW) {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem("designDraft") || "null"); } catch {}
    if (draft) {
      try { const y = Number(sessionStorage.getItem("previewScroll")); sessionStorage.removeItem("previewScroll"); if (y) addEventListener("load", () => scrollTo(0, y)); } catch {}
      $("req-form").addEventListener("submit", e => { e.stopImmediatePropagation(); e.preventDefault(); $("r-msg-out").textContent = "Preview only: requests aren't sent from the design editor."; }, true);
      site = draft; render(); document.documentElement.classList.add("ready");
      return;
    }
  }
  // For the step-by-step request pop-up (flow.js) and the decorations (decor.js).
  window.RentFlow = {
    get reserveOnly() { return !!site && R.reserveOnly(site, slug); },
    get site() { return site; }, est, slug, render: estRender, rows: estRows, days: estDays, start: estStart, priceOf, photo: it => photoFor(it),
    fixDates, todayIso, addIso, fillTimes, specLine, availWord, AVAIL_NOTE, step, svg, setKind, needDate, openPrices,
    prepForm(ready) { $("req-form").hidden = false; needDate(); step("form"); if (ready) $("r-ready").checked = true; else $("req-form").querySelector('input[value="quote"]').checked = true; setKind(); },
  };
  // The prices usually come inside the page (see server.js); otherwise ask the server for them.
  const ready = () => document.documentElement.classList.add("ready");
  let embedded = null; try { const el = document.getElementById("site-data"); if (el) embedded = JSON.parse(el.textContent); } catch {}
  (embedded ? Promise.resolve(embedded) : fetch("/api/site").then(r => r.json())).then(s => { site = s; render(); ready(); if (window.Decor) window.Decor.start(R.settingsOf(site)); if (!document.documentElement.classList.contains("gate")) step("prices"); })
    .catch(() => { $("sections").innerHTML = `<div class="empty">Prices couldn't load. Please refresh the page.</div>`; ready(); });
})();
