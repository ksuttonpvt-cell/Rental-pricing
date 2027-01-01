(function () {
  const R = window.Rates;
  const $ = id => document.getElementById(id);
  const uid = () => Math.random().toString(36).slice(2, 9);
  let site = null, me = null, requests = [];

  async function api(path, opts = {}) {
    const res = await fetch(path, {
      method: opts.method || "GET",
      headers: opts.body ? { "Content-Type": "application/json" } : {},
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: "same-origin"
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== "/api/login") { showLogin(); throw Object.assign(new Error("Please log in again."), { status: 401 }); }
    if (!res.ok) throw Object.assign(new Error(data.message || data.error || "Something went wrong."), { status: res.status, data });
    return data;
  }
  const say = (el, msg, ok) => { el.className = ok ? "note-ok" : "note-err"; el.textContent = msg; };

  /* Login */
  function showLogin() {
    if (window.VehicleCodes) window.VehicleCodes.reset();
    $("login-view").hidden = false; $("app-view").hidden = true; $("logout").hidden = true; $("who").textContent = "";
    ["sidebar", "mtop", "bnav"].forEach(id => $(id).hidden = true); document.body.classList.remove("in");
  }
  // Phone: the sidebar opens as a drawer from the Menu / More buttons.
  const drawer = open => {
    document.body.classList.toggle("drawer-open", open); $("sb-scrim").hidden = !open;
    $("mmenu").setAttribute("aria-expanded", String(open));
  };
  ["mmenu", "bmore"].forEach(id => $(id).addEventListener("click", () => drawer(!document.body.classList.contains("drawer-open"))));
  $("sb-scrim").addEventListener("click", () => drawer(false));
  addEventListener("keydown", e => { if (e.key === "Escape") drawer(false); });
  $("login-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      me = await api("/api/login", { method: "POST", body: { username: $("l-user").value.trim(), password: $("l-pass").value, code: $("l-code").value.trim() } });
      $("l-pass").value = ""; $("l-code").value = ""; $("l-code-wrap").hidden = true;
      start();
    } catch (err) {
      const e2 = err.data && err.data.error;
      if (e2 === "code_needed" || e2 === "bad_code") { $("l-code-wrap").hidden = false; $("l-code").value = ""; $("l-code").focus(); }
      say($("l-out"), err.status === 429 ? "Too many tries. Wait a few minutes." : e2 === "code_needed" ? "Now type the 6-digit code from your authenticator app." : e2 === "bad_code" ? "That code didn't match. Type the newest code from the app." : "Wrong username or password.");
    }
  });
  $("logout").addEventListener("click", async () => { try { await api("/api/logout", { method: "POST" }); } catch {} showLogin(); });

  async function start() {
    $("login-view").hidden = true; $("app-view").hidden = false; $("logout").hidden = false;
    ["sidebar", "mtop", "bnav"].forEach(id => $(id).hidden = false); document.body.classList.add("in");
    $("who").textContent = me.username; $("who-role").textContent = me.admin ? "Admin" : "Staff";
    $("avatar").textContent = me.username.slice(0, 2).toUpperCase();
    document.querySelectorAll("[data-admin]").forEach(el => el.hidden = !me.admin);
    await loadSite();
    loadRequests();
    // Opened from the phone's home-screen icon: go straight to the requests.
    if (new URLSearchParams(location.search).get("app") === "1" || matchMedia("(display-mode: standalone)").matches) { const t = document.querySelector('.sb-nav [data-tab="requests"]'); if (t) t.click(); }
  }
  async function loadSite() {
    site = await api("/api/site");
    $("brand").textContent = $("mbrand").textContent = (site.settings && site.settings.businessName) || "Rentals";
    builder.setSite(R.staffView(site));
    renderPriceEditor();
    fillBiz();
    renderPartners();
    loadSignups(); // new partner sign-ups show as a badge on Partner pages
    drawLogBox(); // fills the quote builder's "Referred by" list (it was empty until you changed tabs)
  }
  async function saveSite(next) {
    try {
      site = await api("/api/site", { method: "PUT", body: next });
      builder.setSite(R.staffView(site));
      $("brand").textContent = $("mbrand").textContent = site.settings.businessName || "Rentals";
      return true;
    } catch (err) {
      if (err.status === 409) { alertInline("Someone else saved changes first. The latest version has been loaded; please make your change again."); await loadSite(); }
      throw err;
    }
  }
  function alertInline(msg) {
    const n = document.createElement("div");
    n.className = "partner-banner"; n.style.margin = "0 0 16px"; n.textContent = msg;
    $("app-view").insertBefore(n, $("app-view").children[1]);
    setTimeout(() => n.remove(), 8000);
  }

  /* Tabs */
  document.querySelectorAll("[data-tab]").forEach(t => t.addEventListener("click", () => {
    document.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-selected", x.dataset.tab === t.dataset.tab));
    drawer(false); scrollTo(0, 0);
    document.querySelectorAll("[data-panel]").forEach(p => p.hidden = p.dataset.panel !== t.dataset.tab);
    if (t.dataset.tab === "requests") loadRequests();
    if (t.dataset.tab === "pricecheck") openPriceCheck();
    if (t.dataset.tab === "credit") openCredit();
    if (t.dataset.tab === "report") openReport();
    if (t.dataset.tab === "quotes") drawLogBox();
    if (t.dataset.tab === "accounts" && me.admin) loadUsers();
    if (t.dataset.tab === "accounts") loadTwoStep();
    if (t.dataset.tab === "calendar") loadRequests().then(drawCalendar);
    if (t.dataset.tab === "server") openServerTab();
    if (t.dataset.tab === "design") openDesign();
    if (t.dataset.tab === "kiosk") openKiosk();
    if (t.dataset.tab === "specials") drawSpecials();
    if (t.dataset.tab === "prices") drawSurge();
    if (t.dataset.tab === "links") loadSignups();
  }));

  /* Quotes */
  const builder = window.QuoteBuilder($("opts"), updateEmail);
  function updateEmail(rows, count) {
    $("combined-wrap").hidden = (count || 0) < 2;
    if (!rows) rows = builder.rows();
    const combined = rows.length > 1 && $("q-combined").checked;
    const sum = R.round2(rows.reduce((s, r) => s + r.p.total, 0));
    if (!rows.length) { $("total-box").hidden = true; $("q-summary").innerHTML = ""; $("q-email").value = ""; $("q-sms").value = ""; return; }
    if (rows.length === 1 || combined) {
      $("total-box").hidden = false;
      $("q-total-label").textContent = combined ? "Combined total" : "Estimated total";
      $("q-total").textContent = R.fmt(combined ? sum : rows[0].p.total);
      const note = R.totalNote(R.settingsOf(site));
      $("q-sub").textContent = combined ? `${rows.length} rentals · ${note}` : `${R.lenName(rows[0].days)} · ${R.optionLabel(rows[0])} · ${note}`;
    } else $("total-box").hidden = true;
    $("q-summary").innerHTML = rows.map(r => `<li><span><b>Option ${r.n}:</b> ${R.esc(R.optionLabel(r))}, ${R.esc(R.lenName(r.days))}</span><span class="amt">${R.fmt(r.p.total)}</span></li>`
        + (rows.length === 1 && r.p.feeLines.length ? [["Rental", r.p.rental], ...r.p.feeLines].map(([l, a]) => `<li class="fee"><span>${R.esc(l)}</span><span>${R.fmt(a)}</span></li>`).join("") : "")).join("")
      + (combined ? `<li class="combined"><span>Combined total</span><span class="amt">${R.fmt(sum)}</span></li>` : "");
    const text = R.buildEmail(site, rows, { name: $("q-name").value.trim(), combined, compare: $("q-compare").checked });
    $("q-email").value = text;
    const subject = rows.length === 1 ? `Rental estimate: ${R.optionLabel(rows[0])}, ${R.plural(rows[0].days, "day")}` : `Rental estimates: ${rows.length} options`;
    $("mail-link").href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
    updateSms(rows, combined);
  }
  // Text message version: copy it, or open the phone's text app with it filled in.
  function updateSms(rows, combined) {
    if (!rows) { rows = builder.rows(); combined = rows.length > 1 && $("q-combined").checked; }
    if (!rows.length) { $("q-sms").value = ""; return; }
    const text = R.buildText(site, rows, { name: $("q-name").value.trim(), combined });
    $("q-sms").value = text;
    const phone = String((linkedReq && linkedReq.phone) || $("q-phone").value || "").replace(/[^\d+]/g, "");
    $("sms-link").href = `sms:${phone}?&body=${encodeURIComponent(text)}`;
    $("sms-count").textContent = `${text.length} of ${R.SMS_MAX} characters`;
    $("sms-note").textContent = phone ? `Opens a text to ${(linkedReq && linkedReq.phone) || $("q-phone").value} on a phone (or a computer with a texting app).`
      : "Add the customer's phone below to fill in the number, or pick the contact in your text app.";
  }
  /* Quote Builder → partner report: a quote opened from a request marks it "Quote sent" when
     copied or emailed; any other quote can be logged with who referred the customer. */
  let linkedReq = null, linkedAuto = false; // linkedAuto: linked by an automatic log (not opened from Requests)
  function drawLogBox() {
    $("log-linked").hidden = !linkedReq; $("log-new").hidden = !!linkedReq;
    if (linkedReq) {
      const st = R.stageOf(linkedReq);
      $("log-linked-text").textContent = st === "inquiry"
        ? `This quote is for ${linkedReq.name}'s request. Copying or emailing it marks the request as "Quote sent" in Requests.`
        : `This quote is for ${linkedReq.name}'s request (step: ${R.STAGE_NAMES[st]}).`;
    } else {
      const keep = $("q-ref").value;
      $("q-ref").outerHTML = refSelect(keep, 'id="q-ref"');
    }
  }
  // Copy or email a quote: a quote opened from a request marks it "Quote sent"; any other quote with a
  // customer name is logged automatically (once; it's then linked, so copying again doesn't log twice).
  async function markQuoted() {
    if (!linkedReq) { if ($("q-autolog").checked && $("q-name").value.trim() && builder.rows().length) await logQuote(true); return; }
    if (R.stageOf(linkedReq) !== "inquiry") return;
    try { await patchReq(linkedReq.id, { stage: "quoted" }); linkedReq.stage = "quoted"; drawLogBox(); loadRequests(); } catch {}
  }
  try { const v = localStorage.getItem("autoLogQuotes"); if (v !== null) $("q-autolog").checked = v === "1"; } catch {}
  $("q-autolog").addEventListener("change", () => { try { localStorage.setItem("autoLogQuotes", $("q-autolog").checked ? "1" : "0"); } catch {} });
  $("mail-link").addEventListener("click", markQuoted);
  $("log-unlink").addEventListener("click", () => { linkedReq = null; linkedAuto = false; drawLogBox(); updateSms(); });
  // A different customer's name after an automatic log: start fresh, so their quote gets logged too.
  $("q-name").addEventListener("change", () => { if (linkedAuto && linkedReq && $("q-name").value.trim() !== linkedReq.name) { linkedReq = null; linkedAuto = false; drawLogBox(); } });
  $("log-btn").addEventListener("click", () => logQuote(false));
  async function logQuote(auto) {
    const rows = builder.rows(), msg = $("log-msg");
    const name = $("q-name").value.trim();
    if (!name) { say(msg, "Enter the customer's name at the top first."); $("q-name").focus(); return; }
    if (!rows.length) { say(msg, "Add at least one vehicle first."); return; }
    if ($("log-btn").disabled) return;
    $("log-btn").disabled = true;
    try {
      const res = await api("/api/requests/log", { method: "POST", body: {
        name, phone: $("q-phone").value.trim(), source: $("q-ref").value, shuttle: $("q-shuttle").checked,
        combined: rows.length > 1 && $("q-combined").checked,
        options: rows.map(r => ({ itemId: r.item.id, model: r.model, mode: r.mode, days: r.days, start: r.start, end: r.end,
          ...(r.section.kind === "custom" ? { custom: { name: r.item.name, daily: r.item.daily, weekly: r.item.weekly, noWeekly: r.item.noWeekly } } : {}),
          ...(r.feeOpt && (r.feeOpt.off.length || r.feeOpt.extra.length) ? { fees: r.feeOpt } : {}) })),
      } });
      $("q-phone").value = ""; $("q-shuttle").checked = false;
      // Link the builder to the new request, so copying or emailing again doesn't log it twice.
      if (res && res.request) { linkedReq = res.request; linkedAuto = true; drawLogBox(); }
      say($("log-linked").hidden ? msg : $("log-linked-text"), auto ? `Logged automatically for ${name}. It's in Requests as "Quote sent".` : "Logged. It's in Requests as \"Quote sent\".", true);
      loadRequests();
    } catch (err) { say(msg, err.message); } finally { $("log-btn").disabled = false; }
  }

  $("add-opt").addEventListener("click", () => builder.add());
  ["q-name", "q-compare", "q-combined"].forEach(id => $(id).addEventListener("input", () => updateEmail(null, builder.rows().length)));
  $("q-combined").addEventListener("change", () => updateEmail(null, builder.rows().length));
  $("copy-btn").addEventListener("click", markQuoted);
  $("sms-copy").addEventListener("click", markQuoted);
  $("sms-link").addEventListener("click", markQuoted);
  $("q-phone").addEventListener("input", () => updateSms());
  $("sms-copy").addEventListener("click", () => {
    const ta = $("q-sms");
    const done = m => { $("sms-copied").textContent = m; $("sms-copied").hidden = false; setTimeout(() => $("sms-copied").hidden = true, 2500); };
    const fallback = () => { ta.focus(); ta.select(); done("Text selected. Press Ctrl+C or ⌘C to copy."); };
    try { navigator.clipboard.writeText(ta.value).then(() => done("Copied"), fallback); } catch { fallback(); }
  });
  $("copy-btn").addEventListener("click", () => {
    const ta = $("q-email");
    const done = m => { $("copied").textContent = m; $("copied").hidden = false; setTimeout(() => $("copied").hidden = true, 2500); };
    const fallback = () => { ta.focus(); ta.select(); done("Text selected. Press Ctrl+C or ⌘C to copy."); };
    try { navigator.clipboard.writeText(ta.value).then(() => done("Copied"), fallback); } catch { fallback(); }
  });

  /* Requests */
  async function loadRequests() {
    try { requests = (await api("/api/requests")).requests || []; } catch { return; }
    const n = requests.filter(r => r.status !== "done").length;
    $("req-badge").hidden = !n; $("req-badge").textContent = n;
    renderRequests();
  }
  // Referral, step (inquiry → completed) and shuttle, for the partner report.
  const refSelect = (selected, attrs) => `<select ${attrs}>
    <option value="">Main site (no partner)</option>
    ${(site.partners || []).map(c => `<optgroup label="${R.esc(c.label)}">
      <option value="${R.esc(c.slug)}" ${selected === c.slug ? "selected" : ""}>${R.esc(c.label)} (general link)</option>
      ${(c.locations || []).filter(l => l.active !== false || l.slug === selected).map(l => `<option value="${R.esc(l.slug)}" ${selected === l.slug ? "selected" : ""}>${R.esc(l.name)}</option>`).join("")}
    </optgroup>`).join("")}</select>`;
  /* Ask a happy customer for a Google review: a ready message staff send from their own phone or
     email (nothing goes out from the website). The card notes when it was asked. */
  function reviewMessage(r) {
    const st = R.settingsOf(site);
    return `Hi ${String(r.name || "").split(" ")[0]}, thank you for renting with ${st.businessName || "us"}! If you have a minute, a quick Google review would mean a lot to us: ${st.reviewUrl} Thank you!`;
  }
  function reviewHtml(r) {
    const st = R.settingsOf(site);
    if (!st.reviewUrl) return `<p class="muted" style="font-size:12px;margin:0">Add your Google review link in Business info to ask for a review here.</p>`;
    const msg = encodeURIComponent(reviewMessage(r)), tel = String(r.phone || "").replace(/[^\d+]/g, "");
    return `<div class="review-row"><span class="track-l">Review</span>
      <button type="button" class="btn small" data-act="review-copy">Copy review request</button>
      ${tel ? `<a class="btn small ghost" data-act="review-sent" href="sms:${R.esc(tel)}?&body=${msg}">Text</a>` : ""}
      ${r.email ? `<a class="btn small ghost" data-act="review-sent" href="mailto:${R.esc(r.email)}?subject=${encodeURIComponent(`Thank you from ${st.businessName || "us"}`)}&body=${msg}">Email</a>` : ""}
      ${r.reviewAskedAt ? `<span class="muted" style="font-size:12px">Asked ${R.esc(new Date(r.reviewAskedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }))}</span>` : ""}</div>`;
  }
  /* Fleet calendar: reserved vehicles per day, against how many the store owns. */
  let calFrom = 0; // weeks from this week
  function drawCalendar() {
    const st = R.settingsOf(site), fleet = R.fleetOf(st), today = R.storeNow().iso;
    const start = R.addDaysIso(today, calFrom * 7), DAYS = 21, days = Array.from({ length: DAYS }, (_, i) => R.addDaysIso(start, i));
    const use = R.fleetUse(requests, start, DAYS, today, st.fleetHolds), marks = R.marksOf(st);
    const names = [...new Set([...R.allItems(R.pageView(site, "")).map(x => x.item.name), ...Object.keys(use).map(k => (requests.find(r => R.fleetKey(R.resItemOf(r)) === k) ? R.resItemOf(requests.find(r => R.fleetKey(R.resItemOf(r)) === k)) : k))])]
      .filter((n, i, a) => a.findIndex(x => R.fleetKey(x) === R.fleetKey(n)) === i);
    const head = d => { const x = R.parseDate(d); return `<th class="${d === today ? "today" : ""}${x.getUTCDay() === 0 ? " sun" : ""}"><small>${x.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</small>${x.getUTCDate()}</th>`; };
    $("cal-grid").innerHTML = `<table class="cal"><thead><tr><th class="cal-name">${R.esc(R.parseDate(start).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" }))}</th>${days.map(head).join("")}</tr></thead><tbody>${names.map(n => {
      const k = R.fleetKey(n), own = Number(fleet[k]) || 0;
      return `<tr><th class="cal-name">${R.esc(n)}${own ? ` <small>(${own})</small>` : ""}</th>${days.map(d => {
        const list = (use[k] || {})[d] || [], c = list.length, closed = R.closedOn(st, d), mark = (marks[k] || {})[d];
        const web = R.webDay(own, c, mark);
        const cls = own && c > own ? "over" : web === "open" ? "free" : web || (c ? "used" : "");
        const tip = [mark ? `Set by hand: ${WORD[mark]}` : "", list.map(r => r.name).join(", "), closed ? "Closed: " + closed : ""].filter(Boolean).join(" · ");
        return `<td class="${cls}${closed ? " closed" : ""}${mark ? " marked" : ""}" data-cal-day="${d}" data-cal-veh="${R.esc(n)}" title="${R.esc(tip)}">${own || c ? `${c}${own ? "/" + own : ""}` : mark ? SYMBOL[mark] : ""}</td>`;
      }).join("")}</tr>`;
    }).join("")}</tbody></table>`;
    // Quick view: two weeks per vehicle, big days to tap
    const qDays = days.slice(0, 14);
    $("cal-quick").innerHTML = names.map(n => {
      const k = R.fleetKey(n), own = Number(fleet[k]) || 0;
      return `<div class="cq"><h4>${R.esc(n)}<small>${own ? `${own} owned` : "no count set"}</small></h4><div class="cq-days">${qDays.map(d => {
        const x = R.parseDate(d), c = ((use[k] || {})[d] || []).length, mark = (marks[k] || {})[d], closed = R.closedOn(st, d), web = closed && !mark ? "" : R.webDay(own, c, mark);
        const cls = own && c > own ? "over" : web || "";
        return `<button type="button" class="cq-day ${cls}${mark ? " marked" : ""}${d === today ? " today" : ""}${closed ? " closed" : ""}" data-cal-day="${d}" data-cal-veh="${R.esc(n)}" title="${R.esc(`${R.niceDate(d)}: ${web ? WORD[web] : closed ? "Closed" : "not shown"}${mark ? " (set by hand)" : own ? ` (${c} of ${own} out)` : ""}${closed ? ", closed" : ""}`)}"><small>${R.esc(x.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }))}</small>${x.getUTCDate()}<i>${web ? SYMBOL[web] : closed ? "closed" : ""}</i></button>`;
      }).join("")}</div></div>`;
    }).join("");
    const view = calView(), mode = tapMode();
    $("cal-quick").hidden = view !== "quick"; $("cal-grid").hidden = view !== "grid";
    $("cal-view").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.calview === view));
    $("cal-tapmode").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.tapmode === mode));
    $("cal-legend").innerHTML = (view === "grid" ? "Each box: reserved / how many you own. " : "") + `<span class="cal-key free">✓ available</span> <span class="cal-key last">1 left</span> <span class="cal-key full">✕ booked</span>${view === "grid" ? ` <span class="cal-key over">over</span>` : ""} · A dot means you set that day by hand. ` + (mode === "set" ? "Tap a day to switch it: Available → 1 left → Booked → Auto (from the counts)." : "Tap a day to block out that vehicle from that day.");
    // Last upload
    const imp = (st.fleetHolds || []).filter(h => h.imp);
    $("imp-last").textContent = imp.length ? `Last upload: ${imp.length} reservation${imp.length === 1 ? "" : "s"} counted (${imp[0].note || "uploaded file"}).` : "";
    // Fleet counts
    // Each group, and the models in it: how many of each and what you get (seats, drive, fuel).
    // (Not redrawn while there are unsaved changes, so tapping the calendar doesn't wipe them.)
    const items = R.allItems(R.pageView(site, "")).map(x => x.item);
    if (!fleetDirty) $("fleet-form").innerHTML = names.map(n => {
      const key = R.fleetKey(n), saved = (st.models || {})[key];
      const it = items.find(i => i.name === n), listed = String((it && it.detail) || "").split(/,|\/|&| and /i).map(w => w.trim()).filter(w => MODEL_SPECS[w.toLowerCase()]);
      const list = saved && saved.length ? saved : listed.map(name => Object.assign({ name, n: "" }, MODEL_SPECS[name.toLowerCase()] || {}));
      return `<div class="fleet-grp"><label class="fleet-row"><span>${R.esc(n)}</span><input type="number" min="0" max="999" step="1" inputmode="numeric" data-fleet="${R.esc(key)}" value="${Number(fleet[key]) || ""}" placeholder="—"></label>
        <div class="fm-head" aria-hidden="true"><span>Model</span><span>How many</span><span>Seats</span><span>Drive</span><span>Fuel</span><span>Good to know (optional)</span><span></span></div>
        <div class="fm-list" data-models="${R.esc(key)}">${list.map(modelRow).join("")}</div>
        <button type="button" class="btn small ghost" data-add-model="${R.esc(key)}">+ Add a model</button></div>`;
    }).join("");
    if (!fleetDirty) sumModels();
    $("fleet-auto").checked = st.autoFull !== false;
    // Block-out form and list
    const keep = $("hold-name").value;
    $("hold-name").innerHTML = names.map(n => `<option>${R.esc(n)}</option>`).join("");
    if (keep) $("hold-name").value = keep;
    if (!$("hold-from").value) { $("hold-from").value = today; $("hold-to").value = R.addDaysIso(today, 1); }
    const holds = (st.fleetHolds || []).filter(h => !h.imp).sort((a, b) => a.from.localeCompare(b.from));
    $("hold-list").innerHTML = holds.length ? `<ul class="cal-items" style="margin-top:10px">${holds.map(h => `<li><b>${R.esc(h.name)}</b> × ${h.n} · ${R.esc(R.niceDate(h.from))} to ${R.esc(R.niceDate(h.to))} (back)${h.note ? ` · <span class="muted">${R.esc(h.note)}</span>` : ""}${h.to <= today ? ` <span class="rtag">Ended</span>` : ""} <button type="button" class="linkish" data-hold-del="${R.esc(h.id)}">Remove</button></li>`).join("")}</ul>` : `<p class="muted" style="margin-top:8px">Nothing blocked out.</p>`;
    // Upcoming reservations: next 30 days, by pick-up date
    const soon = requests.filter(r => R.stageOf(r) === "reserved")
      .sort((a, b) => String(a.pickUpDate || "9").localeCompare(String(b.pickUpDate || "9")));
    $("cal-list").innerHTML = soon.length ? `<ul class="cal-items">${soon.map(r => `<li><b>${R.esc(r.name)}</b> · ${R.esc(R.resItemOf(r) || "no vehicle")} · ${r.pickUpDate ? `${R.esc(R.niceDate(r.pickUpDate))}${r.returnDate ? ` to ${R.esc(R.niceDate(r.returnDate))}` : ""}` : `<span class="muted">no pick-up date yet</span>`}${r.returnDate && r.returnDate < today ? ` <span class="rtag">Past return date</span>` : ""} <button type="button" class="linkish" data-open-req="${R.esc(r.id)}">Open</button></li>`).join("")}</ul>` : `<p class="muted">No reservations yet. Mark a request <b>Reserved</b> in Requests and add its dates.</p>`;
  }
  const saveHolds = async (fleetHolds, okMsg) => {
    try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { fleetHolds }) })); say($("hold-out"), okMsg, true); drawCalendar(); }
    catch (err) { say($("hold-out"), err.message); }
  };
  $("hold-form").addEventListener("submit", e => {
    e.preventDefault();
    const h = { id: Math.random().toString(36).slice(2, 10), name: $("hold-name").value, n: Number($("hold-n").value) || 1, from: $("hold-from").value, to: $("hold-to").value, note: $("hold-note").value.trim() };
    if (!h.from || !h.to || h.to <= h.from) { say($("hold-out"), "\u201cBack on\u201d has to be after \u201cOut from\u201d."); return; }
    $("hold-note").value = ""; $("hold-n").value = 1;
    saveHolds([...(R.settingsOf(site).fleetHolds || []), h], `Blocked out: ${h.n} × ${h.name}, ${R.niceDate(h.from)} until ${R.niceDate(h.to)}.`);
  });
  $("hold-list").addEventListener("click", e => {
    const b = e.target.closest("[data-hold-del]"); if (!b) return;
    saveHolds((R.settingsOf(site).fleetHolds || []).filter(h => h.id !== b.dataset.holdDel), "Removed.");
  });
  // Tap a day in the grid: block out that vehicle from that day.
  const WORD = { open: "Available", last: "1 left", full: "Booked" }, SYMBOL = { open: "✓", last: "1", full: "✕" };
  const calView = () => localStorage.getItem("calView") || (matchMedia("(max-width: 700px)").matches ? "quick" : "grid");
  const tapMode = () => localStorage.getItem("calTap") || "set";
  $("cal-view").addEventListener("click", e => { const b = e.target.closest("[data-calview]"); if (!b) return; localStorage.setItem("calView", b.dataset.calview); drawCalendar(); });
  $("cal-tapmode").addEventListener("click", e => { const b = e.target.closest("[data-tapmode]"); if (!b) return; localStorage.setItem("calTap", b.dataset.tapmode); drawCalendar(); });
  // Set-by-hand days: each tap moves Auto → Available → 1 left → Booked → Auto. Saved a moment
  // after the last tap, so several quick taps are one save.
  let markTimer = 0;
  function cycleMark(name, d) {
    const st = R.settingsOf(site), k = R.fleetKey(name);
    const marks = JSON.parse(JSON.stringify(st.dayMarks || {}));
    for (const key of Object.keys(marks)) if (R.fleetKey(key) !== key) { marks[R.fleetKey(key)] = Object.assign(marks[R.fleetKey(key)] || {}, marks[key]); delete marks[key]; }
    const cur = (marks[k] || {})[d] || "", next = { "": "open", open: "last", last: "full", full: "" }[cur];
    marks[k] = marks[k] || {};
    if (next) marks[k][d] = next; else delete marks[k][d];
    site.settings = Object.assign({}, site.settings, { dayMarks: marks });
    drawCalendar();
    say($("cal-out"), `${name}, ${R.niceDate(d)}: ${next ? WORD[next] : "Auto (from the counts)"}. Saving…`, true);
    clearTimeout(markTimer);
    markTimer = setTimeout(async () => {
      try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings) })); say($("cal-out"), "Saved. The website and kiosk show it now.", true); drawCalendar(); }
      catch (err) { say($("cal-out"), err.message); }
    }, 900);
  }
  $("cal-quick").addEventListener("click", e => {
    const b = e.target.closest("[data-cal-day]"); if (!b) return;
    if (tapMode() === "set") return cycleMark(b.dataset.calVeh, b.dataset.calDay);
    $("hold-name").value = b.dataset.calVeh; $("hold-from").value = b.dataset.calDay; $("hold-to").value = R.addDaysIso(b.dataset.calDay, 1);
    $("hold-form").scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => $("hold-n").focus(), 300);
  });
  $("cal-grid").addEventListener("click", e => {
    const td = e.target.closest("[data-cal-day]"); if (!td) return;
    if (tapMode() === "set") return cycleMark(td.dataset.calVeh, td.dataset.calDay);
    $("hold-name").value = td.dataset.calVeh; $("hold-from").value = td.dataset.calDay; $("hold-to").value = R.addDaysIso(td.dataset.calDay, 1);
    $("hold-form").scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => $("hold-n").focus(), 300);
  });
  $("hold-from").addEventListener("change", () => { if ($("hold-from").value && (!$("hold-to").value || $("hold-to").value <= $("hold-from").value)) $("hold-to").value = R.addDaysIso($("hold-from").value, 1); });
  /* Upload reservations from the rental software (a CSV export). Nothing changes until "Use this file". */
  let imp = null; // { head, rows }
  function parseCsv(text) {
    const sep = (text.split("\n")[0].match(/\t/g) || []).length > (text.split("\n")[0].match(/;/g) || []).length
      ? "\t" : (text.split("\n")[0].match(/;/g) || []).length > (text.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
    const rows = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(cell.trim()); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
    return rows;
  }
  /* Excel files (.xlsx, e.g. Logitrac's "Open Agreements" export), read in the browser: an .xlsx is
     a zip of XML files. Returns the first sheet as rows of text, like parseCsv. */
  async function parseXlsx(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
    let eocd = -1; for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("That doesn't look like an Excel file.");
    const files = {}; let p = dv.getUint32(eocd + 16, true);
    for (let n = dv.getUint16(eocd + 10, true); n-- > 0 && dv.getUint32(p, true) === 0x02014b50;) {
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      files[dec.decode(u8.subarray(p + 46, p + 46 + nl))] = { method, size, off }; p += 46 + nl + xl + cl;
    }
    const read = async name => {
      const f = files[name]; if (!f) return "";
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), data = u8.subarray(start, start + f.size);
      if (f.method === 0) return dec.decode(data);
      return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
    };
    const xml = s => new DOMParser().parseFromString(s, "application/xml");
    const shared = [...xml(await read("xl/sharedStrings.xml") || "<sst/>").getElementsByTagName("si")].map(si => [...si.getElementsByTagName("t")].map(t => t.textContent).join(""));
    const sheet = Object.keys(files).filter(f => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)))[0];
    if (!sheet) throw new Error("No sheet found in that Excel file.");
    const col = ref => [...String(ref).replace(/\d+/g, "")].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;
    return [...xml(await read(sheet)).getElementsByTagName("row")].map(r => {
      const out = [];
      for (const c of r.getElementsByTagName("c")) {
        const t = c.getAttribute("t"), v = c.getElementsByTagName("v")[0], is = c.getElementsByTagName("is")[0];
        out[col(c.getAttribute("r"))] = (t === "s" ? shared[+(v && v.textContent)] : t === "inlineStr" ? (is ? [...is.getElementsByTagName("t")].map(x => x.textContent).join("") : "") : v ? v.textContent : "") || "";
      }
      return Array.from(out, x => String(x || "").trim());
    }).filter(r => r.some(Boolean));
  }
  // "12/24/2026", "12-24-2026 10:18 AM", "2026-12-24", "Dec 24, 2026", an Excel date number → "2026-12-24"
  function csvDate(v) {
    v = String(v || "").trim(); let m;
    if (/^\d{5}(\.\d+)?$/.test(v) && +v > 30000 && +v < 80000) { const x = new Date(Math.round((+v - 25569) * 864e5)); return iso(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()); }
    if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
    if ((m = v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))) return iso(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
    const t = Date.parse(v.replace(/(\d)(st|nd|rd|th)\b/, "$1"));
    if (!isNaN(t)) { const x = new Date(t); return iso(x.getFullYear(), x.getMonth() + 1, x.getDate()); }
    return "";
    function iso(y, mo, d) { return y > 2000 && y < 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : ""; }
  }
  const groups = () => R.allItems(R.pageView(site, "")).map(x => x.item);
  // Logitrac unit numbers start with the model: 4REVT5… = 4Runner, TACMUT… = Tacoma, CCCBTV… = Corolla Cross.
  const UNIT_MODELS = [[/^4R/, "4Runner"], [/^ANT/, "4Runner"], [/^TAC/, "Tacoma"], [/^TUN/, "Tundra"], [/^GRH|^GHL|^GHI/, "Grand Highlander"], [/^HIG/, "Highlander"],
    [/^SIE/, "Sienna"], [/^SEQ/, "Sequoia"], [/^RAV/, "RAV4"], [/^CCC|^COC/, "Corolla Cross"], [/^COR/, "Corolla"], [/^CAM/, "Camry"],
    [/^PRI/, "Prius"], [/^CHR/, "C-HR"], [/^BZ/, "bZ4X"], [/^VEN/, "Venza"], [/^CRN|^CRW/, "Crown"], [/^LC|^LAN/, "Land Cruiser"]];
  const modelOf = v => { const u = String(v || "").toUpperCase().replace(/\s+/g, ""); if (!/^[0-9A-Z]{8,20}$/.test(u) || !/\d{3}/.test(u)) return ""; /* unit numbers end in digits */ const m = UNIT_MODELS.find(([re]) => re.test(u)); return m ? m[1] : ""; };
  // If a model isn't listed under any vehicle, which kind of vehicle it is.
  const MODEL_KIND = { "Corolla Cross": /crossover|suv/i, "C-HR": /crossover|suv/i, "bZ4X": /crossover|suv/i, RAV4: /crossover|suv/i, Venza: /crossover|suv/i,
    Corolla: /sedan/i, Camry: /sedan/i, Prius: /sedan/i, Crown: /sedan/i, Highlander: /family|minivan|3.?row/i, "Grand Highlander": /family|minivan|3.?row/i,
    Sienna: /family|minivan/i, Sequoia: /family|full.?size suv/i, "4Runner": /adventure|off.?road/i, Tacoma: /adventure|truck/i, Tundra: /truck/i, "Land Cruiser": /adventure/i };
  // Which of our vehicle groups a name from the file means: same name, a model listed under it,
  // or the kind of vehicle that model is.
  function guessGroup(v) {
    v = modelOf(v) || v;
    const k = R.fleetKey(v), its = groups();
    const same = its.find(it => R.fleetKey(it.name) === k); if (same) return same.name;
    const listed = its.find(it => String(it.detail || "").split(/[,/]/).some(m => R.fleetKey(m) === k)); if (listed) return listed.name;
    const kind = MODEL_KIND[Object.keys(MODEL_KIND).find(m => R.fleetKey(m) === k)];
    const byKind = kind && (its.find(it => kind.test(it.name) && !(kind.source.includes("sedan") && /suv/i.test(it.name))) || null); if (byKind) return byKind.name;
    const words = String(v).toLowerCase().split(/[^a-z0-9-]+/).filter(w => w.length > 2);
    const byModel = its.find(it => String(it.detail || "").toLowerCase().split(/[^a-z0-9-]+/).filter(w => w.length > 2).some(w => words.includes(w)));
    return byModel ? byModel.name : "";
  }
  function pickCol(head, re) { const i = head.findIndex(h => re.test(h)); return i < 0 ? "" : String(i); }
  function drawImport() {
    const { head, rows } = imp;
    const opts = sel => `<option value="">(none)</option>` + head.map((h, i) => `<option value="${i}" ${String(i) === sel ? "selected" : ""}>${R.esc(h || `Column ${i + 1}`)}</option>`).join("");
    const cv = $("imp-veh").value, cf = $("imp-from").value, ct = $("imp-to").value;
    if (!imp.drawn) {
      // The vehicle column: whichever column's values match the most of our vehicles or their models.
      const score = i => { const vals = [...new Set(rows.map(r => r[i]).filter(Boolean))].slice(0, 40); return vals.length ? vals.filter(v => guessGroup(v)).length / vals.length : 0; };
      const best = head.map((_, i) => [i, score(i)]).sort((a, b) => b[1] - a[1])[0];
      $("imp-veh").innerHTML = opts(best && best[1] > 0 ? String(best[0]) : pickCol(head, /class|group|category|vehicle|model|car type|make/i));
      $("imp-from").innerHTML = opts(pickCol(head, /pick.?up|date out|out date|check.?out|start|from|depart/i));
      $("imp-to").innerHTML = opts(pickCol(head, /return|date in|in date|check.?in|due|end|until|\bto\b/i));
      imp.drawn = true;
    } else { $("imp-veh").innerHTML = opts(cv); $("imp-from").innerHTML = opts(cf); $("imp-to").innerHTML = opts(ct); }
    const vi = $("imp-veh").value, fi = $("imp-from").value, ti = $("imp-to").value;
    // Unit numbers (Logitrac) are grouped by model, so you match "4Runner (11)" once, not 11 cars.
    const keyOf = v => modelOf(v) || v;
    const counts = {}; if (vi !== "") rows.forEach(r => { const k = keyOf(r[+vi]); if (k) counts[k] = (counts[k] || 0) + 1; });
    const names = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).slice(0, 60);
    imp.map = imp.map || {};
    for (const n of names) if (!(n in imp.map)) imp.map[n] = guessGroup(n);
    const gOpts = cur => `<option value="">Skip (don't count)</option>` + groups().map(it => `<option ${it.name === cur ? "selected" : ""}>${R.esc(it.name)}</option>`).join("");
    $("imp-map").innerHTML = names.length ? `<p class="muted" style="margin:6px 0 0">Which of your vehicles is each one in the file?</p>` + names.map(n => `<div class="imp-row"><span>${R.esc(n)} <span class="muted">(${counts[n]})</span></span><select data-impmap="${R.esc(n)}" aria-label="${R.esc(n)}">${gOpts(imp.map[n])}</select></div>`).join("") : "";
    const today = R.storeNow().iso, open = $("imp-open").checked; let noReturn = 0, overdue = 0;
    imp.ready = vi !== "" && fi !== "" ? rows.map(r => {
      const from = csvDate(r[+fi]); let to = ti === "" ? "" : csvDate(r[+ti]);
      if (!from) return null;
      // Open agreements: the car is out until it's checked in, even past its return date.
      if (open && (!to || to <= today)) { if (!to) noReturn++; else overdue++; to = R.addDaysIso(today, 1); }
      if (!to || to <= from) to = R.addDaysIso(from, 1);
      const name = imp.map[keyOf(r[+vi])]; return name ? { name, from, to, model: modelOf(r[+vi]) || String(r[+vi] || "").trim().slice(0, 40) } : null;
    }).filter(h => h && h.to > today) : [];
    const bad = vi !== "" && fi !== "" ? rows.filter(r => !csvDate(r[+fi])).length : 0;
    $("imp-sum").textContent = vi === "" || fi === "" ? "Pick the vehicle and pick-up date columns."
      : imp.ready.length ? `${imp.ready.length} current or upcoming reservation${imp.ready.length === 1 ? "" : "s"} will be counted${imp.ready.length ? `, ${R.niceDate(imp.ready.map(h => h.from).sort()[0])} to ${R.niceDate(imp.ready.map(h => h.to).sort().pop())}` : ""}.${bad ? ` ${bad} row${bad === 1 ? "" : "s"} without a readable pick-up date will be skipped.` : ""}`
      : "Nothing to count yet: check the columns and pick a vehicle for each name.";
    if (imp.ready.length && (noReturn || overdue)) $("imp-sum").textContent += ` ${[overdue ? `${overdue} past their return date` : "", noReturn ? `${noReturn} with no return date` : ""].filter(Boolean).join(" and ")} are counted as out today.`;
    const fl = R.fleetOf(R.settingsOf(site)), noCount = [...new Set(imp.ready.map(h => h.name))].filter(n => !(Number(fl[R.fleetKey(n)]) > 0));
    if (noCount.length) $("imp-sum").textContent += ` Set "How many you own" below for ${noCount.join(", ")}, or those can't show as booked.`;
    $("imp-use").disabled = !imp.ready.length;
  }
  $("imp-file").addEventListener("change", async () => {
    const f = $("imp-file").files[0]; if (!f) return;
    $("imp-file").value = "";
    if (f.size > 5e6) { say($("imp-out"), "That file is too big (over 5 MB). Export only open or upcoming reservations."); return; }
    if (/\.xls$/i.test(f.name)) { say($("imp-out"), "That's an older Excel file (.xls). Save it as .xlsx or CSV and choose it again."); return; }
    let rows;
    try { rows = /\.xlsx$/i.test(f.name) ? await parseXlsx(await f.arrayBuffer()) : parseCsv(await f.text()); }
    catch (err) { say($("imp-out"), `Couldn't read that file: ${err.message}`); return; }
    if (rows.length < 2) { say($("imp-out"), "That file has no rows. Export it as Excel (.xlsx) or CSV from your rental software."); return; }
    imp = { head: rows[0], rows: rows.slice(1), file: f.name };
    // Open agreements (Logitrac and similar): cars that are out right now.
    $("imp-open").checked = /open/i.test(f.name) || rows[0].some(h => /agreement|check.?out/i.test(h));
    say($("imp-out"), `${f.name}: ${rows.length - 1} rows.`, true);
    $("imp-step").hidden = false; drawImport();
  });
  ["imp-veh", "imp-from", "imp-to", "imp-open"].forEach(id => $(id).addEventListener("change", drawImport));
  $("imp-map").addEventListener("change", e => { const s = e.target.closest("[data-impmap]"); if (s) { imp.map[s.dataset.impmap] = s.value; drawImport(); } });
  $("imp-cancel").addEventListener("click", () => { imp = null; $("imp-step").hidden = true; say($("imp-out"), "", true); });
  $("imp-use").addEventListener("click", async () => {
    if (!imp || !imp.ready.length) return;
    const note = `Uploaded ${R.niceDate(R.storeNow().iso)} from ${imp.file}`.slice(0, 100);
    const kept = (R.settingsOf(site).fleetHolds || []).filter(h => !h.imp);
    const added = imp.ready.slice(0, 800 - kept.length).map(h => ({ id: Math.random().toString(36).slice(2, 10), name: h.name, n: 1, from: h.from, to: h.to, note, imp: true, ...(h.model ? { model: h.model } : {}) }));
    try {
      await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { fleetHolds: [...kept, ...added] }) }));
      say($("imp-out"), `Done. ${added.length} reservation${added.length === 1 ? "" : "s"} from the file are now counted.`, true);
      imp = null; $("imp-step").hidden = true; drawCalendar();
    } catch (err) { say($("imp-out"), err.message); }
  });
  $("cal-prev").addEventListener("click", () => { calFrom--; drawCalendar(); });
  $("cal-next").addEventListener("click", () => { calFrom++; drawCalendar(); });
  $("cal-today").addEventListener("click", () => { calFrom = 0; drawCalendar(); });
  $("cal-list").addEventListener("click", e => {
    const b = e.target.closest("[data-open-req]"); if (!b) return;
    $("show-done").checked = false; document.querySelector('.sb-nav [data-tab="requests"]').click();
    setTimeout(() => { const c = document.querySelector(`#req-list [data-id="${CSS.escape(b.dataset.openReq)}"]`); if (c) { c.scrollIntoView({ block: "start", behavior: "smooth" }); c.classList.add("flash"); } }, 400);
  });
  // Usual specs for Toyota models (filled in when a model is added; change them to match your cars).
  const MODEL_SPECS = R.MODEL_SPECS;
  const modelRow = m => `<div class="fm-row"><input class="fm-name" maxlength="40" placeholder="Model, e.g. Highlander" value="${R.esc(m.name || "")}" aria-label="Model">
    <input class="fm-n" type="number" min="0" max="99" inputmode="numeric" placeholder="0" value="${Number(m.n) || ""}" aria-label="How many you own">
    <input class="fm-seats" type="number" min="0" max="15" inputmode="numeric" placeholder="Seats" value="${Number(m.seats) || ""}" aria-label="Seats">
    <input class="fm-drive" maxlength="24" placeholder="AWD, 4x4…" value="${R.esc(m.drive || "")}" aria-label="Drive">
    <input class="fm-fuel" maxlength="24" placeholder="Gas, Hybrid…" value="${R.esc(m.fuel || "")}" aria-label="Fuel">
    <input class="fm-note" maxlength="100" placeholder="e.g. 3rd row, tow package" value="${R.esc(m.note || "")}" aria-label="Good to know">
    <button type="button" class="btn small ghost fm-x" aria-label="Remove this model">✕</button></div>`;
  // The group's count is the models added up, once any model has a number.
  function sumModels() {
    document.querySelectorAll("#fleet-form .fleet-grp").forEach(g => {
      const ns = [...g.querySelectorAll(".fm-n")].map(i => Math.round(Number(i.value)) || 0), sum = ns.reduce((a, b) => a + b, 0), inp = g.querySelector("[data-fleet]");
      if (sum > 0) { inp.value = String(sum); inp.readOnly = true; inp.title = "Added up from the models below"; } else { inp.readOnly = false; inp.title = ""; }
    });
  }
  let fleetDirty = false;
  $("fleet-form").addEventListener("input", e => { fleetDirty = true; if (e.target.closest(".fm-row")) sumModels(); });
  $("fleet-form").addEventListener("change", e => {
    const nm = e.target.closest(".fm-name"); if (!nm) return;
    const row = nm.closest(".fm-row"), sp = MODEL_SPECS[nm.value.trim().toLowerCase()]; if (!sp) return;
    [["fm-seats", sp.seats], ["fm-drive", sp.drive], ["fm-fuel", sp.fuel]].forEach(([c, v]) => { const i = row.querySelector("." + c); if (!i.value) i.value = v; });
  });
  $("fleet-form").addEventListener("click", e => {
    const add = e.target.closest("[data-add-model]"); if (add) { fleetDirty = true; add.previousElementSibling.insertAdjacentHTML("beforeend", modelRow({})); add.previousElementSibling.lastElementChild.querySelector(".fm-name").focus(); return; }
    const x = e.target.closest(".fm-x"); if (x) { fleetDirty = true; x.closest(".fm-row").remove(); sumModels(); }
  });
  $("fleet-save").addEventListener("click", async () => {
    sumModels();
    const models = {}; $("fleet-form").querySelectorAll("[data-models]").forEach(l => {
      const list = [...l.querySelectorAll(".fm-row")].map(r => ({ name: r.querySelector(".fm-name").value.trim(), n: Math.round(Number(r.querySelector(".fm-n").value)) || 0,
        seats: Math.round(Number(r.querySelector(".fm-seats").value)) || 0, drive: r.querySelector(".fm-drive").value.trim(), fuel: r.querySelector(".fm-fuel").value.trim(), note: r.querySelector(".fm-note").value.trim() })).filter(m => m.name);
      if (list.length) models[l.dataset.models] = list;
    });
    const fleet = {}; $("fleet-form").querySelectorAll("[data-fleet]").forEach(i => { const n = Math.round(Number(i.value)); if (n > 0) fleet[i.dataset.fleet] = n; });
    try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { fleet, models, autoFull: $("fleet-auto").checked }) })); fleetDirty = false; say($("fleet-out"), "Saved.", true); drawCalendar(); }
    catch (err) { say($("fleet-out"), err.message); }
  });
  // Which vehicle a reservation holds (for the Calendar): the main price list's vehicles.
  function vehSelect(cur) {
    const names = [...new Set(R.allItems(R.pageView(site, "")).map(x => x.item.name))];
    if (cur && !names.some(n => R.fleetKey(n) === R.fleetKey(cur))) names.unshift(cur);
    return `<select data-resitem>${names.map(n => `<option ${R.fleetKey(n) === R.fleetKey(cur) ? "selected" : ""}>${R.esc(n)}</option>`).join("")}</select>`;
  }
  function trackHtml(r) {
    const st = R.stageOf(r), last = (r.history || []).slice(-1)[0];
    const est = (r.options || [])[0];
    return `<div class="track">
      <div class="track-row"><span class="track-l">Step</span><div class="steps" role="group" aria-label="Step">
        ${R.STAGES.map(x => `<button type="button" class="step ${x}" data-stage="${x}" aria-pressed="${x === st}">${R.STAGE_NAMES[x]}</button>`).join("")}
      </div></div>
      ${st === "canceled" ? `<p class="done-line">Didn't rent${r.lostReason && R.LOST_REASONS[r.lostReason] ? `: <b>${R.esc(R.LOST_REASONS[r.lostReason])}</b>` : ` <button type="button" class="linkish" data-act="lost-open">Add the reason</button>`}</p>` : ""}
      <div class="lost-form" data-lost hidden>
        <p class="track-l" style="margin:0">Why didn't they rent?</p>
        <div class="lost-opts">${Object.entries(R.LOST_REASONS).map(([k, v]) => `<button type="button" class="btn small" data-lost-reason="${k}">${R.esc(v)}</button>`).join("")}</div>
        <button type="button" class="btn small ghost" data-act="lost-cancel">Cancel</button>
      </div>
      ${st === "reserved" ? `<div class="track-row wrap res-dates"><span class="track-l">Dates</span>
        <label>Pick-up <input type="date" data-resdate="pickUpDate" value="${R.esc(r.pickUpDate || "")}"></label>
        <label>Return <input type="date" data-resdate="returnDate" value="${R.esc(r.returnDate || "")}" min="${R.esc(r.pickUpDate || "")}"></label>
        <label>Vehicle ${vehSelect(R.resItemOf(r))}</label>
        <span class="muted" style="font-size:12px">${r.pickUpDate ? "They'll be in the morning email on the day." : "Add the pick-up date so they show up in the morning email."}</span></div>` : ""}
      ${st === "completed" ? `<p class="done-line">Completed: <b>${R.esc(R.lenName(r.rentalDays || 0))}</b> · <b>${R.fmt(r.revenue || 0)}</b> confirmed revenue</p>${reviewHtml(r)}` : ""}
      <div class="complete-form" data-complete hidden>
        <div class="field"><label>Rental days <span class="hint">(from the contract)</span></label><input type="number" min="1" max="365" step="1" data-k="days" value="${R.esc(r.rentalDays || (est && est.days) || "")}"></div>
        <div class="field"><label>Total charged <span class="hint">(from the contract)</span></label><input type="number" min="0" step="0.01" inputmode="decimal" data-k="revenue" value="${r.revenue != null ? R.esc(r.revenue) : ""}" placeholder="0.00"></div>
        <div class="actions"><button type="button" class="btn small primary" data-act="complete">Save as completed</button><button type="button" class="btn small ghost" data-act="complete-cancel">Cancel</button></div>
        <p class="muted" style="font-size:12px;margin:0;grid-column:1/-1">Only the confirmed total counts as revenue. Estimates${est ? ` (like ${R.fmt(est.total)})` : ""} never do.</p>
      </div>
      <div class="track-row wrap">
        <label class="track-l" for="ref-${R.esc(r.id)}">Referred by</label>${refSelect(r.source || "", `id="ref-${R.esc(r.id)}" data-ref`)}
        <label class="check" style="margin:0"><input type="checkbox" data-shuttle ${r.shuttle ? "checked" : ""}> Shuttle ride requested</label>
      </div>
      ${last && last.by && last.by !== "customer" ? `<p class="muted" style="font-size:12px;margin:0">Last step: ${R.esc(R.STAGE_NAMES[last.stage] || last.stage)} by ${R.esc(last.by)}, ${new Date(last.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</p>` : ""}
      ${fleetWarn[r.id] ? `<p class="fleet-warn" role="alert">${R.esc(fleetWarn[r.id])}</p>` : ""}
      <span data-msg role="status"></span>
    </div>`;
  }
  // Overbooking warnings from the server stay on the card after the list redraws.
  const fleetWarn = {};
  const patchReq = async (id, body) => {
    const res = await api(`/api/requests/${encodeURIComponent(id)}`, { method: "PATCH", body });
    if (res && res.warning) fleetWarn[id] = res.warning; else delete fleetWarn[id];
    return res;
  };
  $("req-list").addEventListener("change", async e => {
    const card = e.target.closest("[data-id]"); if (!card) return;
    const msg = card.querySelector("[data-msg]");
    try {
      if (e.target.matches("[data-ref]")) await patchReq(card.dataset.id, { source: e.target.value });
      else if (e.target.matches("[data-resdate]")) await patchReq(card.dataset.id, { [e.target.dataset.resdate]: e.target.value });
      else if (e.target.matches("[data-resitem]")) await patchReq(card.dataset.id, { resItem: e.target.value });
      else if (e.target.matches("[data-shuttle]")) await patchReq(card.dataset.id, { shuttle: e.target.checked });
      else return;
      say(msg, "Saved.", true); loadRequests();
    } catch (err) { say(msg, err.message); }
  });

  // What a desk-view customer told us: why they're here, who helped, and how they're getting here.
  function deskHtml(r) {
    const RIDE = { shuttle: "Needs the free shuttle (call to arrange)", own: "Has a ride / someone is bringing them", here: "Already at the dealership" };
    const bits = [
      r.reason && `<b>${r.reason === "service" ? "Service rental" : "Leisure"}</b>`,
      r.helper && `${r.helperRole === "advisor" ? "Service advisor" : "Helped by"}: <b>${R.esc(r.helper)}</b>`,
      r.ride && `${R.esc(RIDE[r.ride] || r.ride)}${r.pickup ? `, pick up at <b>${R.esc(r.pickup)}</b>` : ""}`,
      r.lang === "es" && "Prefers <b>Spanish</b>",
    ].filter(Boolean);
    return bits.length ? `<p class="desk-line">${bits.join(" · ")}</p>` : "";
  }

  // What the customer found elsewhere, against our price for the same request.
  function matchHtml(r) {
    const m = r.match, totals = (r.options || []).map(o => o.total);
    const ours = r.combined ? totals.reduce((a, b) => a + b, 0) : Math.min(...totals);
    const diff = R.round2(ours - m.total);
    const label = r.combined ? "our combined total" : totals.length > 1 ? "our lowest option" : "our price";
    return `<div class="pm-staff"><div>
      <p><b>${R.esc(m.company)}: ${R.fmt(m.total)}</b> · ${label}: ${R.fmt(ours)}</p>
      <p>${diff > 0 ? `To match, take <b>${R.fmt(diff)}</b> off.` : "Our price is already the same or lower."}</p>
      ${m.url ? `<p><a href="${R.esc(m.url)}" target="_blank" rel="noopener noreferrer">Their quote link</a></p>` : ""}
      ${m.proof ? `<p class="muted" style="font-size:13px">Screenshot saved as proof. Click it to open full size.</p>` : `<p class="muted" style="font-size:13px">No screenshot sent. Ask for one or check the link.</p>`}
    </div>${m.proof ? `<a href="/api/proofs/${R.esc(m.proof)}" target="_blank" rel="noopener"><img src="/api/proofs/${R.esc(m.proof)}" alt="Screenshot of ${R.esc(m.company)} price" loading="lazy"></a>` : ""}</div>`;
  }
  /* "Text them": opens the texting app (phone, or Messages / Phone Link on a computer) with a
     reply already written in the customer's language. Staff read it over and send it themselves. */
  function replyText(r) {
    const st = R.settingsOf(site), biz = st.businessName || "Corwin Toyota Boulder", tel = st.directPhone || st.phone || "";
    const first = String(r.name || "").trim().split(/\s+/)[0] || "", o = (r.options || [])[0], es = r.lang === "es";
    const nice = iso => R.parseDate(iso).toLocaleDateString(es ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    const what = o ? (es
      ? `${o.itemName}, ${o.days} ${o.days === 1 ? "día" : "días"}${o.start ? ` (${nice(o.start)} al ${nice(o.end)})` : ""}: ${R.fmt(o.total)} con impuestos y cargos`
      : `${o.itemName}, ${R.lenName(o.days)}${o.start ? ` (${R.whenOf(o.start, o.startTime)} to ${R.whenOf(o.end, o.endTime)})` : ""}: ${R.fmt(o.total)} with taxes and fees`) : "";
    return es
      ? `Hola ${first}, le escribe ${biz} sobre su solicitud de renta${what ? `: ${what}` : ""}. ¿Cuándo le queda bien una llamada rápida para confirmar? Puede responder aquí${tel ? ` o llamarnos al ${tel}` : ""}.`
      : `Hi ${first}, this is ${biz} about your rental request${what ? `: ${what}` : ""}. When is a good time for a quick call to confirm? You can reply here${tel ? ` or call us at ${tel}` : ""}.`;
  }
  const replySms = r => `sms:${String(r.phone).replace(/[^\d+]/g, "")}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(replyText(r))}`;
  function renderRequests() {
    const showDone = $("show-done").checked;
    // Finished rentals stay on the list for a week until someone asks them for a Google review.
    const wantsReview = r => !!R.settingsOf(site).reviewUrl && R.stageOf(r) === "completed" && !r.reviewAskedAt && !!(r.phone || r.email) && !r.anonymizedAt
      && (() => { const h = (r.history || []).filter(x => x.stage === "completed").slice(-1)[0]; return Date.now() - new Date(h ? h.at : r.createdAt).getTime() < 7 * 86400e3; })();
    const list = requests.filter(r => showDone || r.status !== "done" || wantsReview(r));
    const partners = site.partners || [];
    $("req-list").innerHTML = list.length ? list.map(r => {
      const ref = R.requestRef(site, r);
      const src = r.origin === "staff" ? `Logged by staff · ${ref.slug ? ref.name : "no partner"}`
        : r.origin === "desk" ? `Kiosk · ${ref.slug ? ref.name : "dealership"}` : ref.slug ? `Referred by ${ref.name}` : "Main visitor link";
      return `<article class="req ${r.status !== "done" ? "new" : ""}" data-id="${R.esc(r.id)}">
        <div class="req-head"><h3>${R.esc(r.name)}${r.ready ? `<span class="rtag ready">Ready to rent</span>` : ""}${r.match ? `<span class="rtag match">Price match</span>` : ""}${r.reserveOnly ? `<span class="rtag ready">Reservation (no price shown)</span>` : ""}${r.info ? `<span class="rtag">Question</span>` : ""}${r.origin === "desk" ? `<span class="rtag desk">Kiosk</span>` : ""}${r.lang === "es" && r.origin !== "desk" ? `<span class="rtag">Spanish</span>` : ""}${returningTag(r)}${wantsReview(r) ? `<span class="rtag">Ask for a review</span>` : ""}${R.stageOf(r) === "reserved" && r.pickUpDate ? `<span class="rtag ready">Pick-up ${R.esc(R.niceDate(r.pickUpDate))}</span>` : ""}${r.claim ? `<span class="rtag">Insurance</span>` : ""}${r.callback ? `<span class="rtag ready">Call me back${r.bestTime && r.bestTime !== "anytime" ? ` · ${R.esc(r.bestTime)}` : ""}</span>` : ""}</h3><span class="muted">${new Date(r.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })} · ${R.esc(src)}</span></div>
        <p>${[r.phone, r.email].filter(Boolean).map(R.esc).join(" · ")}</p>
        ${r.phone ? `<div class="req-quick"><a class="btn small" data-act="call" href="tel:${R.esc(r.phone.replace(/[^\d+]/g, ""))}">Call</a>${r.phone.replace(/\D/g, "").length >= 10 ? `<a class="btn small" data-act="text" href="${R.esc(replySms(r))}">Text ${r.lang === "es" ? "them (Spanish)" : "them"}</a>` : ""}${r.email ? `<a class="btn small ghost" href="mailto:${R.esc(r.email)}">Email</a>` : ""}</div>` : ""}
        <ul class="money">${(r.options || []).map((o, i) => `<li>Option ${i + 1}: ${R.esc(o.model ? o.model + " · " : "")}${R.esc(o.itemName)}, ${R.esc(R.lenName(o.days))}${o.mode === "dates" && o.start ? ` (${R.esc(R.whenOf(o.start, o.startTime))} to ${R.esc(R.whenOf(o.end, o.endTime))})` : ""}: <b>${R.fmt(o.total)}</b>${o.promo ? ` <span class="req-promo">Special: ${R.esc(o.promo.name)} (${R.esc(o.promo.deal)})</span>` : ""}${o.group ? ` <span class="req-promo">${R.esc(o.group.name)} discount ${o.group.pct}%: check ID at pickup</span>` : ""}${o.saved ? ` <span class="req-promo">saves ${R.fmt(o.saved)}</span>` : ""}</li>`).join("")}
          ${r.combined ? `<li>Renting all together: <b>${R.fmt((r.options || []).reduce((s, o) => s + o.total, 0))}</b></li>` : ""}</ul>
        ${r.origin === "desk" ? deskHtml(r) : ""}
        ${r.match ? matchHtml(r) : ""}
        ${r.claim ? `<p><b>Insurance claim:</b> ${[r.claim.insurer, r.claim.number ? "claim #" + r.claim.number : ""].filter(Boolean).map(R.esc).join(" · ")}</p>` : ""}
        ${r.message ? `<p class="muted">“${R.esc(r.message)}”</p>` : ""}
        ${r.heard ? `<p class="muted">Heard about us: <b>${R.esc(R.heardLabel(r.heard))}</b></p>` : ""}
        ${trackHtml(r)}
        <div class="actions">
          <button class="btn small" data-act="quote">Open in quote builder</button>
          <button class="btn small" data-act="${r.status === "done" ? "reopen" : "done"}">${r.status === "done" ? "Mark as new" : "Mark as finished"}</button>
          <button class="btn small danger" data-act="delete">Delete</button>
        </div>
      </article>`;
    }).join("") : `<div class="empty">${showDone ? "No requests yet." : "No new requests."}</div>`;
  }
  $("show-done").addEventListener("change", renderRequests);
  $("reload-req").addEventListener("click", loadRequests);
  $("req-list").addEventListener("click", async e => {
    const sb = e.target.closest("[data-stage]");
    if (sb) {
      const card = sb.closest("[data-id]"), msg = card.querySelector("[data-msg]");
      if (sb.dataset.stage === "completed") { const f = card.querySelector("[data-complete]"); f.hidden = false; f.querySelector('[data-k="revenue"]').focus(); return; }
      if (sb.dataset.stage === "canceled") { const f = card.querySelector("[data-lost]"); f.hidden = false; f.querySelector("button").focus(); return; }
      try { await patchReq(card.dataset.id, { stage: sb.dataset.stage }); loadRequests(); } catch (err) { say(msg, err.message); }
      return;
    }
    const lr = e.target.closest("[data-lost-reason]");
    if (lr) {
      const card = lr.closest("[data-id]"), msg = card.querySelector("[data-msg]");
      try { await patchReq(card.dataset.id, { stage: "canceled", lostReason: lr.dataset.lostReason }); loadRequests(); } catch (err) { say(msg, err.message); }
      return;
    }
    const b = e.target.closest("[data-act]"); if (!b) return;
    if (b.dataset.act === "text" || b.dataset.act === "call") return; // the link opens the phone or texting app by itself
    const card = b.closest("[data-id]"); const r = requests.find(x => x.id === card.dataset.id);
    if (b.dataset.act === "lost-open") { const f = card.querySelector("[data-lost]"); f.hidden = false; f.querySelector("button").focus(); return; }
    if (b.dataset.act === "lost-cancel") { card.querySelector("[data-lost]").hidden = true; return; }
    if (b.dataset.act === "complete-cancel") { card.querySelector("[data-complete]").hidden = true; return; }
    if (b.dataset.act === "complete") {
      const f = card.querySelector("[data-complete]"), msg = card.querySelector("[data-msg]");
      const days = f.querySelector('[data-k="days"]').value, revenue = f.querySelector('[data-k="revenue"]').value;
      if (revenue.trim() === "") { say(msg, "Enter the confirmed total charged, from the contract."); return; }
      try { await patchReq(r.id, { stage: "completed", rentalDays: Number(days), revenue: Number(revenue) }); loadRequests(); } catch (err) { say(msg, err.message); }
      return;
    }
    if (b.dataset.act === "review-copy" || b.dataset.act === "review-sent") {
      if (b.dataset.act === "review-copy") { try { await navigator.clipboard.writeText(reviewMessage(r)); b.textContent = "Copied"; } catch { prompt("Copy this message:", reviewMessage(r)); } }
      try { await patchReq(r.id, { reviewAsked: true }); r.reviewAskedAt = new Date().toISOString(); } catch {}
      if (b.dataset.act === "review-copy") setTimeout(() => renderRequests(), 1200);
      return;
    }
    if (b.dataset.act === "quote") {
      builder.reset();
      // replace the blank option with the request's options
      const rows = r.options || [];
      // Each saved option comes back as it was: vehicle or custom price, length, model, fee choices.
      rows.forEach(o => builder.addSaved(o));
      $("q-name").value = r.name; $("q-combined").checked = !!r.combined;
      linkedReq = r; linkedAuto = false;
      updateEmail(null, rows.length);
      document.querySelector('[data-tab="quotes"]').click();
      return;
    }
    if (b.dataset.act === "delete") {
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Click again to delete"; return; }
      await api(`/api/requests/${encodeURIComponent(r.id)}`, { method: "DELETE" });
    } else {
      await api(`/api/requests/${encodeURIComponent(r.id)}`, { method: "PATCH", body: { status: b.dataset.act === "done" ? "done" : "new" } });
    }
    loadRequests();
  });

  /* Photos and logos straight from a phone: shrink them before uploading so any size works and the
     site stays fast. Photos: at most 1400 px, JPEG. Logos: kept as they are when small, else at most
     800 px as PNG (keeps a transparent background). */
  async function imageData(f, kind) {
    if (!f || !/^image\//.test(f.type)) throw new Error("Pick a photo (JPG, PNG, WebP or a phone photo).");
    const asUrl = blob => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
    const logo = kind === "logo";
    if (/^image\/(png|jpeg|webp)$/.test(f.type) && f.size <= (logo ? 1_400_000 : 250_000)) return asUrl(f);
    let img;
    try { img = await createImageBitmap(f, { imageOrientation: "from-image" }); }
    catch { img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error("This browser can't open that photo. Try a JPG or PNG.")); i.src = URL.createObjectURL(f); }); }
    const max = logo ? 800 : 1400, w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
    const cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    const g = cv.getContext("2d"); if (!logo) { g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); }
    g.drawImage(img, 0, 0, cv.width, cv.height);
    let out = logo ? cv.toDataURL("image/png") : cv.toDataURL("image/jpeg", 0.78);
    if (out.length > 1_900_000) out = cv.toDataURL("image/jpeg", 0.6); // very detailed image: smaller still
    return out;
  }

  // "Returning customer" on a request card: earlier requests from the same phone or email.
  function returningTag(r) {
    const prev = R.earlierRequests(requests, r); if (!prev.length) return "";
    const rented = prev.filter(x => R.stageOf(x) === "completed").length;
    const dates = prev.map(x => new Date(x.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })).join(", ");
    return `<span class="rtag returning" title="Earlier requests: ${R.esc(dates)}">Returning · ${prev.length} earlier${rented ? `, rented ${rented}×` : ""}</span>`;
  }

  /* Sections editor: used for the main price list and for each partner page's own prices */
  function SectionsEditor(mount, opts) {
    let draft = [];
    const P = opts.prefix;
    function draw() {
      mount.innerHTML = `${draft.length ? "" : `<div class="empty">${R.esc(opts.emptyText || "No prices yet.")}</div>`}
      ${draft.map((sec, si) => `<div class="ed-section">
        <div class="top">
          <div class="field"><label for="${P}-t-${si}">Section title</label><input id="${P}-t-${si}" data-sec="${si}" data-k="title" value="${R.esc(sec.title)}"></div>
          <div class="field"><label for="${P}-k-${si}">Style</label><select id="${P}-k-${si}" data-sec="${si}" data-k="kind">
            <option value="regular" ${sec.kind !== "special" ? "selected" : ""}>Regular price list</option>
            <option value="special" ${sec.kind === "special" ? "selected" : ""}>Specials (highlighted)</option></select></div>
          <button class="btn small danger" data-del-sec="${si}" type="button">Remove section</button>
        </div>
        <div class="field"><label for="${P}-n-${si}">Section note <span class="hint">(optional; {discount} fills in the weekly %)</span></label><input id="${P}-n-${si}" data-sec="${si}" data-k="note" value="${R.esc(sec.note)}"></div>
        ${(sec.items || []).map((it, ii) => `<div class="ed-item">
          <div class="field wide"><label for="${P}-in-${si}-${ii}">Name</label><input id="${P}-in-${si}-${ii}" data-sec="${si}" data-item="${ii}" data-k="name" value="${R.esc(it.name)}"></div>
          <div class="field wide"><label for="${P}-id-${si}-${ii}">Details</label><input id="${P}-id-${si}-${ii}" data-sec="${si}" data-item="${ii}" data-k="detail" value="${R.esc(it.detail)}" placeholder="Models or who it's for"></div>
          <div class="field"><label for="${P}-ip-${si}-${ii}">Daily $</label><input id="${P}-ip-${si}-${ii}" type="number" min="0" step="0.01" data-sec="${si}" data-item="${ii}" data-k="daily" value="${R.esc(it.daily)}"></div>
          <div class="field"><label for="${P}-iw-${si}-${ii}">7-day $ <span class="hint">blank = ${R.esc(String(Number(R.settingsOf(site).weeklyDiscount) || 0))}% off</span></label><input id="${P}-iw-${si}-${ii}" type="number" min="0" step="0.01" data-sec="${si}" data-item="${ii}" data-k="weekly" value="${R.esc(it.weekly ?? "")}" placeholder="${Number(it.daily) > 0 ? R.esc(R.fmt(R.round2(Number(it.daily) * 7 * (1 - (Number(R.settingsOf(site).weeklyDiscount) || 0) / 100))).slice(1)) : ""}" title="Leave blank to use the weekly discount from Business info. A price typed here always wins over the %." ${it.noWeekly ? "disabled" : ""}></div>
          <button class="btn small danger" type="button" data-del-item="${si}-${ii}">Remove</button>
          <div class="opt actions">
            <span class="ed-photo">${R.itemPhoto(it) ? `<img src="${R.esc(R.itemPhoto(it))}" alt="">` : `<span class="muted">No photo</span>`}</span>
            <label class="btn small" style="cursor:pointer">Change photo<input type="file" accept="image/*" data-photo-for="${si}-${ii}" hidden></label>
            ${R.itemPhoto(it) ? `<button class="btn small ghost" type="button" data-photo-clear="${si}-${ii}">No photo</button>` : ""}
            ${it.photo !== undefined ? `<button class="btn small ghost" type="button" data-photo-default="${si}-${ii}">Use standard photo</button>` : ""}
            ${it.photo === undefined && R.itemPhoto(it) ? `<span class="photo-stock" title="Photos of your own vehicles usually get more requests than stock pictures.">Stock photo · add your own</span>` : ""}
            <label class="check" style="margin:0"><input type="checkbox" data-sec="${si}" data-item="${ii}" data-k="noWeekly" ${it.noWeekly ? "checked" : ""}> Daily price only (no weekly discount)</label>
            ${sec.kind === "special" ? `<div class="field" style="margin:0;min-width:160px"><label for="${P}-it-${si}-${ii}">Badge</label><input id="${P}-it-${si}-${ii}" data-sec="${si}" data-item="${ii}" data-k="tag" value="${R.esc(it.tag || "")}" placeholder="Special"></div>` : ""}
          </div>
        </div>`).join("")}
        <div><button class="btn small" type="button" data-add-item="${si}">+ Add price</button></div>
      </div>`).join("")}
      <div class="actions">
        <button class="btn" type="button" data-add-sec="special">+ Add specials section</button>
        <button class="btn" type="button" data-add-sec="regular">+ Add regular price section</button>
      </div>
      ${opts.save ? `<div class="sticky-save">
        <span data-msg role="status"></span>
        <button class="btn ghost" type="button" data-undo>Undo changes</button>
        <button class="btn primary" type="button" data-save>${R.esc(opts.saveLabel || "Save prices")}</button>
      </div>` : ""}`;
    }
    function change(el) {
      const sec = draft[+el.dataset.sec];
      const target = el.dataset.item !== undefined ? sec.items[+el.dataset.item] : sec;
      const k = el.dataset.k;
      if (el.type === "checkbox") target[k] = el.checked;
      else if (k === "daily") target[k] = el.value === "" ? 0 : Number(el.value);
      else if (k === "weekly") target[k] = el.value === "" ? "" : Number(el.value);
      else target[k] = el.value;
      if (k === "kind" || k === "noWeekly") draw();
    }
    mount.addEventListener("input", e => { if (e.target.dataset.sec !== undefined && e.target.type !== "checkbox" && e.target.tagName !== "SELECT") change(e.target); });
    mount.addEventListener("change", e => { if (e.target.dataset.sec !== undefined && (e.target.type === "checkbox" || e.target.tagName === "SELECT")) change(e.target); });
    mount.addEventListener("change", async e => {
      const f = e.target.dataset.photoFor && e.target.files[0]; if (!f) return;
      const [si, ii] = e.target.dataset.photoFor.split("-").map(Number);
      e.target.value = "";
      try { const dataUrl = await imageData(f, "photo"); const { file } = await api("/api/logos", { method: "POST", body: { dataUrl } }); draft[si].items[ii].photo = file; draw(); }
      catch (err) { alertInline(err.message); }
    });
    mount.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b || !mount.contains(b)) return;
      if (b.dataset.photoClear) { const [si, ii] = b.dataset.photoClear.split("-").map(Number); draft[si].items[ii].photo = ""; return draw(); }
      if (b.dataset.photoDefault) { const [si, ii] = b.dataset.photoDefault.split("-").map(Number); delete draft[si].items[ii].photo; return draw(); }
      const blank = kind => ({ id: uid(), name: "", detail: "", daily: 0, weekly: "", noWeekly: false, tag: kind === "special" ? "Special" : "" });
      if (b.dataset.addItem !== undefined) { const s = draft[+b.dataset.addItem]; s.items.push(blank(s.kind)); draw(); }
      else if (b.dataset.delItem) { const [si, ii] = b.dataset.delItem.split("-").map(Number); draft[si].items.splice(ii, 1); draw(); }
      else if (b.dataset.delSec !== undefined) {
        if (b.dataset.armed) { draft.splice(+b.dataset.delSec, 1); draw(); }
        else { b.dataset.armed = "1"; b.textContent = "Click again to remove"; }
      }
      else if (b.dataset.addSec) {
        const kind = b.dataset.addSec;
        draft.push({ id: uid(), title: kind === "special" ? (opts.specialTitle || "Specials") : "Regular pricing", kind, note: "", items: [blank(kind)] });
        draw();
      }
      else if (b.dataset.undo !== undefined) self.reset();
      else if (b.dataset.save !== undefined) {
        const msg = mount.querySelector("[data-msg]");
        b.disabled = true; msg.className = ""; msg.textContent = "Saving…";
        try { await opts.save(self.value()); self.reset(); const m2 = mount.querySelector("[data-msg]"); say(m2, "Saved. The visitor site is updated.", true); }
        catch (err) { say(msg, err.message); b.disabled = false; }
      }
    });
    const self = {
      reset() { draft = JSON.parse(JSON.stringify(opts.getSections() || [])); draw(); },
      value() { return draft.map(s => Object.assign({}, s, { items: (s.items || []).filter(it => String(it.name).trim()) })); }
    };
    return self;
  }

  const mainEditor = SectionsEditor($("price-editor"), {
    prefix: "m",
    getSections: () => site.sections,
    save: sections => saveSite(Object.assign({}, site, { sections })),
    emptyText: "No prices yet. Add a specials section or a regular price list."
  });
  function renderPriceEditor() { mainEditor.reset(); drawBooked(); drawSeasons(); }
  // Booked up right now: one checkbox per vehicle name (the same name on every page counts as one).
  function drawBooked() {
    const on = new Set(R.settingsOf(site).bookedUp || []), names = new Map();
    R.allSections(site).forEach(sec => (sec.items || []).forEach(it => { const k = String(it.name || "").trim().toLowerCase(); if (k && !names.has(k)) names.set(k, it.name.trim()); }));
    const until = R.settingsOf(site).bookedUntil || {};
    $("booked-list").innerHTML = names.size ? [...names].map(([k, n]) => `<div class="booked-row"><label class="check"><input type="checkbox" data-booked="${R.esc(k)}" ${on.has(k) ? "checked" : ""}> ${R.esc(n)}</label>${on.has(k) ? `<label class="booked-until">Available again <input type="date" data-until="${R.esc(k)}" value="${R.esc(until[k] || "")}" min="${R.localToday()}" aria-label="${R.esc(n)}: available again on"></label>` : ""}</div>`).join("") : `<p class="muted">No vehicles yet.</p>`;
  }
  // Saves wait their turn (typing a date can fire several changes quickly), and each one saves what
  // the boxes show at that moment.
  let bookedChain = Promise.resolve();
  $("booked-list").addEventListener("change", () => { bookedChain = bookedChain.then(saveBooked, saveBooked); });
  async function saveBooked() {
    const bookedUp = [...$("booked-list").querySelectorAll("[data-booked]:checked")].map(x => x.dataset.booked);
    const bookedUntil = {}; $("booked-list").querySelectorAll("[data-until]").forEach(x => { if (x.value && bookedUp.includes(x.dataset.until)) bookedUntil[x.dataset.until] = x.value; });
    try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { bookedUp, bookedUntil }) })); drawBooked(); say($("booked-out"), bookedUp.length ? `Saved. ${bookedUp.length} booked up.` : "Saved. Everything is available.", true); drawBooked(); }
    catch (err) { say($("booked-out"), err.message); drawBooked(); }
  }

  /* Date pricing (Prices): holidays and busy weeks. */
  function seasonRow(x) {
    x = x || { name: "", from: "", to: "", pct: "" };
    const d = document.createElement("div"); d.className = "season-row";
    d.innerHTML = `<input data-k="name" maxlength="60" placeholder="Name, e.g. Holiday pricing" value="${R.esc(x.name)}" aria-label="Name">
      <label>From <input type="date" data-k="from" value="${R.esc(x.from)}"></label><label>To <input type="date" data-k="to" value="${R.esc(x.to)}"></label>
      <label><input type="number" data-k="pct" min="-50" max="100" step="1" value="${R.esc(x.pct)}" aria-label="Percent change" style="width:80px"> %</label>
      <button type="button" class="btn small ghost" data-del aria-label="Remove these dates">Remove</button>`;
    $("season-list").appendChild(d);
  }
  function drawSeasons() {
    $("season-list").innerHTML = "";
    const list = (R.settingsOf(site).seasons || []);
    if (list.length) list.forEach(seasonRow); else $("season-list").innerHTML = `<p class="muted" data-empty>No date pricing. Every day uses the regular prices.</p>`;
  }
  $("season-add").addEventListener("click", () => { const e = $("season-list").querySelector("[data-empty]"); if (e) e.remove(); seasonRow(); $("season-list").lastElementChild.querySelector("input").focus(); });
  $("season-list").addEventListener("click", e => { const b = e.target.closest("[data-del]"); if (b) b.closest(".season-row").remove(); });
  $("season-save").addEventListener("click", async () => {
    const rows = [...$("season-list").querySelectorAll(".season-row")].map(r => Object.fromEntries([...r.querySelectorAll("[data-k]")].map(i => [i.dataset.k, i.type === "number" ? Number(i.value) : i.value.trim()])));
    const bad = rows.find(r => !r.from || !r.to || !r.pct);
    if (bad) { say($("season-out"), "Each row needs a From date, a To date and a percent (like 15 or -10)."); return; }
    if (rows.some(r => r.pct > 100 || r.pct < -50)) { say($("season-out"), "Keep the percent between -50 and +100."); return; }
    try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { seasons: rows }) })); drawSeasons(); say($("season-out"), rows.length ? `Saved. ${rows.length} date range${rows.length === 1 ? "" : "s"}.` : "Saved. No date pricing.", true); }
    catch (err) { say($("season-out"), err.message); }
  });

  /* Busy-day pricing: on/off and two steps; a preview of the days that would go up. */
  async function drawSurge() {
    const sg = R.settingsOf(site).surge || {}, steps = sg.steps && sg.steps.length ? sg.steps : [{ at: 75, pct: 10 }, { at: 90, pct: 20 }];
    $("surge-on").checked = !!sg.on;
    $("surge-at1").value = (steps[0] || {}).at || 75; $("surge-pct1").value = (steps[0] || {}).pct || 10;
    $("surge-at2").value = (steps[1] || {}).at || ""; $("surge-pct2").value = (steps[1] || {}).pct || "";
    let d; try { d = await api("/api/busy-days"); } catch { $("surge-preview").textContent = ""; return; }
    const nice = iso => R.parseDate(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
    // Runs of days in a row with the same increase, per vehicle: "Adventure Vehicle: Dec 29 – Jan 20, +20%".
    const runs = [];
    for (const x of [...d.days].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : a.date < b.date ? -1 : 1)) {
      const r = runs[runs.length - 1];
      if (r && r.name === x.name && r.pct === x.pct && R.addDaysIso(r.to, 1) === x.date) r.to = x.date; else runs.push({ name: x.name, pct: x.pct, from: x.date, to: x.date });
    }
    runs.sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
    $("surge-preview").innerHTML = runs.length
      ? `<p class="muted" style="margin:10px 0 4px">${d.on ? "Going up now" : "Would go up (it's off)"}, next 60 days:</p><ul>${runs.slice(0, 25).map(r => `<li><b>${R.esc(r.name)}</b>: ${R.esc(nice(r.from))}${r.to !== r.from ? ` – ${R.esc(nice(r.to))}` : ""} → <b>+${r.pct}%</b></li>`).join("")}</ul>${runs.length > 25 ? `<p class="muted">…and ${runs.length - 25} more.</p>` : ""}`
      : `<p class="muted" style="margin:10px 0 0">No busy days in the next 60 days at these levels (from the fleet calendar's counts).</p>`;
  }
  $("surge-save").addEventListener("click", async () => {
    const n = id => Number($(id).value) || 0;
    const steps = [{ at: n("surge-at1"), pct: n("surge-pct1") }, { at: n("surge-at2"), pct: n("surge-pct2") }].filter(x => x.at > 0 && x.pct > 0);
    if (!steps.length) return say($("surge-out"), "Fill in at least one step, like 75% booked → +10%.");
    if (steps.some(x => x.at > 100 || x.pct > 100)) return say($("surge-out"), "Keep both numbers between 1 and 100.");
    if (steps.length === 2 && steps[1].at <= steps[0].at) return say($("surge-out"), "The second step needs a higher % booked than the first.");
    try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { surge: { on: $("surge-on").checked, steps } }) })); say($("surge-out"), $("surge-on").checked ? "Saved. Busy-day pricing is on." : "Saved. Busy-day pricing is off.", true); drawSurge(); }
    catch (err) { say($("surge-out"), err.message); }
  });

  /* Business info */
  function fillBiz() {
    const st = R.settingsOf(site);
    document.querySelectorAll("#biz-form [data-s]").forEach(el => el.value = el.dataset.s === "dealerUrl" ? R.dealerUrlOf(st) : st[el.dataset.s] ?? "");
    $("b-priceNoticeOn").checked = !st.priceNoticeOff;
    $("b-decor").value = st.decor === "off" ? "off" : "auto";
    $("b-liveWeather").checked = st.liveWeather !== false;
    $("b-snowToday").checked = !!st.snowDay && st.snowDay === R.storeNow().iso;
    $("cf-list").innerHTML = ""; (Array.isArray(st.customFees) ? st.customFees : []).forEach(cfRow);
  }
  // Custom fees editor (Business info): one row per fee.
  function cfRow(f) {
    f = f || { id: "", name: "", amount: "", kind: "rental", taxable: false, auto: false };
    const row = document.createElement("div"); row.className = "cf-row"; row.dataset.id = f.id || "";
    row.innerHTML = `<input data-cf="name" placeholder="Fee name, e.g. Additional driver" maxlength="60" value="${R.esc(f.name)}" aria-label="Fee name">
      <input data-cf="amount" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Set per quote" value="${f.ask ? "" : R.esc(f.amount)}" aria-label="Amount (blank = you type it on each quote)">
      <select data-cf="kind" aria-label="How it's charged">${Object.entries(R.FEE_KINDS).map(([k, l]) => `<option value="${k}" ${f.kind === k ? "selected" : ""}>${R.esc(l)}</option>`).join("")}</select>
      <label class="check"><input type="checkbox" data-cf="taxable" ${f.taxable ? "checked" : ""}> Taxed</label>
      <label class="check"><input type="checkbox" data-cf="auto" ${f.auto ? "checked" : ""}> Every quote</label>
      <button class="btn small ghost" type="button" data-cf-del aria-label="Remove this fee">Remove</button>`;
    $("cf-list").appendChild(row);
    return row;
  }
  $("cf-add").addEventListener("click", () => cfRow().querySelector('[data-cf="name"]').focus());
  $("cf-list").addEventListener("click", e => { if (e.target.closest("[data-cf-del]")) e.target.closest(".cf-row").remove(); });
  function cfRead() {
    const used = new Set();
    return [...$("cf-list").querySelectorAll(".cf-row")].map(row => {
      const v = k => row.querySelector(`[data-cf="${k}"]`);
      const name = v("name").value.trim(), amount = Number(v("amount").value);
      if (!name) return null;
      const ask = !(amount > 0); // blank amount: you type the price on each quote
      let id = row.dataset.id || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 20) || "fee";
      while (used.has(id)) id += "x"; used.add(id);
      return { id, name, amount: ask ? 0 : amount, kind: v("kind").value, taxable: v("taxable").checked, auto: ask ? false : v("auto").checked, ...(ask ? { ask: true } : {}) };
    }).filter(Boolean);
  }
  $("biz-form").addEventListener("submit", async e => {
    e.preventDefault();
    const settings = Object.assign({}, site.settings);
    document.querySelectorAll("#biz-form [data-s]").forEach(el => {
      settings[el.dataset.s] = el.type === "number" ? (el.value === "" ? 0 : Number(el.value)) : el.value.trim();
    });
    settings.customFees = cfRead();
    settings.priceNoticeOff = !$("b-priceNoticeOn").checked;
    settings.snowDay = $("b-snowToday").checked ? R.storeNow().iso : "";
    settings.liveWeather = $("b-liveWeather").checked;
    try {
      await saveSite(Object.assign({}, site, { settings }));
      // The Google code box: say so if what was pasted wasn't recognised (the site keeps only the code).
      const gTyped = settings.googleVerify, gKept = site.settings.googleVerify || "";
      if (gTyped && !gKept) say($("biz-out"), "Saved, but the Google Search Console code wasn't recognised. In Search Console choose \"HTML tag\", click Copy, and paste the whole line again.");
      else say($("biz-out"), gTyped && gKept ? `Saved. Google Search Console code is on the site (${gKept.slice(0, 6)}…). Now click Verify in Search Console.` : "Saved.", true);
      $("b-googleVerify").value = gKept;
      renderPriceEditor(); renderPartners();
    }
    catch (err) { say($("biz-out"), err.message); }
  });

  /* QR codes */
  function qrMatrix(text) {
    const q = window.qrcode(0, "M"); q.addData(text); q.make();
    const n = q.getModuleCount();
    return { n, dark: (r, c) => q.isDark(r, c) };
  }
  function qrSvg(text) {
    const { n, dark } = qrMatrix(text), m = 4, size = n + m * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code for ${R.esc(text)}"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  function qrPng(text, px = 1200) {
    const { n, dark } = qrMatrix(text), m = 4, size = n + m * 2, cell = Math.floor(px / size);
    const cv = document.createElement("canvas"); cv.width = cv.height = cell * size;
    const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) g.fillRect((c + m) * cell, (r + m) * cell, cell, cell);
    return cv.toDataURL("image/png");
  }
  function downloadQr(url, name) {
    const a = document.createElement("a");
    // QR codes carry ?src=qr so the visit counts show how many people came from a printed code.
    try { const u = new URL(url, location.origin); u.searchParams.set("src", "qr"); url = u.href; } catch {}
    a.href = qrPng(url); a.download = `qr-${name || "rental-rates"}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function printSign(url, p) {
    const st = R.settingsOf(site);
    const view = R.pageView(site, p ? p.slug : "");
    const specials = view.sections.filter(s => s.kind === "special").flatMap(s => s.items).slice(0, 4);
    const title = p ? (p.headline || R.ratesTitle(p.label)) : "Rental Rates";
    const logo = p && p.logo ? `<img class="logo" src="${location.origin}/logos/${R.esc(p.logo)}" alt="">` : "";
    const w = window.open("", "_blank");
    if (!w) { alertInline("Your browser blocked the print window. Allow pop-ups for this site and try again."); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${R.esc(title)}</title>
      <style>
        @page { size: letter; margin: 0.6in; }
        body { font-family: Arial, Helvetica, sans-serif; color: #111; text-align: center; margin: 0; }
        .biz { font-size: 20px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #0e6b74; margin-top: 10px; }
        h1 { font-size: 44px; margin: 10px 0 6px; line-height: 1.05; }
        .msg { font-size: 18px; color: #333; margin: 0 auto 18px; max-width: 6in; }
        .qr { width: 4in; height: 4in; margin: 10px auto; }
        .qr svg { width: 100%; height: 100%; }
        .scan { font-size: 22px; font-weight: 700; margin: 6px 0 2px; }
        .url { font-size: 18px; font-family: monospace; margin-bottom: 22px; }
        .specials { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; margin: 0 auto 18px; }
        .sp { border: 3px solid #f2b707; border-radius: 12px; padding: 10px 16px; min-width: 2in; }
        .sp b { display: block; font-size: 16px; }
        .sp span { font-size: 28px; font-weight: 800; }
        .contact { font-size: 16px; color: #333; white-space: pre-line; }
        .logo { display: block; max-height: 1.1in; max-width: 3.5in; margin: 0 auto 6px; object-fit: contain; }
      </style></head><body>
      ${logo}
      <div class="biz">${R.esc(st.businessName || "")}</div>
      <h1>${R.esc(title)}</h1>
      ${p && p.message ? `<p class="msg">${R.esc(p.message)}</p>` : ""}
      ${specials.length ? `<div class="specials">${specials.map(it => `<div class="sp"><b>${R.esc(it.name)}</b><span>${R.fmt(R.rates(it, st).daily)}</span>/day</div>`).join("")}</div>` : ""}
      <div class="qr">${qrSvg(url)}</div>
      <div class="scan">Scan for prices and a free estimate</div>
      <div class="url">${R.esc(url.replace(/^https?:\/\//, ""))}</div>
      <div class="contact">${R.esc([st.phone, st.address, ...R.hoursLines(st.hours)].filter(Boolean).join("\n"))}</div>
      </body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 300);
  }

  /* Partner pages: categories (e.g. Body shop) and their locations (e.g. ABC Collision) */
  const RESERVED = ["staff", "api", "vendor", "logos", "healthz", "desk", "brochure", "es", "offline"];
  const slugify = v => String(v || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const pageUrl = slug => `${location.origin}/${slug || ""}`;
  const allSlugs = () => (site.partners || []).flatMap(c => [c.slug, ...(c.locations || []).map(l => l.slug)]);
  let editing = null;   // { type: "cat" | "loc", cat: slug, loc: slug, isNew }
  let draft = null;     // copy of the category or location being edited
  let pageEditor = null;

  const priceSummary = sections => {
    const items = (sections || []).flatMap(s => s.items || []);
    if (!items.length) return "";
    const st = R.settingsOf(site);
    return items.slice(0, 2).map(i => `${i.name} ${R.fmt(R.rates(i, st).daily)}/day`).join(" · ") + (items.length > 2 ? ` · +${items.length - 2} more` : "");
  };
  const linkActions = (slug, name) => `
    <button class="btn small" type="button" data-act="copy" data-url="${R.esc(pageUrl(slug))}">Copy link</button>
    <button class="btn small" type="button" data-act="png" data-url="${R.esc(pageUrl(slug))}" data-name="${R.esc(slug || "main")}">Download QR code</button>
    <button class="btn small" type="button" data-act="print" data-slug="${R.esc(slug)}">Print sign</button>
    <span class="desk-links"><span class="dl-label"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/></svg> Kiosk</span>
      <a class="dl-act" href="${R.esc(deskUrl(slug))}" target="_blank" rel="noopener">Open</a>
      <button class="dl-act" type="button" data-act="copy" data-url="${R.esc(deskUrl(slug))}">Copy link</button>
      <button class="dl-act" type="button" data-act="png" data-url="${R.esc(deskUrl(slug))}" data-name="${R.esc((slug || "main") + "-kiosk")}">QR code</button></span>
    <span class="desk-links"><span class="dl-label"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/></svg> Brochure</span>
      <a class="dl-act" href="${R.esc(broUrl(slug))}" target="_blank" rel="noopener">Open</a>
      <a class="dl-act" href="${R.esc(broUrl(slug))}?print=1" target="_blank" rel="noopener">Print</a>
      <button class="dl-act" type="button" data-act="copy" data-url="${R.esc(broUrl(slug))}">Copy link</button>
      <button class="dl-act" type="button" data-act="png" data-url="${R.esc(broUrl(slug))}" data-name="${R.esc((slug || "main") + "-brochure")}">QR code</button></span>`;
  const deskUrl = slug => `${location.origin}/${slug ? slug + "/" : ""}desk`;
  const broUrl = slug => `${location.origin}/${slug ? slug + "/" : ""}brochure`;

  function catEditorHtml(c) {
    return `<div class="pc-edit">
      <div class="ed-settings">
        <div class="field"><label for="ce-label">Category name</label><input id="ce-label" value="${R.esc(c.label)}" maxlength="60" placeholder="e.g. Body shop"></div>
        <div class="field"><label for="ce-slug">Link ending <span class="hint">(letters, numbers, dashes)</span></label><input id="ce-slug" value="${R.esc(c.slug)}" maxlength="40" placeholder="body-shop"></div>
        <div class="field"><label for="ce-message">Welcome message <span class="hint">(locations use it too unless they have their own)</span></label><textarea id="ce-message" rows="2" maxlength="300">${R.esc(c.message || "")}</textarea></div>
      </div>
      <h4 class="ed-h">Page wording and photo</h4>
      <p class="muted ed-note">This is what visitors read at the top of the page. Locations in this category use it too, with their own name as the headline.</p>
      <div class="ed-settings">
        <div class="field"><label for="ce-badge">Small label above the headline</label><input id="ce-badge" value="${R.esc(c.content.badge)}" maxlength="60" placeholder="e.g. For hotels"></div>
        <div class="field"><label for="ce-headline">Headline</label><input id="ce-headline" value="${R.esc(c.content.headline)}" maxlength="120"></div>
        <div class="field" style="grid-column:1/-1"><label for="ce-sub">Line under the headline</label><input id="ce-sub" value="${R.esc(c.content.sub)}" maxlength="200"></div>
      </div>
      <div class="logo-row">
        <div class="logo-box photo">${R.photoUrl(c.content.photo) ? `<img src="${R.esc(R.photoUrl(c.content.photo))}" alt="Page photo">` : `<span class="muted">No photo</span>`}</div>
        <div class="field" style="margin:0">
          <label for="ce-photo">Page photo <span class="hint">(PNG, JPG or WebP, up to 1.5 MB; wide photos look best)</span></label>
          <input id="ce-photo" type="file" accept="image/*">
          ${c.content.photo ? `<button class="btn small ghost danger" type="button" data-act="photo-remove" style="justify-self:start">Remove photo</button>` : ""}
          <span id="ce-photo-msg" role="status"></span>
        </div>
      </div>
      <div class="ed-settings">
        <div class="field" style="grid-column:1/-1"><label for="ce-benefits">Benefits <span class="hint">(one per line, shown with check marks)</span></label><textarea id="ce-benefits" rows="6">${R.esc(c.content.benefits.join("\n"))}</textarea></div>
        <div class="field"><label for="ce-stepsTitle">Steps title</label><input id="ce-stepsTitle" value="${R.esc(c.content.stepsTitle)}" maxlength="80" placeholder="How it works"></div>
        <div class="field"><label for="ce-steps">Steps <span class="hint">(one per line, numbered)</span></label><textarea id="ce-steps" rows="4">${R.esc(c.content.steps.join("\n"))}</textarea></div>
        <div class="field"><label for="ce-whyTitle">Extra list title <span class="hint">(optional)</span></label><input id="ce-whyTitle" value="${R.esc(c.content.whyTitle)}" maxlength="80" placeholder="Why refer us?"></div>
        <div class="field"><label for="ce-why">Extra list <span class="hint">(one per line)</span></label><textarea id="ce-why" rows="4">${R.esc(c.content.why.join("\n"))}</textarea></div>
        <div class="field"><label for="ce-pricingTitle">Pricing heading</label><input id="ce-pricingTitle" value="${R.esc(c.content.pricingTitle)}" maxlength="80" placeholder="e.g. Leisure Rental Pricing"></div>
        <div class="field" style="grid-column:1/-1"><label>Event dates <span class="hint">(optional, for an event page like a festival: the page opens priced for these dates and shows availability for them)</span></label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input id="ce-from" type="date" value="${R.esc(c.content.from || "")}" aria-label="Event starts"> to <input id="ce-to" type="date" value="${R.esc(c.content.to || "")}" aria-label="Event ends"></div></div>
      </div>
      <h4 class="ed-h">Category prices</h4>
      <p class="muted ed-note">Shown on the category page, and on every location in this category that doesn't have its own prices. If there are none, visitors see your regular pricing.</p>
      <div class="editor" id="pe-sections"></div>
      <label class="check"><input type="checkbox" id="ce-main" ${c.alsoMainSpecials ? "checked" : ""}> Also show the main page specials</label>
      <label class="check"><input type="checkbox" id="ce-regular" ${c.alsoRegular ? "checked" : ""}> Also show regular prices</label>
      <label class="check"><input type="checkbox" id="ce-reserve" ${c.reserveOnly ? "checked" : ""}> Reservation only: no prices <span class="hint">(customers on this page see the vehicles, models and availability, and just reserve one; no prices, totals or discounts are shown. For partners who cover the rental.)</span></label>
      <label class="check"><input type="checkbox" id="ce-dealer" ${c.dealerOnly ? "checked" : ""}> Only at Corwin <span class="hint">(hidden from the public website; shown on the dealership kiosk and to staff)</span></label>
      <div class="sticky-save">
        <span id="pe-msg" role="status"></span>
        ${editing.isNew ? "" : `<button class="btn ghost danger" type="button" data-act="delete-cat">Delete category</button>`}
        <button class="btn ghost" type="button" data-act="cancel">Cancel</button>
        <button class="btn primary" type="button" data-act="save-cat">Save category</button>
      </div>
    </div>`;
  }
  function locEditorHtml(l, cat) {
    return `<div class="pc-edit">
      <div class="ed-settings">
        <div class="field"><label for="le-name">Business name</label><input id="le-name" value="${R.esc(l.name)}" maxlength="80" placeholder="e.g. ABC Collision"></div>
        <div class="field"><label for="le-slug">Link ending <span class="hint">(letters, numbers, dashes)</span></label><input id="le-slug" value="${R.esc(l.slug)}" maxlength="40" placeholder="abc-collision"></div>
        <div class="field"><label for="le-headline">Page headline</label><input id="le-headline" value="${R.esc(l.headline || "")}" maxlength="100" placeholder="${R.esc((l.name || "Business") + " customer rental rates")}"></div>
        <div class="field"><label for="le-message">Welcome message <span class="hint">(blank = the category's)</span></label><textarea id="le-message" rows="2" maxlength="300" placeholder="${R.esc(cat.message || "")}">${R.esc(l.message || "")}</textarea></div>
      </div>
      <h4 class="ed-h">Business details <span class="hint">(staff only, never shown on the page)</span></h4>
      <div class="ed-settings">
        <div class="field"><label for="le-contact">Contact person</label><input id="le-contact" value="${R.esc(l.contact || "")}" maxlength="80"></div>
        <div class="field"><label for="le-phone">Phone</label><input id="le-phone" type="tel" value="${R.esc(l.phone || "")}" maxlength="40"></div>
        <div class="field"><label for="le-email">Email</label><input id="le-email" type="email" value="${R.esc(l.email || "")}" maxlength="120"></div>
        <div class="field"><label for="le-notes">Notes</label><textarea id="le-notes" rows="2" maxlength="1000">${R.esc(l.notes || "")}</textarea></div>
      </div>
      <label class="check"><input type="checkbox" id="le-active" ${l.active === false ? "" : "checked"}> Active partner <span class="hint">(unticked: hidden from report filters and staff lists; the link and QR code keep working)</span></label>
      <div class="logo-row">
        <div class="logo-box">${l.logo ? `<img src="/logos/${R.esc(l.logo)}" alt="${R.esc(l.name)} logo">` : `<span class="muted">No logo</span>`}</div>
        <div class="field" style="margin:0">
          <label for="le-logo">Logo <span class="hint">(PNG, JPG or WebP, up to 1.5 MB)</span></label>
          <input id="le-logo" type="file" accept="image/*">
          ${l.logo ? `<button class="btn small ghost danger" type="button" data-act="logo-remove" style="justify-self:start">Remove logo</button>` : ""}
          <span id="le-logo-msg" role="status"></span>
        </div>
      </div>
      <h4 class="ed-h">Prices</h4>
      <label class="check"><input type="radio" name="le-prices" value="cat" ${l.useOwnPrices ? "" : "checked"}> Use the ${R.esc(cat.label)} category prices${priceSummary(cat.sections) ? ` <span class="muted">(${R.esc(priceSummary(cat.sections))})</span>` : ""}</label>
      <label class="check"><input type="radio" name="le-prices" value="own" ${l.useOwnPrices ? "checked" : ""}> Give this location its own prices</label>
      ${l.useOwnPrices ? `<div class="editor" id="pe-sections"></div>` : ""}
      <div class="sticky-save">
        <span id="pe-msg" role="status"></span>
        ${editing.isNew ? "" : `<button class="btn ghost danger" type="button" data-act="delete-loc">Delete location</button>`}
        <button class="btn ghost" type="button" data-act="cancel">Cancel</button>
        <button class="btn primary" type="button" data-act="save-loc">Save location</button>
      </div>
    </div>`;
  }

  /* Partner sign-ups (from /partner): approve creates the business's page in a category. */
  let suData = { signups: [], kinds: [] };
  const SU_STATUS = { new: "New", approved: "Approved", declined: "Declined" };
  async function loadSignups() { try { suData = await api("/api/partner-signups"); drawSignups(); } catch {} }
  function drawSignups() {
    const list = suData.signups || [], fresh = list.filter(x => x.status === "new");
    $("su-box").hidden = !list.length;
    $("su-count").hidden = !fresh.length; $("su-count").textContent = fresh.length;
    $("links-badge").hidden = !fresh.length; $("links-badge").textContent = fresh.length;
    const cats = site.partners || [], kindName = s => s.kind === "other" ? (s.kindOther || "Other business") : ((cats.find(c => c.slug === s.kind) || {}).label || s.kind);
    $("su-list").innerHTML = list.slice(0, 40).map(s => `<article class="su-item ${R.esc(s.status)}" data-su="${R.esc(s.id)}">
      <div class="su-main"><b>${R.esc(s.business)}</b> <span class="sp-state ${s.status === "new" ? "good" : "muted"}">${SU_STATUS[s.status] || s.status}</span>
        <div class="muted">${R.esc(kindName(s))} · ${R.esc(new Date(s.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }))}${s.volume ? ` · ${R.esc(s.volume)} customers a month` : ""}</div>
        <div>${R.esc(s.contact)}${s.role ? ` (${R.esc(s.role)})` : ""}${s.phone ? ` · <a href="tel:${R.esc(s.phone.replace(/[^\d+]/g, ""))}">${R.esc(s.phone)}</a>` : ""}${s.email ? ` · <a href="mailto:${R.esc(s.email)}">${R.esc(s.email)}</a>` : ""}</div>
        ${s.address ? `<div class="muted">${R.esc(s.address)}</div>` : ""}${s.message ? `<div class="su-msg">${R.esc(s.message)}</div>` : ""}
        ${s.picture ? `<div class="su-pic"><img src="/api/partner-signups/${R.esc(s.id)}/picture" alt="Picture from ${R.esc(s.business)}" loading="lazy"><span class="muted">${s.status === "new" ? "Their picture. Approve makes it the logo on their page, brochure and kiosk (you can change it later)." : "Their picture"}</span></div>` : ""}
        ${s.status === "approved" && s.slug ? `<div class="su-done">Page made: <a href="${R.esc(pageUrl(s.slug))}" target="_blank" rel="noopener">${R.esc(pageUrl(s.slug))}</a> · <a href="${R.esc(pageUrl(s.slug))}/brochure" target="_blank" rel="noopener">Brochure</a> · find it under ${R.esc((cats.find(c => c.slug === s.category) || {}).label || "its category")} below to add their logo.</div>` : ""}
      </div>
      <div class="su-acts">${s.status === "new" ? `<label class="su-cat">Category <select data-su-cat>${cats.filter(c => (suData.kinds || []).some(k => k.slug === c.slug)).map(c => `<option value="${R.esc(c.slug)}" ${c.slug === s.kind ? "selected" : ""}>${R.esc(c.label)}</option>`).join("")}</select></label>
        <button class="btn small primary" type="button" data-su-act="approve">Approve: make their page</button><button class="btn small" type="button" data-su-act="decline">Decline</button>` : ""}
        <button class="btn small ghost danger" type="button" data-su-act="delete">Delete</button></div>
    </article>`).join("");
  }
  $("su-list").addEventListener("click", async e => {
    const b = e.target.closest("[data-su-act]"); if (!b) return;
    const card = b.closest("[data-su]"), id = card.dataset.su, s = (suData.signups || []).find(x => x.id === id); if (!s) return;
    try {
      if (b.dataset.suAct === "approve") {
        const cat = card.querySelector("[data-su-cat]").value;
        if (!confirm(`Make a partner page for "${s.business}" with the ${((site.partners || []).find(c => c.slug === cat) || {}).label} prices?`)) return;
        const r = await api(`/api/partner-signups/${id}/approve`, { method: "POST", body: { category: cat } });
        site = r.site; builder.setSite(R.staffView(site)); suData.signups = r.signups; drawSignups(); renderPartners();
        say($("su-out"), `Done. ${s.business}'s page is ${pageUrl(r.slug)}. Their brochure and QR code are ready in the list below.`, true);
      }
      if (b.dataset.suAct === "decline" && confirm(`Decline "${s.business}"? (Nothing is sent to them; let them know yourself.)`)) { suData.signups = (await api(`/api/partner-signups/${id}/decline`, { method: "POST", body: {} })).signups; drawSignups(); }
      if (b.dataset.suAct === "delete" && confirm(`Delete the sign-up from "${s.business}"?`)) { suData.signups = (await api(`/api/partner-signups/${id}`, { method: "DELETE" })).signups; drawSignups(); }
    } catch (err) { say($("su-out"), err.message, false); }
  });

  function renderPartners() {
    const cats = (site.partners || []).slice();
    if (editing && editing.type === "cat" && editing.isNew) cats.push(draft);
    const isEd = (type, cat, loc) => editing && editing.type === type && editing.cat === cat && (type === "cat" || editing.loc === loc);
    const html = [`<article class="partner-card">
      <div class="pc-top"><div class="qr">${qrSvg(pageUrl(""))}</div>
        <div class="pc-info"><h3>Main visitor page</h3><a class="link-url" href="${R.esc(pageUrl(""))}" target="_blank" rel="noopener">${R.esc(pageUrl(""))}</a>
          <p class="muted">Your regular prices and specials.</p><div class="actions">${linkActions("", "Main")}</div></div></div>
    </article>`];
    cats.forEach(c => {
      const catKey = editing && editing.type === "cat" && editing.isNew && c === draft ? "\u0000new" : c.slug;
      const editingCat = isEd("cat", catKey);
      const shown = editingCat ? draft : c;
      const locs = (c.locations || []).slice();
      if (editing && editing.type === "loc" && editing.isNew && editing.cat === c.slug) locs.push(draft);
      const own = priceSummary(c.sections);
      html.push(`<article class="partner-card" data-cat="${R.esc(catKey)}">
        <div class="pc-top"><div class="qr">${c.slug ? qrSvg(pageUrl(c.slug)) : ""}</div>
          <div class="pc-info">
            <span class="eyebrow" style="margin:0">Category</span>
            <h3>${R.esc(shown.label || "New category")}</h3>
            ${c.slug ? `<a class="link-url" href="${R.esc(pageUrl(c.slug))}" target="_blank" rel="noopener">${R.esc(pageUrl(c.slug))}</a>` : ""}
            <p class="muted">${own ? R.esc(own) : "No prices of its own, so it shows regular pricing"} · ${R.plural((c.locations || []).length, "location")}</p>
            <div class="actions">
              ${c.slug ? `<button class="btn small ${editingCat ? "" : "primary"}" type="button" data-act="edit-cat">${editingCat ? "Close editor" : "Edit category"}</button>${linkActions(c.slug, c.label)}` : ""}
            </div>
          </div></div>
        ${editingCat ? catEditorHtml(draft) : ""}
        ${c.slug ? `<div class="loc-list">
          ${locs.map(l => {
            const locKey = editing && editing.type === "loc" && editing.isNew && l === draft ? "\u0000new" : l.slug;
            const editingLoc = isEd("loc", c.slug, locKey);
            const L = editingLoc ? draft : l;
            const prices = l.useOwnPrices ? `Own prices: ${priceSummary(l.sections) || "none yet"}` : `Uses ${c.label} prices`;
            return `<div class="loc" data-loc="${R.esc(locKey)}">
              <div class="loc-top">
                ${l.slug ? `<div class="qr small">${qrSvg(pageUrl(l.slug))}</div>` : `<div class="qr small"></div>`}
                ${L.logo ? `<img class="loc-logo" src="/logos/${R.esc(L.logo)}" alt="">` : ""}
                <div class="pc-info">
                  <h4>${R.esc(L.name || "New location")}${l.active === false ? ` <span class="rtag">Inactive</span>` : ""}</h4>
                  ${l.slug ? `<a class="link-url" href="${R.esc(pageUrl(l.slug))}" target="_blank" rel="noopener">${R.esc(pageUrl(l.slug))}</a>` : ""}
                  <p class="muted">${R.esc(prices)}${l.contact || l.phone ? ` · ${R.esc([l.contact, l.phone].filter(Boolean).join(", "))}` : ""}</p>
                  ${l.slug ? `<div class="actions"><button class="btn small ${editingLoc ? "" : "primary"}" type="button" data-act="edit-loc">${editingLoc ? "Close editor" : "Edit"}</button>${linkActions(l.slug, l.name)}</div>` : ""}
                </div>
              </div>
              ${editingLoc ? locEditorHtml(draft, c) : ""}
            </div>`;
          }).join("")}
          <div><button class="btn small" type="button" data-act="add-loc">+ Add ${R.esc(c.label.toLowerCase())} location</button></div>
        </div>` : ""}
      </article>`);
    });
    $("partners").innerHTML = html.join("");

    const mount = $("pe-sections");
    if (mount) {
      pageEditor = SectionsEditor(mount, {
        prefix: "pe", getSections: () => draft.sections || [],
        specialTitle: `${draft.label || draft.name || "Partner"} specials`,
        emptyText: "No prices here yet. Add a specials section below."
      });
      pageEditor.reset();
    } else pageEditor = null;
  }

  function startEdit(type, cat, loc, isNew, value) {
    editing = { type, cat, loc, isNew };
    draft = JSON.parse(JSON.stringify(value));
    if (type === "cat") draft.content = R.categoryContent(draft);
    renderPartners();
    const first = $(type === "cat" ? "ce-label" : "le-name");
    if (first && isNew) first.focus();
  }
  function stopEdit() { editing = null; draft = null; renderPartners(); }
  const blankSpecials = (title) => [{ id: uid(), title, kind: "special", note: "", items: [{ id: uid(), name: "", detail: "", daily: 0, weekly: "", noWeekly: false, tag: "Special" }] }];
  // Pull typed values from the open editor into the draft (so re-drawing keeps them).
  function readEditor() {
    if (!editing) return;
    const v = id => { const el = $(id); return el ? el.value.trim() : undefined; };
    if (pageEditor) draft.sections = pageEditor.value();
    if (editing.type === "cat") {
      const lines = id => v(id).split("\n").map(x => x.trim()).filter(Boolean);
      Object.assign(draft, { label: v("ce-label"), slug: slugify(v("ce-slug")), headline: v("ce-headline"), message: v("ce-message"),
        alsoMainSpecials: $("ce-main").checked, alsoRegular: $("ce-regular").checked, dealerOnly: $("ce-dealer").checked, reserveOnly: $("ce-reserve").checked });
      draft.content = Object.assign({}, draft.content, {
        badge: v("ce-badge"), headline: v("ce-headline"), sub: v("ce-sub"),
        benefits: lines("ce-benefits"), stepsTitle: v("ce-stepsTitle"), steps: lines("ce-steps"),
        whyTitle: v("ce-whyTitle"), why: lines("ce-why"), pricingTitle: v("ce-pricingTitle"),
        from: v("ce-from") || "", to: v("ce-to") || "",
      });
    } else {
      Object.assign(draft, { name: v("le-name"), slug: slugify(v("le-slug")), headline: v("le-headline"), message: v("le-message"),
        contact: v("le-contact"), phone: v("le-phone"), email: v("le-email"), notes: v("le-notes"), active: $("le-active") ? $("le-active").checked : draft.active !== false });
    }
  }
  function slugProblem(slug, own) {
    if (!slug) return "Enter a link ending, like abc-collision.";
    if (RESERVED.includes(slug)) return "That link ending is used by the site. Pick another.";
    if (allSlugs().filter(s => s !== own).includes(slug)) return "Another page already uses that link ending.";
    return "";
  }

  $("add-partner").addEventListener("click", () => {
    startEdit("cat", "\u0000new", null, true, { label: "", slug: "", headline: "", message: "", alsoMainSpecials: false, alsoRegular: false, sections: blankSpecials("Specials"), locations: [] });
  });
  $("partners").addEventListener("input", e => {
    if (e.target.id === "ce-slug" || e.target.id === "le-slug") {
      e.target.dataset.touched = "1";
      const v = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-");
      if (v !== e.target.value) e.target.value = v;
    }
    // New pages: fill the link ending from the name until it's typed by hand.
    const pairs = { "ce-label": "ce-slug", "le-name": "le-slug" };
    if (pairs[e.target.id] && editing && editing.isNew) {
      const sl = $(pairs[e.target.id]);
      if (sl && !sl.dataset.touched) sl.value = slugify(e.target.value);
    }
  });
  $("partners").addEventListener("change", async e => {
    if (e.target.name === "le-prices") {
      readEditor();
      draft.useOwnPrices = e.target.value === "own";
      if (draft.useOwnPrices && !(draft.sections || []).length) {
        const cat = site.partners.find(c => c.slug === editing.cat);
        // Start from a copy of the category's prices so it's quick to tweak.
        draft.sections = (cat.sections || []).length
          ? JSON.parse(JSON.stringify(cat.sections)).map(s => Object.assign(s, { id: uid(), title: s.kind === "special" ? `${draft.name || "Location"} specials` : s.title, items: s.items.map(i => Object.assign(i, { id: uid() })) }))
          : blankSpecials(`${draft.name || "Location"} specials`);
      }
      renderPartners();
    }
    if (e.target.id === "ce-photo") {
      const f = e.target.files[0]; if (!f) return;
      const msg = $("ce-photo-msg");
      msg.className = ""; msg.textContent = "Uploading…";
      try {
        const dataUrl = await imageData(f, "photo");
        const { file } = await api("/api/logos", { method: "POST", body: { dataUrl } });
        readEditor(); draft.content.photo = file; renderPartners();
        say($("ce-photo-msg"), "Photo added. Click Save category to keep it.", true);
      } catch (err) { say(msg, err.message); }
    }
    if (e.target.id === "le-logo") {
      const f = e.target.files[0]; if (!f) return;
      const msg = $("le-logo-msg");
      msg.className = ""; msg.textContent = "Uploading…";
      try {
        const dataUrl = await imageData(f, "logo");
        const { file } = await api("/api/logos", { method: "POST", body: { dataUrl } });
        readEditor(); draft.logo = file; renderPartners();
        say($("le-logo-msg"), "Logo added. Click Save location to keep it.", true);
      } catch (err) { say(msg, err.message); }
    }
  });
  $("partners").addEventListener("click", async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act;
    const catEl = b.closest("[data-cat]"), locEl = b.closest("[data-loc]");
    const catSlug = catEl && catEl.dataset.cat, locSlug = locEl && locEl.dataset.loc;
    const cat = (site.partners || []).find(c => c.slug === catSlug);

    if (act === "copy") {
      try { await navigator.clipboard.writeText(b.dataset.url); b.textContent = "Copied"; } catch { b.textContent = "Copy failed"; }
      setTimeout(() => b.textContent = "Copy link", 1500); return;
    }
    if (act === "png") return downloadQr(b.dataset.url, b.dataset.name);
    if (act === "print") return printSign(pageUrl(b.dataset.slug), b.dataset.slug ? R.partnerOf(site, b.dataset.slug) : null);
    if (act === "cancel") return stopEdit();
    if (act === "edit-cat") return isOpen("cat", catSlug) ? stopEdit() : startEdit("cat", catSlug, null, false, cat);
    if (act === "edit-loc") return isOpen("loc", catSlug, locSlug) ? stopEdit() : startEdit("loc", catSlug, locSlug, false, cat.locations.find(l => l.slug === locSlug));
    if (act === "add-loc") return startEdit("loc", catSlug, "\u0000new", true, { name: "", slug: "", headline: "", message: "", logo: "", useOwnPrices: false, sections: [], contact: "", phone: "", email: "", notes: "", active: true });
    if (act === "photo-remove") { readEditor(); draft.content.photo = ""; return renderPartners(); }
    if (act === "logo-remove") { readEditor(); draft.logo = ""; return renderPartners(); }

    const msg = $("pe-msg");
    async function commit(partners, done) {
      b.disabled = true; msg.className = ""; msg.textContent = "Saving…";
      try { await saveSite(Object.assign({}, site, { partners })); stopEdit(); if (done) alertInline(done); }
      catch (err) { b.disabled = false; say(msg, err.message); }
    }
    if (act === "delete-cat" || act === "delete-loc") {
      if (!b.dataset.armed) {
        b.dataset.armed = "1";
        b.textContent = act === "delete-cat" && (cat.locations || []).length ? `Click again: deletes ${R.plural(cat.locations.length, "location")} too` : "Click again to delete";
        return;
      }
      if (act === "delete-cat") return commit(site.partners.filter(c => c.slug !== editing.cat));
      return commit(site.partners.map(c => c.slug !== editing.cat ? c : Object.assign({}, c, { locations: c.locations.filter(l => l.slug !== editing.loc) })));
    }
    if (act === "save-cat") {
      readEditor();
      if (!draft.label) return say(msg, "Enter a category name.");
      const problem = slugProblem(draft.slug, editing.isNew ? null : editing.cat);
      if (problem) return say(msg, problem);
      const next = Object.assign({}, draft, { locations: draft.locations || [] });
      const partners = editing.isNew ? [...(site.partners || []), next] : site.partners.map(c => c.slug === editing.cat ? next : c);
      return commit(partners, `Saved “${next.label}”. Its page is live at ${pageUrl(next.slug)}`);
    }
    if (act === "save-loc") {
      readEditor();
      if (!draft.name) return say(msg, "Enter the business name.");
      const problem = slugProblem(draft.slug, editing.isNew ? null : editing.loc);
      if (problem) return say(msg, problem);
      if (!draft.useOwnPrices) draft.sections = [];
      const next = Object.assign({}, draft);
      const partners = site.partners.map(c => c.slug !== editing.cat ? c : Object.assign({}, c, {
        locations: editing.isNew ? [...(c.locations || []), next] : c.locations.map(l => l.slug === editing.loc ? next : l)
      }));
      return commit(partners, `Saved “${next.name}”. Its page is live at ${pageUrl(next.slug)}`);
    }
  });
  function isOpen(type, cat, loc) { return editing && editing.type === type && editing.cat === cat && (type === "cat" || editing.loc === loc); }

  /* Partner report: built from Requests (see docs/partner-report.md). Staff only. */
  let lastReport = null;
  const pct = x => `${Math.round(x * 100)}%`;
  function reportRange() {
    const t = new Date(), y = t.getFullYear(), m = t.getMonth(), iso = d => R.isoDate(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())));
    switch ($("rp-range").value) {
      case "month": return { from: iso(new Date(y, m, 1)), to: iso(t) };
      case "lastmonth": return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
      case "90": return { from: iso(new Date(y, m, t.getDate() - 89)), to: iso(t) };
      case "year": return { from: iso(new Date(y, 0, 1)), to: iso(t) };
      case "custom": return { from: $("rp-from").value, to: $("rp-to").value };
      default: return { from: "", to: "" };
    }
  }
  async function openReport() {
    const sel = $("rp-cat"), keep = sel.value;
    sel.innerHTML = `<option value="">All partners and the main site</option>
      <optgroup label="By pricing"><option value="g:leisure">Leisure partners (hotels, travel agents)</option><option value="g:repair">Repair partners (body, repair, service)</option></optgroup>
      <optgroup label="By category">${(site.partners || []).map(c => `<option value="c:${R.esc(c.slug)}">${R.esc(c.label)}</option>`).join("")}<option value="c:direct">Main site (no partner)</option></optgroup>`;
    sel.value = keep || "";
    try { requests = (await api("/api/requests")).requests || []; } catch (err) { $("rp-kpis").innerHTML = `<div class="empty">${R.esc(err.message)}</div>`; return; }
    drawReport();
  }
  function drawReport() {
    try { drawGbp(); } catch {}
    const range = reportRange(), c = $("rp-cat").value;
    $("rp-from").closest(".field").hidden = $("rp-to").closest(".field").hidden = $("rp-range").value !== "custom";
    const f = Object.assign({}, range, c.startsWith("g:") ? { group: c.slice(2) } : c.startsWith("c:") ? { category: c.slice(2) } : {});
    const rep = R.partnerReport(site, requests, f);
    if (!$("rp-quiet").checked) rep.rows = rep.rows.filter(r => r.inquiries);
    lastReport = { rep, f };
    const T = rep.total;
    const kpi = (label, value, sub) => `<div class="kpi"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ""}</div>`;
    $("rp-kpis").innerHTML = [
      kpi("Inquiries", T.inquiries, `${T.ready} ready to rent · ${T.desk} from kiosk · ${T.priceMatch} price match`),
      kpi("Quotes", T.quotes, `${pct(T.quoteRate)} of inquiries`),
      kpi("Reservations", T.reservations, `${T.pending} pending pick-up`),
      kpi("Completed rentals", T.completed, `${pct(T.conversion)} conversion`),
      kpi("Didn't rent", T.canceled, (() => { const top = Object.entries(rep.reasons).filter(([k]) => k !== "unknown").sort((a, b) => b[1] - a[1])[0]; return top ? `most often: ${R.LOST_REASONS[top[0]].toLowerCase()}` : ""; })()),
      kpi("Rental days", T.rentalDays, "completed rentals only"),
      kpi("Confirmed revenue", R.fmt(T.revenue), T.completed ? `${R.fmt(R.round2(T.revenue / T.completed))} per rental` : "from contracts"),
      kpi("Shuttle requests", T.shuttle, R.settingsOf(site).shuttleOn === false ? "shuttle is switched off" : `free ride, within ${Number(R.settingsOf(site).shuttleMiles) || 15} miles`),
    ].join("");
    // Why people didn't rent, most common first.
    const lost = Object.entries(rep.reasons).sort((a, b) => b[1] - a[1]), lostN = lost.reduce((s, [, n]) => s + n, 0);
    $("rp-lost").innerHTML = lostN ? `<ul class="lost-bars">${lost.map(([k, n]) => `<li><span>${R.esc(R.LOST_REASONS[k] || "No reason picked")}</span><span class="lost-bar"><i style="width:${Math.round(n / lostN * 100)}%"></i></span><b>${n}</b></li>`).join("")}</ul>`
      : `<div class="empty">Nobody marked "Didn't rent" in these dates. When a customer doesn't rent, tap "Didn't rent" on their request and pick why.</div>`;
    $("rp-top").innerHTML = rep.top.length ? rep.top.map((r, i) => `<div class="top-card">
        <span class="rank">${i + 1}</span>
        <div><b>${R.esc(r.name)}</b><span class="muted">${R.esc(r.categoryName)} · ${r.group === "leisure" ? "Leisure" : "Repair"} pricing</span></div>
        <div class="top-nums"><span><b>${r.completed}</b> rented</span><span><b>${R.fmt(r.revenue)}</b></span><span><b>${r.inquiries}</b> ${r.inquiries === 1 ? "inquiry" : "inquiries"} · ${pct(r.conversion)}</span></div>
      </div>`).join("") : `<div class="empty">No partner referrals in these dates yet. Give partners their QR code from Partner pages.</div>`;
    const cols = [["Partner", r => `<b>${R.esc(r.name)}</b><br><span class="muted">${R.esc(r.categoryName)}</span>`], ["Inquiries", r => r.inquiries], ["Quotes", r => r.quotes],
      ["Reserved", r => `${r.reservations}${r.pending ? ` <span class="muted">(${r.pending} pending)</span>` : ""}`], ["Completed", r => r.completed], ["Didn't rent", r => r.canceled],
      ["Days", r => r.rentalDays], ["Revenue", r => R.fmt(r.revenue)], ["Shuttle", r => r.shuttle], ["Kiosk", r => r.desk], ["Conversion", r => pct(r.conversion)],
      ["Share", r => r.key && r.key !== "*" && r.group !== "direct" && !isOwnPage(r.key) ? shareButtons(r) : ""]];
    const rows = rep.rows;
    $("rp-table").innerHTML = `<thead><tr>${cols.map(([h]) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map(([, fn]) => `<td>${fn(r)}</td>`).join("")}</tr>`).join("")}</tbody>
      <tfoot><tr>${cols.map(([h, fn], i) => `<td>${h === "Share" ? "" : i ? fn(T) : "<b>Total</b>"}</td>`).join("")}</tr></tfoot>`;
    $("rp-table").hidden = !rows.length;
    $("rp-cards").innerHTML = rows.length ? rows.map(r => `<div class="rp-card"><div><b>${R.esc(r.name)}</b><span class="muted">${R.esc(r.categoryName)}</span></div>
      <dl>${cols.slice(1).map(([h, fn]) => `<div><dt>${h}</dt><dd>${fn(r)}</dd></div>`).join("")}</dl></div>`).join("") : `<div class="empty">No requests match these filters.</div>`;
  }
  ["rp-range", "rp-from", "rp-to", "rp-cat", "rp-quiet"].forEach(id => $(id).addEventListener("change", drawReport));

  /* Google Business post helper: a short post built from the live prices, a different idea each
     week. Staff copy it into Google themselves; nothing is posted from here. */
  let gbpShift = 0;
  function gbpIdeas() {
    const st = R.settingsOf(site), view = R.pageView(site, ""), items = R.allItems(view).map(x => x.item).filter(it => !R.isBookedUp(st, it));
    const price = it => R.rates(it, st).daily, low = list => list.filter(it => price(it) > 0).sort((a, b) => price(a) - price(b))[0];
    const base = location.origin, link = (path, tag = "gbp") => `${base}${path}${path.includes("?") ? "&" : "?"}src=${tag}`;
    const cheap = low(items), suv = low(items.filter(it => /suv|4runner|rav4|highlander|crossover|truck|tacoma|tundra/i.test(it.name + " " + (it.detail || ""))));
    const specials = view.sections.filter(s => s.kind === "special").flatMap(s => s.items || []).filter(it => !R.isBookedUp(st, it));
    const ideas = [];
    if (cheap) ideas.push({ text: `Toyota rentals in Boulder from ${R.fmt(price(cheap))}/day. Cars, SUVs and trucks with no mileage fee, and every price shows taxes and fees up front. Get your exact price in seconds.`, url: link("/"), item: cheap });
    if (suv && R.partnerOf(site, "ski-trips")) ideas.push({ text: `Ski season is here. Rent a Toyota SUV or truck in Boulder from ${R.fmt(price(suv))}/day, with no mileage fee to any resort. Room for the whole crew and your gear.`, url: link("/ski-trips"), item: suv });
    ideas.push({ text: `Car in the shop? Keep moving with a late-model Toyota from ${st.businessName || "us"}${cheap ? `, from ${R.fmt(price(cheap))}/day` : ""}. Ask your body shop or repair shop about our partner prices.`, url: link("/"), item: cheap });
    specials.slice(0, 2).forEach(it => ideas.push({ text: `This week's special: ${it.name} for ${R.fmt(price(it))}/day${it.detail ? ` (${it.detail})` : ""}. No mileage fee, taxes and fees shown up front.`, url: link("/"), item: it }));
    if (Number(st.shuttleMiles) && st.shuttleOn !== false) ideas.push({ text: `Need a ride to pick up your rental? We offer a free shuttle within ${Number(st.shuttleMiles)} miles of ${st.businessName || "the dealership"}. Call to arrange it, then drive away in a Toyota${cheap ? ` from ${R.fmt(price(cheap))}/day` : ""}.`, url: link("/"), item: suv || cheap });
    ideas.push({ text: `¿Habla español? Vea nuestros precios de renta en español y pida su cotización. Autos, SUV y camionetas Toyota en Boulder${cheap ? ` desde ${R.fmt(price(cheap))}/día` : ""}, sin cargo por millaje.`, url: link("/es"), item: cheap });
    return ideas;
  }
  function drawGbp() {
    const ideas = gbpIdeas(); if (!ideas.length) return;
    const week = Math.floor((Date.now() / 86400e3 + 3) / 7); // changes every Monday
    const idea = ideas[(week + gbpShift) % ideas.length];
    const ph = idea.item ? R.itemPhoto(idea.item) : "";
    $("gbp").innerHTML = `<div class="gbp-card">${ph ? `<img src="${R.esc(ph)}" alt="">` : ""}<div><p>${R.esc(idea.text)}</p><p class="muted" style="font-size:13px;margin:0">Button: Learn more → <span class="mono">${R.esc(idea.url)}</span></p></div></div>`;
    $("gbp").dataset.text = idea.text; $("gbp").dataset.url = idea.url;
    $("gbp-photo").hidden = !ph; if (ph) { $("gbp-photo").href = ph; $("gbp-photo").download = `rental-photo${ph.slice(ph.lastIndexOf("."))}`; }
  }
  $("gbp-next").addEventListener("click", () => { gbpShift++; drawGbp(); });
  [["gbp-copy", "text", "Post copied. Paste it into Google."], ["gbp-link", "url", "Link copied."]].forEach(([id, k, msg]) => $(id).addEventListener("click", async () => {
    const v = $("gbp").dataset[k] || ""; try { await navigator.clipboard.writeText(v); say($("gbp-out"), msg, true); } catch { prompt("Copy this:", v); }
  }));

  /* Partner results to send: a ready-made thank-you with their numbers (no revenue), for staff to
     paste into their own email. Nothing is sent from the website. */
  // Your own pages (like service rentals, "Only at Corwin") aren't partners, so there's nothing to send.
  const isOwnPage = slug => { const p = R.partnerOf(site, slug); const c = p && (p.kind === "location" ? p.category : p); return !!(c && c.dealerOnly); };
  function partnerInfo(slug) {
    for (const c of site.partners || []) {
      if (c.slug === slug) return { name: c.label, contact: "", email: "" };
      const l = (c.locations || []).find(x => x.slug === slug);
      if (l) return { name: l.name, contact: l.contact || "", email: l.email || "" };
    }
    return { name: slug, contact: "", email: "" };
  }
  function partnerSummary(r) {
    const st = R.settingsOf(site), p = partnerInfo(r.key), f = lastReport.f;
    const nice = iso => R.parseDate(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    const period = { month: "this month", lastmonth: "last month", "90": "over the last 90 days", year: "this year", all: "so far" }[$("rp-range").value] || (f.from && f.to ? `from ${nice(f.from)} to ${nice(f.to)}` : "so far");
    const page = `${location.origin}/${r.key}`;
    const L = [`Hi ${p.contact ? p.contact.split(" ")[0] : `${p.name} team`},`, "",
      `Thank you for sending customers our way! Here's how your referrals did with ${st.businessName || "us"} ${period}:`, "",
      `  • ${R.plural(r.inquiries, "customer")} reached out to us`];
    if (r.quotes) L.push(`  • ${r.quotes} got a quote`);
    if (r.completed) L.push(`  • ${r.completed} rented with us${r.rentalDays ? ` (${R.plural(r.rentalDays, "rental day")} in all)` : ""}`);
    if (r.pending) L.push(`  • ${r.pending} more ${r.pending === 1 ? "is" : "are"} booked and coming up`);
    L.push("", "Your customers can see prices and request a rental anytime:", `  ${page}`, `  Brochure to print or share: ${page}/brochure`, "",
      "If you need more brochures, a counter sign or your QR code, just let me know.", "", "Thanks,", st.businessName || "", st.directPhone || st.phone || "");
    return L.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n").trim();
  }
  /* One printable page for a partner: their numbers for the dates picked above (no revenue, no
     customer names), a thank-you, and their QR code. To hand over or attach to an email. */
  function printThanks(r) {
    const st = R.settingsOf(site), p = partnerInfo(r.key), f = lastReport.f;
    const nice = iso => R.parseDate(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
    const now = new Date(), lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const period = { month: now.toLocaleDateString("en-US", { month: "long", year: "numeric" }), lastmonth: lm.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
      "90": "The last 90 days", year: String(now.getFullYear()), all: "All time" }[$("rp-range").value] || (f.from && f.to ? `${nice(f.from)} to ${nice(f.to)}` : "All time");
    const url = `${location.origin}/${r.key}`;
    let qrUrl = url; try { const u = new URL(url); u.searchParams.set("src", "qr"); qrUrl = u.href; } catch {}
    const box = (n, label) => `<div class="n"><b>${n}</b><span>${label}</span></div>`;
    const w = window.open("", "_blank");
    if (!w) { alertInline("Your browser blocked the print window. Allow pop-ups for this site and try again."); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Thank you, ${R.esc(p.name)}</title>
      <style>
        @page { size: letter; margin: 0.7in; }
        body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; text-align: center; }
        .biz { font-size: 16px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #c8102e; }
        h1 { font-size: 40px; margin: 14px 0 4px; }
        .period { font-size: 18px; color: #444; margin: 0 0 26px; }
        .nums { display: flex; justify-content: center; gap: 18px; flex-wrap: wrap; margin-bottom: 26px; }
        .n { border: 3px solid #111; border-radius: 14px; padding: 16px 22px; min-width: 1.6in; }
        .n b { display: block; font-size: 52px; line-height: 1; }
        .n span { font-size: 15px; color: #333; }
        .msg { font-size: 18px; line-height: 1.5; max-width: 6in; margin: 0 auto 22px; }
        .qr { width: 2.2in; height: 2.2in; margin: 0 auto; } .qr svg { width: 100%; height: 100%; }
        .url { font-family: monospace; font-size: 15px; margin: 6px 0 22px; }
        .sig { font-size: 16px; white-space: pre-line; color: #333; }
      </style></head><body>
      <div class="biz">${R.esc(st.businessName || "")}</div>
      <h1>Thank you, ${R.esc(p.name)}!</h1>
      <p class="period">Your referrals · ${R.esc(period)}</p>
      <div class="nums">${box(r.inquiries, r.inquiries === 1 ? "customer reached out" : "customers reached out")}${box(r.completed, r.completed === 1 ? "rental" : "rentals")}${r.rentalDays ? box(r.rentalDays, "rental days") : ""}${r.pending ? box(r.pending, "booked, coming up") : ""}</div>
      <p class="msg">${r.inquiries ? "Every customer you send our way gets a reliable Toyota, no mileage fee and honest, up-front prices. Thank you for trusting us with them." : "We'd love to help your customers. Share your link or QR code below, and they can see prices and request a rental anytime."}</p>
      <div class="qr">${qrSvg(qrUrl)}</div>
      <div class="url">${R.esc(url.replace(/^https?:\/\//, ""))}</div>
      <div class="sig">${R.esc([st.businessName, st.directPhone || st.phone].filter(Boolean).join("\n"))}</div>
      </body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 300);
  }
  function shareButtons(r) {
    const p = partnerInfo(r.key);
    return `<button class="btn small" type="button" data-share="${R.esc(r.key)}">Copy summary</button> <button class="btn small ghost" type="button" data-share-print="${R.esc(r.key)}">Print thank-you</button>${p.email ? ` <a class="btn small ghost" data-share-mail="${R.esc(r.key)}" href="#">Email</a>` : ""}`;
  }
  document.querySelector('[data-panel="report"]').addEventListener("click", async e => {
    const pb = e.target.closest("[data-share-print]");
    if (pb && lastReport) { const row = lastReport.rep.rows.find(x => x.key === pb.dataset.sharePrint); if (row) printThanks(row); return; }
    const b = e.target.closest("[data-share], [data-share-mail]"); if (!b || !lastReport) return;
    const slug = b.dataset.share || b.dataset.shareMail, row = lastReport.rep.rows.find(x => x.key === slug); if (!row) return;
    const text = partnerSummary(row), p = partnerInfo(slug);
    if (b.dataset.shareMail) { e.preventDefault(); location.href = `mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(`Your referrals to ${R.settingsOf(site).businessName || "us"}`)}&body=${encodeURIComponent(text)}`; return; }
    try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; } catch { prompt("Copy this summary:", text); }
    setTimeout(() => { b.textContent = "Copy summary"; }, 2000);
  });
  function downloadCsv(name, lines) {
    const cell = v => { const t = String(v ?? ""); return /^[=+\-@]/.test(t) ? `"'${t.replace(/"/g, '""')}"` : /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const blob = new Blob(["﻿" + lines.map(l => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // The estimate shown on a request: combined total, or the lowest option. Never counted as revenue.
  const estimateOf = r => { const t = (r.options || []).map(o => o.total); return t.length ? (r.combined ? t.reduce((a, b) => a + b, 0) : Math.min(...t)) : 0; };
  const csvName = kind => { const f = lastReport.f; return `partner-${kind}_${f.from || "start"}_to_${f.to || R.isoDate(new Date())}.csv`; };
  $("rp-csv").addEventListener("click", () => {
    if (!lastReport) return;
    const { rep } = lastReport;
    const head = ["Partner", "Category", "Pricing", "Inquiries", "From kiosk", "Ready to rent", "Price match", "Quotes", "Reservations", "Pending reservations", "Completed rentals", "Didn't rent", "Rental days", "Confirmed revenue", "Shuttle requests", "Quote rate", "Reservation rate", "Conversion rate"];
    const line = r => [r.name, r.categoryName, r.group === "leisure" ? "Leisure" : r.group === "repair" ? "Repair" : r.group === "direct" ? "Main" : "", r.inquiries, r.desk, r.ready, r.priceMatch, r.quotes, r.reservations, r.pending, r.completed, r.canceled, r.rentalDays, r.revenue.toFixed(2), r.shuttle, pct(r.quoteRate), pct(r.reserveRate), pct(r.conversion)];
    downloadCsv(csvName("report"), [head, ...rep.rows.map(line), line(Object.assign({}, rep.total, { name: "TOTAL", categoryName: "" }))]);
  });
  $("rp-csv-req").addEventListener("click", () => {
    if (!lastReport) return;
    // One line per request. Names only: no phone numbers or emails in exports.
    const head = ["Date", "Customer", "Partner", "Category", "Came from", "Step", "Ready to rent", "Question only", "Reason", "Advisor or helper", "Getting here", "Pickup spot", "Language", "Price match", "Shuttle", "Estimated total (not revenue)", "Confirmed rental days", "Confirmed revenue"];
    const lines = lastReport.rep.requests.map(({ r, ref, stage }) => [String(r.createdAt).slice(0, 10), r.name, ref.name, ref.categoryName,
      r.origin === "desk" ? "Kiosk" : r.origin === "staff" ? "Logged by staff" : "Website", R.STAGE_NAMES[stage],
      r.ready ? "yes" : "", r.info ? "yes" : "", r.reason || "", r.helper || "", { shuttle: "Needs shuttle", own: "Has a ride", here: "Already here" }[r.ride] || "", r.pickup || "", r.lang === "es" ? "Spanish" : "",
      r.match ? `${r.match.company} ${r.match.total}` : "", r.shuttle ? "yes" : "",
      estimateOf(r).toFixed(2),
      stage === "completed" ? r.rentalDays : "", stage === "completed" ? Number(r.revenue).toFixed(2) : ""]);
    downloadCsv(csvName("requests"), [head, ...lines]);
  });

  /* Accounts */
  async function loadUsers() {
    const { users } = await api("/api/users");
    $("users-table").innerHTML = `<thead><tr><th>Username</th><th>Admin</th><th>Two-step</th><th>Added</th><th></th></tr></thead><tbody>${users.map(u => `<tr><td>${R.esc(u.username)}${u.username === me.username ? " (you)" : ""}</td>
      <td>${u.username === me.username ? "Yes" : `<label class="check" style="margin:0"><input type="checkbox" data-admin-user="${R.esc(u.username)}" ${u.admin ? "checked" : ""}> Admin</label>`}</td>
      <td>${u.twoStep ? `On${u.username === me.username ? "" : ` <button class="btn small ghost" data-reset-2step="${R.esc(u.username)}" title="For someone who lost their phone">Reset</button>`}` : `<span class="muted">Off</span>`}</td>
      <td>${u.createdAt ? new Date(u.createdAt).toLocaleDateString() : ""}</td><td>${u.username === me.username ? "" : `<button class="btn small danger" data-user="${R.esc(u.username)}">Remove</button>`}</td></tr>`).join("")}</tbody>`;
  }
  $("users-table").addEventListener("change", async e => {
    const c = e.target.closest("[data-admin-user]"); if (!c) return;
    try { await api(`/api/users/${encodeURIComponent(c.dataset.adminUser)}`, { method: "PATCH", body: { admin: c.checked } }); say($("u-out"), `${c.dataset.adminUser} is ${c.checked ? "now an admin" : "no longer an admin"}.`, true); }
    catch (err) { c.checked = !c.checked; say($("u-out"), err.message); }
  });
  $("users-table").addEventListener("click", async e => {
    const rb = e.target.closest("[data-reset-2step]");
    if (rb) {
      if (!rb.dataset.armed) { rb.dataset.armed = "1"; rb.textContent = "Click again to reset"; return; }
      try { await api(`/api/users/${encodeURIComponent(rb.dataset.reset2step)}/two-step`, { method: "DELETE" }); say($("u-out"), `Two-step login reset for ${rb.dataset.reset2step}. They log in with their password and can turn it on again.`, true); } catch (err) { say($("u-out"), err.message); }
      loadUsers(); return;
    }
    const b = e.target.closest("[data-user]"); if (!b) return;
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Click again to remove"; return; }
    await api(`/api/users/${encodeURIComponent(b.dataset.user)}`, { method: "DELETE" }); loadUsers();
  });
  $("add-user").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api("/api/users", { method: "POST", body: { username: $("u-name").value.trim(), password: $("u-pass").value, admin: $("u-admin").checked } }); $("add-user").reset(); say($("u-out"), "Added.", true); loadUsers(); }
    catch (err) { say($("u-out"), err.message); }
  });
  /* Two-step login for your own account. */
  async function loadTwoStep() {
    let on = false; try { on = (await api("/api/two-step")).on; } catch { return; }
    $("ts-box").innerHTML = on
      ? `<p><b class="k-on">On</b> for your account.</p>
         <details><summary>Turn it off</summary><form id="ts-off" class="two" style="margin-top:10px;align-items:end">
           <div class="field"><label for="ts-pw">Your password</label><input id="ts-pw" type="password" required autocomplete="current-password"></div>
           <div class="field"><label for="ts-code-off">6-digit code</label><input id="ts-code-off" inputmode="numeric" autocomplete="one-time-code" required maxlength="8"></div>
           <div class="actions"><button class="btn small danger" type="submit">Turn off two-step login</button></div></form></details>`
      : `<p><b class="k-off">Off</b> for your account.</p><button class="btn" type="button" id="ts-start">Turn on two-step login</button>`;
  }
  $("ts-box").addEventListener("click", async e => {
    if (!e.target.closest("#ts-start")) return;
    try {
      const r = await api("/api/two-step/setup", { method: "POST" });
      $("ts-box").innerHTML = `<ol class="ts-steps">
          <li>On your phone, open an authenticator app (or install Google Authenticator, Microsoft Authenticator or Authy, all free).</li>
          <li>Tap <b>+</b> / <b>Add account</b> and scan this code:<div class="ts-qr">${qrSvg(r.uri)}</div>
            <span class="muted" style="font-size:13px">Can't scan? Choose "Enter a setup key" and type: <span class="mono">${R.esc(r.secret.replace(/(.{4})/g, "$1 ").trim())}</span></span></li>
          <li>Type the 6-digit code the app shows:
            <form id="ts-confirm" class="ts-confirm"><input id="ts-code" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required aria-label="6-digit code"><button class="btn primary" type="submit">Turn on</button></form></li>
        </ol>`;
      $("ts-code").focus();
    } catch (err) { say($("ts-out"), err.message); }
  });
  $("ts-box").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      if (e.target.id === "ts-confirm") { await api("/api/two-step/confirm", { method: "POST", body: { code: $("ts-code").value } }); say($("ts-out"), "Two-step login is on. Next time you log in, you'll be asked for a code.", true); }
      if (e.target.id === "ts-off") { await api("/api/two-step/off", { method: "POST", body: { password: $("ts-pw").value, code: $("ts-code-off").value } }); say($("ts-out"), "Two-step login is off.", true); }
      loadTwoStep(); if (me.admin) loadUsers();
    } catch (err) { say($("ts-out"), err.message); }
  });
  $("pw-form").addEventListener("submit", async e => {
    e.preventDefault();
    try { await api("/api/password", { method: "POST", body: { current: $("pw-old").value, next: $("pw-new").value } }); $("pw-form").reset(); say($("pw-out"), "Password changed.", true); }
    catch (err) { say($("pw-out"), err.message); }
  });

  /* Server tab (admins) */
  const ago = iso => { const s = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000)); const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`; };
  const when = iso => iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never";
  let srvTimer = null, logAfter = 0, logLevel = "", logQ = "";
  function fillSwitches() {
    const st = R.settingsOf(site);
    $("sw-site").checked = st.visitorSiteOn !== false;
    $("sw-req").checked = st.requestsOn !== false;
    $("sw-shuttle").checked = st.shuttleOn !== false;
    $("sw-msg").value = st.offlineMessage || "";
    switchNotes();
  }
  function switchNotes() {
    $("sw-site-note").textContent = $("sw-site").checked ? "On: anyone can see prices and get estimates." : "Off: visitors see your message and phone number instead.";
    $("sw-shuttle-note").textContent = $("sw-shuttle").checked ? "On: visitors and quote emails show the free shuttle ride link." : "Off: the shuttle ride link is hidden everywhere.";
    $("sw-req-note").textContent = $("sw-req").checked ? "On: visitors can send quote requests." : "Off: the request form is hidden; visitors are asked to call.";
  }
  ["sw-site", "sw-req", "sw-shuttle"].forEach(id => $(id).addEventListener("change", switchNotes));
  $("sw-save").addEventListener("click", async () => {
    const settings = Object.assign({}, site.settings, { visitorSiteOn: $("sw-site").checked, requestsOn: $("sw-req").checked, shuttleOn: $("sw-shuttle").checked, offlineMessage: $("sw-msg").value.trim() });
    try { await saveSite(Object.assign({}, site, { settings })); fillSwitches(); say($("sw-out"), "Saved. The visitor site is updated.", true); loadServer(); }
    catch (err) { say($("sw-out"), err.message); }
  });

  async function loadServer() {
    let s;
    try { s = await api("/api/server/status"); } catch { return; }
    const u = s.updates;
    $("srv-when").textContent = `Updated ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}`;
    const errs = s.logCounts.error;
    $("srv-badge").hidden = !errs; $("srv-badge").textContent = errs;
    const fact = (label, value, note, cls = "") => `<div class="${cls}">${R.esc(label)}<b>${value}</b>${note ? R.esc(note) : ""}</div>`;
    $("srv-facts").innerHTML = [
      fact("Visitor site", s.switches.visitorSiteOn ? "On" : "Off", `Quote requests ${s.switches.requestsOn ? "on" : "off"} · Shuttle ${s.switches.shuttleOn ? "on" : "off"}`, s.switches.visitorSiteOn ? "good" : "bad"),
      fact("Running for", ago(s.startedAt), `Since ${when(s.startedAt)}`),
      fact("Version", R.esc(s.app ? "v" + s.app : "?") + (u.version ? ` · update <b>${R.esc(String(u.version).slice(0, 7))}</b>` : ""), u.versionDate ? `Installed update from ${when(u.versionDate)}` : ""),
      fact("Visits, last hour", s.lastHour.requests.toLocaleString(), `Average answer ${s.lastHour.avgMs} ms`),
      fact("Problems, last hour", `${errs} error${errs === 1 ? "" : "s"}`, `${s.logCounts.warn} warning${s.logCounts.warn === 1 ? "" : "s"}`, errs ? "bad" : "good"),
      fact("New quote requests", s.newRequests, `${s.sessions} staff logged in`),
      fact("Memory", `${s.memoryMb} MB`, `Node ${s.node}`),
      fact("Auto-restart", s.supervised ? "On" : "Off", s.supervised ? "Started by start-rentals.bat" : "Started without start-rentals.bat", s.supervised ? "good" : "bad"),
    ].join("");
    const max = Math.max(1, ...s.traffic.map(t => t.n));
    $("srv-bars").innerHTML = s.traffic.map(t => `<span class="${t.errors ? "err" : ""}" style="height:${Math.round(t.n / max * 100)}%" title="${new Date(t.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}: ${t.n} visits"></span>`).join("");
    $("srv-restart").disabled = !s.supervised;
    $("upd-state").textContent = !u.enabled ? `Automatic updates are off. ${u.reason || ""}`
      : u.lastError ? `Last check had a problem: ${u.lastError}`
      : `Checks GitHub every few minutes and installs new versions by itself. Last checked ${u.lastCheck ? ago(u.lastCheck) + " ago" : "not yet"}.`;
    $("upd-check").disabled = !u.enabled;
  }
  async function loadUpdates() {
    try {
      const { history } = await api("/api/server/updates");
      $("upd-hist").innerHTML = history.length ? history.map(h => `<li><code>${R.esc(h.hash)}</code><span class="muted">${R.esc(when(h.date))}</span><span>${R.esc(h.subject)}</span></li>`).join("") : `<li class="muted">No update history (not installed with git).</li>`;
    } catch {}
  }
  $("upd-check").addEventListener("click", async () => {
    $("upd-out").className = ""; $("upd-out").textContent = "Checking…";
    try {
      const { result, state } = await api("/api/server/check-updates", { method: "POST" });
      if (result === "updated") say($("upd-out"), "New version installed. The site is restarting; this page will reconnect in a few seconds.", true);
      else if (result === "up-to-date") say($("upd-out"), "Already up to date.", true);
      else say($("upd-out"), state.lastError || "Couldn't check right now.");
      loadServer(); loadUpdates();
    } catch (err) { say($("upd-out"), err.message); }
  });
  $("srv-restart").addEventListener("click", async e => {
    const b = e.currentTarget;
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Click again to restart"; setTimeout(() => { delete b.dataset.armed; b.textContent = "Restart the site"; }, 5000); return; }
    delete b.dataset.armed; b.textContent = "Restart the site";
    try { await api("/api/server/restart", { method: "POST" }); say($("srv-out"), "Restarting… this page reconnects in a few seconds.", true); setTimeout(loadServer, 4000); }
    catch (err) { say($("srv-out"), err.message); }
  });

  async function loadBackups() {
    try {
      const { backups, copy } = await api("/api/server/backups");
      $("bk-copy").innerHTML = copy && copy.on
        ? `<b class="k-on">Copy off this PC: on</b>, to <code>${R.esc(copy.to)}</code>.` + (copy.last ? ` Last copy: ${R.esc(when(copy.last.at))}, ${copy.last.ok ? "done" : `<span class="note-err">failed: ${R.esc(copy.last.error)}</span>`}.` : " The next backup will be copied there.")
        : `<b class="k-off">Copy off this PC: off.</b> Backups are only on this PC. See "How to keep a copy off this PC" below.`;
      const kindName = k => ({ nightly: "Nightly", manual: "Back up now", "before-restore": "Before a restore" }[k] || k);
      $("bk-table").innerHTML = `<thead><tr><th>Made</th><th>Kind</th><th>Download</th><th></th></tr></thead><tbody>${backups.length ? backups.map(b => `<tr>
        <td>${R.esc(when(b.at))}</td><td>${R.esc(kindName(b.kind))}</td>
        <td>${b.files.map(f => `<a href="/api/server/backups/${encodeURIComponent(b.name)}/${encodeURIComponent(f)}">${R.esc({ "site.json": "Prices", "requests.json": "Requests", "users.json": "Logins", "pricechecks.json": "Price checks" }[f] || f)}</a>`).join(" · ")}</td>
        <td><button class="btn small" type="button" data-restore="${R.esc(b.name)}">Restore</button></td></tr>`).join("") : `<tr><td colspan="4" class="muted">No backups yet. The first nightly one is made at 12:30 AM.</td></tr>`}</tbody>`;
    } catch {}
  }
  $("bk-make").addEventListener("click", async () => {
    try { await api("/api/server/backups", { method: "POST" }); say($("bk-out"), "Backup made.", true); loadBackups(); }
    catch (err) { say($("bk-out"), err.message); }
  });
  $("bk-table").addEventListener("click", async e => {
    const b = e.target.closest("[data-restore]"); if (!b) return;
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Click again to restore"; return; }
    try { await api(`/api/server/backups/${encodeURIComponent(b.dataset.restore)}/restore`, { method: "POST" }); say($("bk-out"), "Restored. Reloading…", true); setTimeout(() => location.reload(), 1200); }
    catch (err) { say($("bk-out"), err.message); }
  });

  async function loadLog(reset) {
    if (reset) { logAfter = 0; $("srv-log").innerHTML = ""; }
    let lines;
    try { ({ lines } = await api(`/api/server/logs?after=${logAfter}&level=${logLevel}&q=${encodeURIComponent(logQ)}`)); } catch { return; }
    const box = $("srv-log"), atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    if (lines.length) {
      logAfter = lines[lines.length - 1].seq;
      box.insertAdjacentHTML("beforeend", lines.map(l => `<div class="${l.level}"><time>${new Date(l.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" })}</time> ${R.esc(l.text)}</div>`).join(""));
      while (box.children.length > 1500) box.firstElementChild.remove();
      if (atBottom || reset) box.scrollTop = box.scrollHeight;
    } else if (reset) box.innerHTML = `<div class="muted">Nothing to show.</div>`;
  }
  $("log-levels").addEventListener("click", e => {
    const b = e.target.closest("[data-level]"); if (!b) return;
    logLevel = b.dataset.level;
    $("log-levels").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
    loadLog(true);
  });
  let logT; $("log-q").addEventListener("input", e => { clearTimeout(logT); logT = setTimeout(() => { logQ = e.target.value; loadLog(true); }, 300); });

  /* Lead alerts (admins): status and a test button. Settings are in .env on the server PC. */
  async function loadAlerts() {
    try {
      const a = await api("/api/server/alerts");
      $("al-status").innerHTML = a.configured
        ? `<b class="k-on">On</b>, ${[a.to.length ? `emails to ${R.esc(a.to.join(", "))}` : "", (a.texts || []).length ? `short texts to ${R.esc(a.texts.join(", "))}` : ""].filter(Boolean).join(" and ")}.` + (a.last ? ` Last alert: ${R.esc(new Date(a.last.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }))}, ${a.last.ok ? "sent" : `<span class="note-err">not sent: ${R.esc(a.last.error)}</span>`}.` : "")
        : `<b class="k-off">Off</b>. Add the email settings to .env (see "How to set up alerts" below).`;
      if (a.configured) {
        const l = a.last;
        $("al-status").innerHTML += `<br><span class="muted">Signs in as <b>${R.esc(a.user || "(no SMTP_USER)")}</b>, sends from <b>${R.esc(a.from)}</b>, through <b>${R.esc(a.host)}:${R.esc(String(a.port))}</b>.</span>`
          + (l ? `<br><span class="muted">Last alert ${R.esc(new Date(l.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }))}: ${l.ok ? `accepted by the email server${(l.replies || []).length ? ` (its answer: ${R.esc(l.replies.join(" · "))})` : ""}` : `<b class="k-off">not sent</b>: ${R.esc(l.error || "")}`}</span>` : "");
      }
      if (a.env) {
        const e = a.env, want = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "ALERT_TO"];
        const have = new Set(e.keys), missing = want.filter(k => !have.has(k));
        $("al-status").innerHTML += `<br><span class="muted">Settings file: <code>${R.esc(e.file)}</code>: ${e.found ? `found${e.keys.length ? `, with ${R.esc(e.keys.join(", "))}` : ", but no settings in it"}` : "<b class=\"k-off\">not found</b>"}.${e.note ? ` ${R.esc(e.note)}.` : ""}${e.found && missing.length ? ` <b>Missing or blank: ${R.esc(missing.join(", "))}.</b>` : ""}</span>`
          + `<br><span class="muted">Running on the PC named <b>${R.esc(a.pc || "?")}</b> since ${R.esc(new Date(a.startedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }))}.</span>`;
      }
      $("al-test").disabled = !a.configured; $("sum-send").disabled = !a.configured;
      const s = a.summary || {};
      $("sum-status").innerHTML = !a.configured ? `<span class="muted">Turns on with the alerts.</span>`
        : !s.at ? `<b class="k-off">Off</b> (DAILY_SUMMARY_AT=off in .env).`
        : `<b class="k-on">On</b>, at ${R.esc(fmtClock(s.at))} Monday to Saturday.` + (s.last ? ` Last: ${R.esc(new Date(s.last.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }))}, ${s.last.skipped ? "nobody waiting, so no email" : s.last.ok ? `sent (${s.last.count} waiting)` : `<span class="note-err">not sent: ${R.esc(s.last.error)}</span>`}.` : "");
    } catch (err) { $("al-status").textContent = err.message; }
  }
  const fmtClock = t => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
  $("sum-send").addEventListener("click", async () => {
    $("sum-send").disabled = true; say($("sum-out"), "Sending…", true);
    try { await api("/api/server/test-summary", { method: "POST" }); say($("sum-out"), "Summary sent. Check your email.", true); }
    catch (err) { say($("sum-out"), err.message); }
    finally { loadAlerts(); }
  });
  $("weekly-send").addEventListener("click", async () => {
    $("weekly-send").disabled = true; say($("weekly-out"), "Sending…", true);
    try { await api("/api/server/test-weekly", { method: "POST" }); say($("weekly-out"), "Report sent. Check your email.", true); }
    catch (err) { say($("weekly-out"), err.message); }
    finally { $("weekly-send").disabled = false; }
  });
  $("health-send").addEventListener("click", async () => {
    $("health-send").disabled = true; say($("health-out"), "Sending…", true);
    try { await api("/api/server/test-health", { method: "POST" }); say($("health-out"), "Health check sent. Check your email.", true); }
    catch (err) { say($("health-out"), err.message); }
    finally { $("health-send").disabled = false; }
  });
  $("al-test").addEventListener("click", async () => {
    $("al-test").disabled = true; say($("al-out"), "Sending…", true);
    try { await api("/api/server/test-alert", { method: "POST" }); say($("al-out"), "Test alert sent. Check your email or phone.", true); }
    catch (err) { say($("al-out"), err.message); }
    finally { $("al-test").disabled = false; loadAlerts(); }
  });

  /* Weekly report key (admins): lets the Thursday review read the anonymous usage summary. */
  let rkKey = "";
  async function rkLoad() { if (!rkKey) rkKey = (await api("/api/server/report-key")).key; return rkKey; }
  $("rk-show").addEventListener("click", async () => {
    try { const shown = $("rk-show").textContent === "Hide"; $("rk-key").textContent = shown ? "•".repeat(32) : await rkLoad(); $("rk-show").textContent = shown ? "Show" : "Hide"; }
    catch (err) { say($("rk-out"), err.message); }
  });
  $("rk-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(await rkLoad()); say($("rk-out"), "Copied. Paste it only into the secure key form.", true); }
    catch (err) { say($("rk-out"), "Couldn't copy. Press Show and copy it by hand."); }
  });
  $("rk-new").addEventListener("click", async () => {
    if (!confirm("Make a new key? The old key stops working, so the weekly review needs the new one.")) return;
    try { rkKey = (await api("/api/server/report-key", { method: "POST" })).key; $("rk-key").textContent = "•".repeat(32); $("rk-show").textContent = "Show"; say($("rk-out"), "New key made. Copy it into the secure key form again.", true); }
    catch (err) { say($("rk-out"), err.message); }
  });

  /* Where visitors drop off: each visit counted once per step. Points out the biggest drop in plain words. */
  function funnelHtml(f) {
    if (!f || !f.steps || !f.steps.landed) return `<p class="muted">Counting started Dec 23, 2026. Check back in a few days.</p>`;
    const s = f.steps, rows = [["landed", "Opened the site"], ["prices", "Saw the prices"], ["priced", "Priced a vehicle"], ["form", "Opened the request form"], ["sent", "Sent a request"]];
    const pct = (n, of) => of ? Math.round(n / of * 100) : 0;
    let worst = null;
    for (let i = 1; i < rows.length; i++) { const a = s[rows[i - 1][0]], b = s[rows[i][0]], lost = a - b; if (a >= 5 && (!worst || lost / a > worst.rate)) worst = { rate: lost / a, from: rows[i - 1][1], to: rows[i][1], lost }; }
    const HINT = { "Saw the prices": "Many leave at the first question. Its wording or the photo behind it may need work.", "Priced a vehicle": "People see prices but don't try one. The \u201cPrice this\u201d buttons may need to stand out more.", "Opened the request form": "People price a vehicle but don't ask for it. The price itself, or how to ask, may be the issue.", "Sent a request": "People open the form but don't send it. The form may feel long or ask too much." };
    return `<ul class="hbars funnel">${rows.map(([k, label]) => `<li><span class="hb-label">${label}</span><span class="hb-track"><span style="width:${Math.max(2, pct(s[k], s.landed))}%"></span></span><b>${s[k]}</b></li>`).join("")}</ul>
      <p style="font-size:14px;margin:6px 0 0">${s.contact ? `<b>${s.contact}</b> visit${s.contact === 1 ? "" : "s"} tapped Call or Text instead of the form. ` : ""}${worst && worst.lost > 0 ? `Biggest drop: <b>${pct(worst.lost, worst.lost + (s[rows.find(r => r[1] === worst.to)[0]]))}%</b> stop between \u201c${worst.from}\u201d and \u201c${worst.to}\u201d. ${HINT[worst.to] || ""}` : ""}</p>
      <p class="muted" style="font-size:12px;margin:4px 0 0">Each visit counts once per step. No names, cookies or addresses.</p>`;
  }
  /* Make photos lighter: re-save each big uploaded photo in this browser, then the server swaps it in. */
  $("ph-light").addEventListener("click", async () => {
    const b = $("ph-light"); b.disabled = true; $("ph-list").innerHTML = "";
    try {
      // Every uploaded photo the site uses (not logos, not the built-in photos).
      const used = new Set(), walk = (v, k) => { if (k === "logo") return; if (Array.isArray(v)) v.forEach(x => walk(x)); else if (v && typeof v === "object") Object.entries(v).forEach(([kk, x]) => walk(x, kk)); else if (typeof v === "string" && /^[a-f0-9]{16}\.(jpg|webp)$/.test(v)) used.add(v); };
      walk(site);
      if (!used.size) { say($("ph-out"), "No uploaded photos to do.", true); return; }
      let saved = 0, done = 0;
      for (const f of used) {
        say($("ph-out"), `Working on photo ${done + 1} of ${used.size}…`, true);
        const li = document.createElement("li"); $("ph-list").append(li);
        try {
          const got = await fetch(`/logos/${f}`);
          if (!got.ok) { li.textContent = `A photo the site uses (${f}) is missing from this PC, so it was skipped.`; done++; continue; }
          const blob = await got.blob();
          const img = await createImageBitmap(blob);
          const k = Math.min(1, 1100 / img.width), cv = document.createElement("canvas");
          cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
          const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
          let url = cv.toDataURL("image/webp", 0.72);
          if (!url.startsWith("data:image/webp")) url = cv.toDataURL("image/jpeg", 0.76); // browsers that can't make WebP
          const newSize = Math.round(url.length * 0.75 - 30);
          if (newSize > blob.size * 0.8) { li.textContent = `A photo (${Math.round(blob.size / 1024)} KB) is already light. Left as it is.`; done++; continue; }
          const r = await api("/api/server/photo-swap", { method: "POST", body: { from: f, dataUrl: url } });
          saved += blob.size - newSize; done++;
          li.innerHTML = `<img src="/logos/${R.esc(r.file)}" alt="" style="height:36px;vertical-align:middle;border-radius:4px;margin-right:8px">${Math.round(blob.size / 1024)} KB → <b>${Math.round(newSize / 1024)} KB</b>, used in ${r.places} place${r.places === 1 ? "" : "s"}`;
        } catch (err) { li.textContent = `A photo couldn't be done: ${err.message}`; done++; }
      }
      await loadSite();
      say($("ph-out"), saved ? `Done. ${Math.round(saved / 1024)} KB lighter in total.` : "Done. Your photos were already light.", true);
    } catch (err) { say($("ph-out"), err.message); }
    finally { b.disabled = false; }
  });
  $("ow-copy").addEventListener("click", async () => {
    try {
      const { code } = await api("/api/server/offline-worker");
      try { await navigator.clipboard.writeText(code); } catch { const t = document.createElement("textarea"); t.value = code; document.body.append(t); t.select(); document.execCommand("copy"); t.remove(); }
      say($("ow-out"), "Copied. Now follow the steps above to paste it into Cloudflare.", true); $("ow-help").open = true;
    } catch (err) { say($("ow-out"), err.message); }
  });
  /* Website visitors: the same anonymous counts the Thursday review reads. */
  let visDays = 7;
  async function loadVisitors() {
    let s; try { s = await api(`/api/server/usage?days=${visDays}`); } catch (err) { $("vis-body").textContent = err.message; return; }
    const bars = (rows, label, value) => { const max = Math.max(1, ...rows.map(value)); return rows.length ? `<ul class="hbars">${rows.map(r =>
      `<li><span class="hb-label">${R.esc(label(r))}</span><span class="hb-track"><span style="width:${Math.max(2, Math.round(value(r) / max * 100))}%"></span></span><b>${value(r)}</b></li>`).join("")}</ul>` : `<p class="muted">None yet.</p>`; };
    const BTN = { "all-prices": "Just show me all prices", starter: "Picked where they're coming from", "text-us": "Text us", call: "Call (phone number)", start: "Start your rental", email: "Email me this quote", callback: "Call me back", vehicles: "Vehicle window", compare: "Compare prices", directions: "Directions", brochure: "Brochure", price: "Kiosk: see price", question: "Kiosk: ask a question", "brochure-qr": "Kiosk: brochure QR", spanish: "Kiosk: Spanish", print: "Brochure: print", share: "Brochure: share", text: "Brochure: text", qr: "Brochure: QR", lookup: "Compare: look up" };
    const web = s.requests.from.website, views = s.views.total;
    $("vis-body").innerHTML = `
      <div class="vis-stats">
        <div><b>${views}</b><span>page views</span></div>
        <div><b>${s.arrivals ? s.arrivals.total : 0}</b><span>visits arriving</span></div>
        <div><b>${web}</b><span>website requests${views ? ` (1 per ${Math.round(views / Math.max(1, web))} views)` : ""}</span></div>
        <div><b>${s.taps.calls}</b><span>phone number taps</span></div>
      </div>
      <h3 class="vis-h">Where visitors drop off</h3>
      ${funnelHtml(s.funnel)}
      <h3 class="vis-h">Where visitors came from</h3>
      ${s.arrivals && s.arrivals.total ? bars(s.arrivals.list, r => r.source, r => r.visits) : `<p class="muted">Counting started Dec 22, 2026. Check back in a few days.</p>`}
      <h3 class="vis-h">Campaigns and posts</h3>
      <p class="muted">Anonymous visits from tagged links, with form and contact activity. A sent request is not a confirmed booking. Up to 90 days.</p>
      ${s.marketing && s.marketing.rows.length ? `<ul style="list-style:none;padding:0;margin:0">${s.marketing.rows.map(r => `<li style="padding:8px 0;border-bottom:1px solid var(--line,#aaa);overflow-wrap:anywhere"><b>${R.esc(r.source)} · ${R.esc(r.campaign || "No campaign")} · ${R.esc(r.post || "No post")}</b><br><span class="muted">${R.plural(Number(r.visits), "visit")} · ${R.plural(Number(r.formsOpened), "form")} opened · ${R.plural(Number(r.requestsSent), "request")} sent · ${R.plural(Number(r.contactVisits), "visit")} that called or texted</span></li>`).join("")}</ul>` : `<p class="muted">No tagged campaign visits yet. Use ?src=instagram&amp;campaign=sundance-2027&amp;post=2027-01-08-tickets (public labels only).</p>`}
      <h3 class="vis-h">Most-visited pages</h3>
      ${bars(s.views.pages.slice(0, 8), r => r.page.replace(/^Website page: /, ""), r => r.views)}
      <h3 class="vis-h">Buttons tapped</h3>
      ${bars(s.taps.list.slice(0, 10), r => `${BTN[r.button] || r.button}${/Main visitor page|Dealership counter/.test(r.page) ? "" : " · " + r.page.replace(/^[^:]+: /, "")}`, r => r.taps)}
      <p class="muted" style="font-size:12px;margin-top:10px">${R.esc(s.period.from)} to ${R.esc(s.period.to)} · ${s.views.devices.phone || 0} on phones, ${s.views.devices.computer || 0} on computers.</p>`;
  }
  document.querySelectorAll("[data-vis-days]").forEach(b => b.addEventListener("click", () => {
    visDays = Number(b.dataset.visDays);
    document.querySelectorAll("[data-vis-days]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    loadVisitors();
  }));

  /* Specials (Specials tab): timed deals on vehicles, saved in settings.promos. */
  let spEdit = null; // the special being edited (a copy), or null
  const SP_STATE = { on: ["Showing now", "good"], soon: ["Starts later", ""], ended: ["Ended", "muted"], paused: ["Paused", "muted"], offday: ["Not today (weekday rule)", ""] };
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const mainVehicles = () => R.allItems({ sections: site.sections || [] }).map(x => x.item);
  const pad2 = n => String(n).padStart(2, "0");
  const stampAdd = (stamp, mins) => { const t = new Date(Date.UTC(+stamp.slice(0, 4), +stamp.slice(5, 7) - 1, +stamp.slice(8, 10), +stamp.slice(11, 13), +stamp.slice(14, 16)) + mins * 60000); return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}T${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`; };
  const niceStamp = s => { if (!s) return ""; const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16))); return d.toLocaleString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  function spPages() {
    const out = [["", "Main website and leisure pages (hotels, ski trips, Sundance…)"]];
    for (const c of site.partners || []) { out.push([c.slug, `Only ${c.label}`]); for (const l of c.locations || []) out.push([l.slug, `Only ${l.name} (${c.label})`]); }
    return out;
  }
  function spSummary(p) {
    const names = p.items.length ? p.items.map(id => (mainVehicles().find(i => i.id === id) || { name: "(removed vehicle)" }).name).join(", ") : "Every vehicle";
    const when = `${p.start ? niceStamp(p.start) : "Now"} → ${p.end ? niceStamp(p.end) : "no end"}`;
    const rules = [p.weekdays.length ? "Only " + p.weekdays.map(d => WEEKDAYS[d]).join(", ") : "", p.minFree ? `only while ${p.minFree}+ are free` : "", p.page ? `only on /${p.page}` : ""].filter(Boolean).join(" · ");
    return { names, when, rules };
  }
  function drawSpecials() {
    const list = (site.settings.promos || []);
    const on = list.filter(p => R.promoState(p) === "on").length;
    $("sp-badge").hidden = !on; $("sp-badge").textContent = on;
    $("sp-list").innerHTML = list.length ? list.map(p => {
      const s = spSummary(p), [label, cls] = SP_STATE[R.promoState(p)];
      return `<div class="sp-item" data-sp="${R.esc(p.id)}">
        <div class="sp-main"><b>${R.esc(p.name)}</b> <span class="sp-state ${cls}">${R.esc(label)}${R.promoState(p) === "on" && p.end ? " · " + R.esc(R.promoEnds(p, "en")) : ""}</span>
          <div class="muted">${R.esc(R.promoDeal(p))} · ${R.esc(s.names)}</div>
          <div class="muted">${R.esc(s.when)}${s.rules ? " · " + R.esc(s.rules) : ""}</div></div>
        <div class="sp-acts"><button class="btn small" type="button" data-sp-act="edit">Edit</button><button class="btn small" type="button" data-sp-act="copy">Copy</button><button class="btn small" type="button" data-sp-act="pause">${p.paused ? "Turn on" : "Pause"}</button><button class="btn small ghost danger" type="button" data-sp-act="delete">Delete</button></div>
      </div>`;
    }).join("") : `<p class="muted">No specials yet. Click <b>Add a special</b> to make one.</p>`;
    drawGroups();
  }
  /* Group discounts (military, students, first responders...): % off the rate; customers pick it in
     the estimate and staff check ID at pickup. */
  function drawGroups() {
    const gs = site.settings.groups || [];
    $("gd-list").innerHTML = gs.map((g, i) => `<div class="gd-row" data-gd="${i}">
      <input data-gd-f="name" value="${R.esc(g.name)}" maxlength="60" aria-label="Group name" placeholder="Military">
      <input data-gd-f="nameEs" value="${R.esc(g.nameEs || "")}" maxlength="80" aria-label="Spanish name" placeholder="Militares">
      <label class="gd-pct"><input data-gd-f="pct" type="number" min="1" max="90" value="${R.esc(String(g.pct))}" aria-label="Percent off"> % off</label>
      <input data-gd-f="idNote" value="${R.esc(g.idNote || "")}" maxlength="140" aria-label="ID note" placeholder="Show your military ID at pickup.">
      <label class="check"><input type="checkbox" data-gd-f="on" ${g.off ? "" : "checked"}> On</label>
      <button class="btn small ghost danger" type="button" data-gd-del>Remove</button></div>`).join("") || `<p class="muted">No group discounts yet.</p>`;
    $("gd-stack").checked = !!site.settings.discountStack;
  }
  function readGroups() {
    return [...document.querySelectorAll("#gd-list [data-gd]")].map(row => {
      const f = k => row.querySelector(`[data-gd-f="${k}"]`), old = (site.settings.groups || [])[Number(row.dataset.gd)] || {};
      return { id: old.id || uid(), name: f("name").value.trim(), nameEs: f("nameEs").value.trim(), pct: Number(f("pct").value) || 0, idNote: f("idNote").value.trim(), idNoteEs: old.idNoteEs || "", off: !f("on").checked };
    });
  }
  $("gd-add").addEventListener("click", () => { const gs = readGroups(); gs.push({ id: uid(), name: "", nameEs: "", pct: 10, idNote: "", off: false }); site.settings.groups = gs; drawGroups(); });
  $("gd-starter").addEventListener("click", () => {
    const gs = readGroups(), have = new Set(gs.map(g => g.name.toLowerCase()));
    [["Military", "Militares", "Show your military or veteran ID at pickup."], ["Students", "Estudiantes", "Show your student ID at pickup."], ["First responders (EMTs, police, firefighters)", "Personal de emergencia (paramédicos, policías, bomberos)", "Show your work ID at pickup."]]
      .forEach(([name, nameEs, idNote]) => { if (!have.has(name.toLowerCase())) gs.push({ id: uid(), name, nameEs, pct: 10, idNote, off: false }); });
    site.settings.groups = gs; drawGroups();
  });
  $("gd-list").addEventListener("click", e => { if (!e.target.closest("[data-gd-del]")) return; const gs = readGroups(); gs.splice(Number(e.target.closest("[data-gd]").dataset.gd), 1); site.settings.groups = gs; drawGroups(); });
  $("gd-save").addEventListener("click", async () => {
    const gs = readGroups().filter(g => g.name);
    if (gs.some(g => !(g.pct > 0 && g.pct <= 90))) return say($("gd-out"), "Each group needs a discount from 1% to 90%.", false);
    try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { groups: gs, discountStack: $("gd-stack").checked }) })); drawGroups(); say($("gd-out"), "Saved. Customers can pick these in the estimate.", true); }
    catch (e) { say($("gd-out"), e.message, false); }
  });
  function spForm() {
    const p = spEdit, el = $("sp-editor"); el.hidden = !p; if (!p) { el.innerHTML = ""; return; }
    const veh = mainVehicles();
    el.innerHTML = `<h3 style="margin-top:0">${p._new ? "New special" : "Edit special"}</h3>
      <div class="ed-settings">
        <div class="field"><label for="sp-name">Name customers see</label><input id="sp-name" maxlength="80" value="${R.esc(p.name)}" placeholder="Flash sale: Corolla"></div>
        <div class="field"><label for="sp-nameEs">In Spanish <span class="hint">(optional)</span></label><input id="sp-nameEs" maxlength="100" value="${R.esc(p.nameEs)}" placeholder="Oferta relámpago: Corolla"></div>
        <div class="field"><label for="sp-text">Short line <span class="hint">(optional)</span></label><input id="sp-text" maxlength="200" value="${R.esc(p.text)}" placeholder="One hour only. Send your request to lock in the price."></div>
        <div class="field"><label for="sp-textEs">Short line in Spanish <span class="hint">(optional)</span></label><input id="sp-textEs" maxlength="240" value="${R.esc(p.textEs)}"></div>
      </div>
      <fieldset class="sp-set"><legend>The deal</legend>
        <div class="sp-row"><select id="sp-kind" aria-label="Kind of deal">${[["package", "Package: a set price for a set number of days"], ["pct", "% off the rate"], ["off", "$ off the day rate"], ["price", "Special day rate ($ per day)"]].map(([k, l]) => `<option value="${k}" ${p.kind === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        <div class="sp-row"><span id="sp-days-wrap"><input id="sp-days" type="number" min="1" max="29" value="${R.esc(String(p.days || 3))}" aria-label="Number of days" style="max-width:80px"> days for $</span><span id="sp-amt-pre"></span>
        <input id="sp-amount" type="number" min="0" step="0.01" value="${R.esc(String(p.amount || ""))}" aria-label="Amount" style="max-width:120px"> <span id="sp-amt-post" class="muted"></span></div>
        <p class="muted" id="sp-preview" style="margin:4px 0 0"></p>
        <p class="muted" style="font-size:12px;margin:4px 0 0">Specials change only the day or week rate; taxes and fees are added as usual. A package is for exactly that many days: shorter or longer rentals get normal prices.</p>
      </fieldset>
      <fieldset class="sp-set"><legend>Vehicles <span class="hint">(none ticked = every vehicle)</span></legend>
        <div class="sp-checks">${veh.map(i => `<label class="check"><input type="checkbox" data-sp-veh="${R.esc(i.id)}" ${p.items.includes(i.id) ? "checked" : ""}> ${R.esc(i.name)}</label>`).join("")}</div>
      </fieldset>
      <fieldset class="sp-set"><legend>When it shows <span class="hint">(store time)</span></legend>
        <div class="sp-row"><label>Starts <input id="sp-start" type="datetime-local" value="${R.esc(p.start)}"></label><label>Ends <input id="sp-end" type="datetime-local" value="${R.esc(p.end)}"></label></div>
        <div class="sp-row sp-quick">Quick: <button class="btn small" type="button" data-sp-quick="hour">Next hour</button><button class="btn small" type="button" data-sp-quick="today">Rest of today</button><button class="btn small" type="button" data-sp-quick="weekend">This weekend</button><button class="btn small" type="button" data-sp-quick="week">Next 7 days</button><button class="btn small" type="button" data-sp-quick="forever">Starting now, no end</button></div>
        <p class="muted" style="font-size:12px;margin:4px 0 0">Leave Starts blank to start now, and Ends blank for no end.</p>
        <div class="sp-checks" style="margin-top:8px"><span class="muted">Only on these days <span class="hint">(none ticked = every day)</span>:</span> ${WEEKDAYS.map((d, i) => `<label class="check"><input type="checkbox" data-sp-day="${i}" ${p.weekdays.includes(i) ? "checked" : ""}> ${d}</label>`).join("")}</div>
      </fieldset>
      <fieldset class="sp-set"><legend>Extra rules <span class="hint">(optional)</span></legend>
        <div class="sp-row"><label>Only while at least <input id="sp-minFree" type="number" min="0" max="999" value="${R.esc(String(p.minFree || ""))}" style="max-width:80px"> of that vehicle are free today</label></div>
        <p class="muted" style="font-size:12px;margin:2px 0 8px">Uses the counts in Calendar. Good for vehicles that sit: the special hides itself once they start renting.</p>
        <div class="sp-row"><label>Shows on <select id="sp-page">${spPages().map(([v, l]) => `<option value="${R.esc(v)}" ${p.page === v ? "selected" : ""}>${R.esc(l)}</option>`).join("")}</select></label></div>
      </fieldset>
      <div class="actions"><button class="btn primary" type="button" id="sp-save">Save special</button><button class="btn" type="button" id="sp-cancel">Cancel</button><span id="sp-form-out" role="status"></span></div>`;
    spPreview();
  }
  function spRead() {
    const p = spEdit, v = id => $(id).value.trim();
    Object.assign(p, { name: v("sp-name"), nameEs: v("sp-nameEs"), text: v("sp-text"), textEs: v("sp-textEs"), kind: $("sp-kind").value, amount: Number($("sp-amount").value) || 0, days: Math.max(1, Math.min(29, Math.round(Number($("sp-days").value) || 3))),
      start: v("sp-start").slice(0, 16), end: v("sp-end").slice(0, 16), minFree: Math.max(0, Math.round(Number($("sp-minFree").value) || 0)), page: $("sp-page").value,
      items: [...document.querySelectorAll("[data-sp-veh]:checked")].map(x => x.dataset.spVeh),
      weekdays: [...document.querySelectorAll("[data-sp-day]:checked")].map(x => Number(x.dataset.spDay)) });
    return p;
  }
  function spPreview() {
    const p = spRead(), veh = mainVehicles().filter(i => !p.items.length || p.items.includes(i.id)).slice(0, 3);
    $("sp-days-wrap").hidden = p.kind !== "package";
    $("sp-amt-pre").textContent = p.kind === "pct" ? "" : p.kind === "package" ? "" : "$";
    $("sp-amt-post").textContent = p.kind === "pct" ? "% off the rate" : p.kind === "off" ? "off per day" : p.kind === "price" ? "per day" : "for the rental, before taxes and fees";
    $("sp-preview").textContent = !(p.amount > 0) || !veh.length ? "" : p.kind === "package"
      ? "Normally: " + veh.map(i => { const n = R.priceFor(i, p.days, site.settings).rental; return `${i.name} ${R.plural(p.days, "day")} ${R.fmt(n)}${n <= p.amount ? " (already cheaper!)" : ""}`; }).join(" · ")
      : "e.g. " + veh.map(i => `${i.name}: ${R.fmt(R.rates(i, site.settings).daily)} → ${R.fmt(R.promoDaily(p, R.rates(i, site.settings).daily))}/day`).join(" · ");
  }
  async function spSave(list, msg) {
    try { await saveSite(Object.assign({}, site, { settings: Object.assign({}, site.settings, { promos: list }) })); spEdit = null; spForm(); drawSpecials(); if (msg) say($("sp-out"), msg, true); }
    catch (e) { say($("sp-out"), e.message, false); }
  }
  $("sp-add").addEventListener("click", () => { spEdit = { id: uid(), _new: true, name: "", nameEs: "", text: "", textEs: "", items: [], kind: "package", days: 3, amount: 0, start: "", end: "", weekdays: [], minFree: 0, page: "", paused: false }; spForm(); $("sp-name").focus(); });
  $("sp-editor").addEventListener("input", () => spPreview());
  $("sp-editor").addEventListener("click", e => {
    const q = e.target.closest("[data-sp-quick]");
    if (q) {
      const now = R.stampOf(), day = now.slice(0, 10), dow = R.parseDate(day).getUTCDay();
      let start = now, end = "";
      if (q.dataset.spQuick === "hour") end = stampAdd(now, 60);
      if (q.dataset.spQuick === "today") end = day + "T23:59";
      if (q.dataset.spQuick === "week") end = stampAdd(now, 7 * 24 * 60);
      if (q.dataset.spQuick === "weekend") { const fri = R.addDaysIso(day, dow === 6 ? -1 : dow === 0 ? -2 : 5 - dow); start = dow >= 5 || dow === 0 ? now : fri + "T00:00"; end = R.addDaysIso(fri, 2) + "T23:59"; }
      $("sp-start").value = start; $("sp-end").value = end; spPreview(); return;
    }
    if (e.target.id === "sp-cancel") { spEdit = null; spForm(); return; }
    if (e.target.id === "sp-save") {
      const p = spRead();
      if (!p.name) return say($("sp-form-out"), "Give it a name customers will see.", false);
      if (!(p.amount > 0)) return say($("sp-form-out"), "Type the deal amount.", false);
      if (p.kind === "pct" && p.amount > 90) return say($("sp-form-out"), "Up to 90% off.", false);
      if (p.kind !== "package") delete p.days;
      if (p.start && p.end && p.end <= p.start) return say($("sp-form-out"), "The end has to be after the start.", false);
      if (!p.start) p.start = R.stampOf();
      const { _new, ...clean } = p, list = (site.settings.promos || []).slice(), i = list.findIndex(x => x.id === p.id);
      if (i >= 0) list[i] = clean; else list.unshift(clean);
      spSave(list, `Saved. ${R.promoState(clean) === "on" ? "It's showing on the website now." : "It'll show by itself when it starts."}`);
    }
  });
  $("sp-list").addEventListener("click", e => {
    const b = e.target.closest("[data-sp-act]"); if (!b) return;
    const id = b.closest("[data-sp]").dataset.sp, list = (site.settings.promos || []).slice(), i = list.findIndex(x => x.id === id), p = list[i]; if (!p) return;
    if (b.dataset.spAct === "edit") { spEdit = JSON.parse(JSON.stringify(p)); spForm(); $("sp-editor").scrollIntoView({ behavior: "smooth" }); }
    if (b.dataset.spAct === "copy") { spEdit = Object.assign(JSON.parse(JSON.stringify(p)), { id: uid(), _new: true, name: p.name + " (copy)", start: "", end: "", paused: false }); spForm(); $("sp-editor").scrollIntoView({ behavior: "smooth" }); }
    if (b.dataset.spAct === "pause") { list[i] = Object.assign({}, p, { paused: !p.paused }); spSave(list, p.paused ? "Turned back on." : "Paused. It's off the website."); }
    if (b.dataset.spAct === "delete" && confirm(`Delete the special "${p.name}"?`)) { list.splice(i, 1); spSave(list, "Deleted."); }
  });

  /* Dealerware connection (Server tab): setup values to paste into Dealerware, and the shapes of
     messages received so far (no customer details are stored). */
  let dw = null, dwShow = false;
  const DW_STATES = { booked: "Booked", started: "Started", finished: "Finished", updated: "Updated", canceled: "Canceled" };
  function drawDealerware() {
    if (!dw) return;
    const base = location.origin + "/api/dealerware?state=";
    $("dw-state").textContent = dw.ready ? (dw.received ? `Last message ${ago(dw.lastAt)} ago` : "Ready, waiting for Dealerware") : "Not set up";
    $("dw-make-row").hidden = dw.ready; $("dw-setup").hidden = !dw.ready;
    $("dw-new").hidden = dw.fromEnv;
    $("dw-urls").innerHTML = Object.entries(DW_STATES).map(([k, l]) => `<div class="dw-url"><b>${l}:</b> <code>${R.esc(base + k)}</code> <button class="btn small" type="button" data-dw-copy="url" data-url="${R.esc(base + k)}">Copy</button></div>`).join("");
    $("dw-header").textContent = dw.header;
    $("dw-key").textContent = dwShow ? dw.key : "••••••••••••"; $("dw-show").textContent = dwShow ? "Hide" : "Show";
    const states = Object.entries(dw.byState || {}).map(([k, n]) => `${DW_STATES[k] || k} ${n}`).join(" · ");
    $("dw-count").textContent = (dw.received ? `${dw.received} message${dw.received === 1 ? "" : "s"}${states ? ` (${states})` : ""}.` : "None yet.")
      + (dw.rejected ? ` ${dw.rejected} turned away for a wrong or missing password, last ${ago(dw.lastRejectedAt)} ago.` : "");
    // Each webhook on its own line: working, wrong password, or never heard from.
    const ps = dw.perState || {};
    $("dw-states").innerHTML = `<table class="dw-st"><thead><tr><th>Webhook</th><th>Status</th><th>Messages</th><th>Turned away</th></tr></thead><tbody>${Object.entries(DW_STATES).map(([k, l]) => {
      const s = ps[k] || {}, badRecent = s.lastBad && (!s.lastOk || s.lastBad > s.lastOk);
      const st = badRecent ? `<span class="dw-bad">✕ ${R.esc(s.badWhy || "wrong password")}</span>` : s.ok ? `<span class="dw-ok">✓ working</span>` : s.tests ? `<span class="dw-ok">✓ test reached us</span>` : `<span class="muted">· never heard from</span>`;
      return `<tr><td><b>${l}</b></td><td>${st}</td><td>${s.ok || 0}${s.lastOk ? ` <span class="muted">(last ${R.esc(ago(s.lastOk))} ago)</span>` : ""}</td><td>${s.bad || 0}${s.lastBad ? ` <span class="muted">(last ${R.esc(ago(s.lastBad))} ago)</span>` : ""}</td></tr>`;
    }).join("")}</tbody></table>${ps.unknown ? `<p class="muted" style="font-size:12px">${ps.unknown.ok + ps.unknown.bad} message(s) came without a <code>?state=</code> in the address: check that each webhook's URL ends with its state.</p>` : ""}`;
    const nice = iso => iso ? R.niceDate(iso) : "?";
    const understood = u => !u ? "" : `<div class="dw-und">Understood as: ${[u.group ? `<b>${R.esc(u.group)}</b>` : `<span class="dw-bad">vehicle group not found</span>`,
      [u.year, u.make, u.model].filter(Boolean).length ? R.esc([u.year, u.make, u.model].filter(Boolean).join(" ")) : "",
      u.unit ? `unit ${R.esc(u.unit)}` : "", (u.start || u.end) ? `${R.esc(nice(u.start))} → ${R.esc(nice(u.end))}` : `<span class="dw-bad">dates not found</span>`,
      u.id ? `contract ${R.esc(u.id)}` : "", u.status ? `status "${R.esc(u.status)}"` : ""].filter(Boolean).join(" · ")} <span class="muted">(nothing changed on the calendar yet)</span></div>`;
    $("dw-samples").innerHTML = (dw.samples || []).slice(0, 10).map(s => `<details class="dw-sample"><summary>${R.esc(DW_STATES[s.state] || s.state)} · ${R.esc(when(s.at))}</summary>${understood(s.understood)}<pre>${R.esc(Object.entries(s.shape).map(([k, v]) => `${k}: ${v}`).join("\n"))}</pre></details>`).join("");
    $("dw-copylog").disabled = $("dw-clear").disabled = !(dw.samples || []).length;
  }
  async function loadDealerware() { try { dw = await api("/api/server/dealerware"); drawDealerware(); } catch { /* not an admin */ } }
  async function dwPost(path, msg) {
    try { dw = await api(path, { method: "POST", body: {} }); dwShow = false; drawDealerware(); if (msg) say($("dw-out"), msg, true); }
    catch (e) { say($("dw-out"), e.message, false); }
  }
  $("dw-make").addEventListener("click", () => dwPost("/api/server/dealerware/key", ""));
  $("dw-new").addEventListener("click", () => { if (confirm("Make a new password? Each webhook in Dealerware will need the new one, or its messages will be turned away.")) dwPost("/api/server/dealerware/key", "New password made. Paste it into each webhook in Dealerware."); });
  $("dw-clear").addEventListener("click", () => { if (confirm("Clear the list of messages received?")) dwPost("/api/server/dealerware/clear", "Cleared."); });
  $("dw-show").addEventListener("click", () => { dwShow = !dwShow; drawDealerware(); });
  $("dw-panel").addEventListener("click", async e => {
    const b = e.target.closest("[data-dw-copy]"); if (!b || !dw) return;
    const v = b.dataset.dwCopy === "url" ? b.dataset.url : b.dataset.dwCopy === "key" ? dw.key : dw.header;
    try { await navigator.clipboard.writeText(v); const t = b.textContent; b.textContent = "Copied"; setTimeout(() => { b.textContent = t; }, 1500); } catch { prompt("Copy this:", v); }
  });
  $("dw-copylog").addEventListener("click", async () => {
    const text = (dw.samples || []).map(s => `${s.state} · ${s.at}\n` + (s.understood ? `  [understood: ${JSON.stringify(s.understood)}]\n` : "") + Object.entries(s.shape).map(([k, v]) => `  ${k}: ${v}`).join("\n")).join("\n\n");
    try { await navigator.clipboard.writeText(text); say($("dw-out"), "Copied. Paste it to Claude (it holds no customer details).", true); } catch { prompt("Copy this:", text); }
  });

  /* Server tab: "At a glance" tiles and charts, and every other section folded to one line
     (open/closed is remembered on this device). */
  const GL_OPEN_KEY = "srvOpen";
  function setupServerFolds() {
    const panel = document.querySelector('[data-panel="server"]');
    if (panel.dataset.folds) return; panel.dataset.folds = "1";
    let open = []; try { open = JSON.parse(localStorage.getItem(GL_OPEN_KEY) || "[]"); } catch {}
    panel.querySelectorAll(":scope > .panel:not(.srv-glance)").forEach((p, i) => {
      const head = p.firstElementChild, h = p.querySelector("h2"); if (!head || !h) return;
      const key = (p.id || h.textContent.trim()).slice(0, 60);
      p.classList.add("srv-fold"); p.dataset.fold = key; head.classList.add("srv-fold-head");
      head.setAttribute("role", "button"); head.tabIndex = 0;
      if (open.includes(key)) p.classList.add("open");
      head.setAttribute("aria-expanded", p.classList.contains("open"));
      const toggle = e => {
        if (e && e.target.closest("button, a, input, select, label") && e.target !== head) return;
        p.classList.toggle("open"); head.setAttribute("aria-expanded", p.classList.contains("open"));
        const now = [...panel.querySelectorAll(".srv-fold.open")].map(x => x.dataset.fold);
        try { localStorage.setItem(GL_OPEN_KEY, JSON.stringify(now)); } catch {}
      };
      head.addEventListener("click", toggle);
      head.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
    });
  }
  function openFold(title) {
    const p = [...document.querySelectorAll(".srv-fold")].find(x => (x.querySelector("h2") || {}).textContent.trim().startsWith(title)); if (!p) return;
    if (!p.classList.contains("open")) p.firstElementChild.click();
    p.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function drawGlance() {
    const get = path => api(path).catch(() => null);
    const [s, al, bk, dwS, us] = await Promise.all([get("/api/server/status"), get("/api/server/alerts"), get("/api/server/backups"), get("/api/server/dealerware"), get("/api/server/usage?days=14")]);
    $("gl-when").textContent = `Updated ${new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
    const tile = (cls, label, value, note, open) => `<button type="button" class="gl-tile ${cls}" data-open="${R.esc(open)}"><span class="gl-dot"></span><span class="gl-label">${R.esc(label)}</span><b>${value}</b><small>${note}</small></button>`;
    const tiles = [];
    if (s) {
      const sw = s.switches, errs = s.logCounts.error;
      tiles.push(tile(sw.visitorSiteOn && sw.requestsOn ? "good" : "bad", "Website", sw.visitorSiteOn ? (sw.requestsOn ? "On" : "On, requests off") : "Off", `Shuttle ${sw.shuttleOn ? "on" : "off"}`, "Website switches"));
      tiles.push(tile("", "Version", R.esc(s.app ? "v" + s.app : "?"), s.updates.versionDate ? `Updated ${R.esc(ago(s.updates.versionDate))} ago` : (s.updates.enabled ? "Auto-updates on" : "Auto-updates off"), "Updates"));
      tiles.push(tile(s.supervised ? "good" : "warn", "Running", R.esc(ago(s.startedAt)), s.supervised ? "Restarts by itself" : "No auto-restart", "Server status"));
      tiles.push(tile(errs ? "bad" : "good", "Problems, last hour", `${errs} error${errs === 1 ? "" : "s"}`, `${s.logCounts.warn} warning${s.logCounts.warn === 1 ? "" : "s"}`, "Server log"));
      tiles.push(tile(s.newRequests ? "warn" : "good", "Open requests", String(s.newRequests), `${s.sessions} staff logged in`, "Server status"));
    }
    if (al) tiles.push(tile(al.configured ? (al.last && !al.last.ok ? "bad" : "good") : "bad", "Lead alerts", al.configured ? "On" : "Off",
      al.configured ? (al.last ? (al.last.ok ? `Last sent ${R.esc(ago(al.last.at))} ago` : "Last one failed") : "Nothing sent yet") : "Not set up", "Lead alerts"));
    if (bk) { const last = (bk.backups || [])[0]; const old = last && Date.now() - new Date(last.at) > 36 * 3600e3;
      tiles.push(tile(!last || old ? "bad" : bk.copy && bk.copy.on ? "good" : "warn", "Backups", last ? `${R.esc(ago(last.at))} ago` : "None yet", bk.copy && bk.copy.on ? "Copy off this PC: on" : "Only on this PC", "Backups")); }
    if (dwS) tiles.push(tile(dwS.ready ? (dwS.received ? "good" : "warn") : "", "Dealerware", dwS.ready ? (dwS.received ? `${dwS.received} message${dwS.received === 1 ? "" : "s"}` : "Waiting") : "Not set up", dwS.lastAt ? `Last ${R.esc(ago(dwS.lastAt))} ago` : "No messages yet", "Dealerware connection"));
    if (us) tiles.push(tile("", "Visitors, 14 days", String(us.views.total), `${us.requests.from.website} website requests`, "Website visitors"));
    $("gl-tiles").innerHTML = tiles.join("");
    // Daily chart: page views as bars, website requests as red dots on top.
    if (us && us.views.byDay.length) {
      const rows = us.views.byDay.slice(-14), max = Math.max(1, ...rows.map(r => r.views));
      $("gl-days").innerHTML = `<div class="gl-bars">${rows.map(r => { const d = R.parseDate(r.date);
        return `<div class="gl-col" title="${R.esc(d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }))}: ${r.views} views, ${r.requests} requests">
          <span class="gl-req">${r.requests ? r.requests : ""}</span><span class="gl-bar" style="height:${Math.max(3, Math.round(r.views / max * 100))}%"></span>
          <small>${d.getUTCDate()}</small></div>`; }).join("")}</div>
        <p class="gl-key"><span><i class="k-views"></i>Page views</span><span><i class="k-req"></i>Requests (number above the bar)</span></p>`;
    } else $("gl-days").innerHTML = `<p class="muted">No visits counted yet.</p>`;
    if (s && s.traffic.length) {
      const max = Math.max(1, ...s.traffic.map(t => t.n));
      $("gl-hour").innerHTML = `<div class="gl-bars gl-thin">${s.traffic.map(t => `<div class="gl-col" title="${new Date(t.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}: ${t.n} visits${t.errors ? `, ${t.errors} errors` : ""}"><span class="gl-bar ${t.errors ? "err" : ""}" style="height:${t.n ? Math.max(4, Math.round(t.n / max * 100)) : 0}%"></span></div>`).join("")}</div>
        <p class="gl-key"><span>${s.lastHour.requests} visits</span><span>Average answer ${s.lastHour.avgMs} ms</span>${s.lastHour.errors ? `<span class="k-bad">${s.lastHour.errors} errors</span>` : ""}</p>`;
    } else $("gl-hour").innerHTML = `<p class="muted">No traffic in the last hour.</p>`;
  }
  $("gl-tiles").addEventListener("click", e => { const t = e.target.closest("[data-open]"); if (t) openFold(t.dataset.open); });

  function openServerTab() {
    setupServerFolds(); drawGlance();
    loadDealerware();
    loadVisitors();
    loadAlerts();
    fillSwitches(); loadServer(); loadUpdates(); loadBackups(); loadLog(true);
    clearInterval(srvTimer);
    srvTimer = setInterval(() => {
      if ($("app-view").hidden || document.querySelector('[data-panel="server"]').hidden) { clearInterval(srvTimer); return; }
      loadServer(); loadLog(false);
      if (Date.now() - (window.__glAt || 0) > 30000) { window.__glAt = Date.now(); drawGlance(); }
    }, 5000);
  }

  /* Design editor: changes a copy of the site and shows it in a live preview frame. */
  let dSite = null, dSlug = "", dUploads = [], dTimer = null, dDirty = false;
  const dEdited = new Set(); // pages changed in the editor ("" = main page); only these are saved
  const clone = v => JSON.parse(JSON.stringify(v));
  function dTarget() {
    if (!dSlug) {
      dSite.settings.design = Object.assign({}, R.DEFAULT_DESIGN, dSite.settings.design || {});
      const st = dSite.settings;
      return { design: st.design, words: st.design, getPhoto: () => R.settingsOf(dSite).heroPhoto, setPhoto: v => { st.heroPhoto = v; } };
    }
    const cat = dSite.partners.find(c => c.slug === dSlug);
    cat.design = Object.assign({}, R.DEFAULT_DESIGN, cat.design || {});
    cat.content = R.categoryContent(cat);
    return { design: cat.design, words: cat.content, getPhoto: () => cat.content.photo, setPhoto: v => { cat.content.photo = v; } };
  }
  function pickHtml(selected, kind) {
    const items = [{ id: "", label: "None" }, ...R.PHOTO_LIBRARY, ...dUploads.map(f => ({ id: f, label: "Uploaded photo" }))];
    return items.map(p => `<button type="button" class="pick" data-${kind}="${R.esc(p.id)}" aria-pressed="${p.id === (selected || "")}" title="${R.esc(p.label)}">${p.id ? `<img src="${R.esc(R.photoUrl(p.id))}" alt="" loading="lazy">` : `<span>None</span>`}<span class="pick-label">${R.esc(p.label)}</span></button>`).join("");
  }
  function drawDesign() {
    const t = dTarget(), d = t.design;
    $("d-page-note").textContent = dSlug ? "Locations in this category use this design too." : "Your main visitor page.";
    $("d-badge").value = t.words.badge || ""; $("d-headline").value = t.words.headline || ""; $("d-sub").value = t.words.sub || "";
    $("d-badge").placeholder = dSlug ? "" : (R.settingsOf(dSite).tagline || "Car, SUV & truck rentals");
    $("d-headline").placeholder = dSlug ? "" : "Explore Colorado in a Toyota";
    $("d-sub").placeholder = dSlug ? "" : "Cars, SUVs, and trucks for your next adventure, business trip, or while your vehicle is in the shop.";
    $("d-photo").innerHTML = pickHtml(t.getPhoto(), "photo");
    $("d-bg").innerHTML = pickHtml(d.bg, "bg");
    $("d-side").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", b.dataset.side === d.photoSide));
    $("d-fade").value = d.bgFade; $("d-fade-val").textContent = d.bgFade + "%"; $("d-fade").disabled = !d.bg;
    $("d-accent").innerHTML = R.ACCENTS.map(a => `<button type="button" class="swatch" data-accent="${a.id}" aria-pressed="${(d.accent || "") === a.id}" title="${R.esc(a.label)}" style="--sw:${a.color}"><span></span>${R.esc(a.label)}</button>`).join("")
      + `<label class="swatch custom" title="Pick any color"><input type="color" id="d-accent-custom" value="${R.esc(d.accent || "#0e6b74")}"> Custom</label>`;
    $("d-rowphotos").checked = d.rowPhotos !== false;
    $("d-open").href = "/" + dSlug;
  }
  function pushPreview(reloadFrame) {
    try { localStorage.setItem("designDraft", JSON.stringify(dSite)); }
    catch { say($("d-msg"), "This browser blocked the preview. Save to see changes."); return; }
    $("d-msg").className = dDirty ? "note-err" : ""; $("d-msg").textContent = dDirty ? "Unsaved changes" : "";
    const frame = $("d-frame");
    if (reloadFrame || !frame.contentWindow || !String(frame.getAttribute("src") || "").includes("preview=1")) { frame.src = `/${dSlug}?preview=1`; return; }
    // Reload the preview where it was scrolled to.
    try { sessionStorage.setItem("previewScroll", String(frame.contentWindow.scrollY || 0)); frame.contentWindow.location.reload(); }
    catch { frame.src = `/${dSlug}?preview=1`; }
  }
  const edited = () => { dDirty = true; dEdited.add(dSlug); };
  const pushSoon = () => { clearTimeout(dTimer); dTimer = setTimeout(() => pushPreview(false), 300); };
  async function openDesign() {
    if (!dSite) {
      dSite = clone(site);
      // Bring back a design that wasn't saved (for example if the login ran out), if the site hasn't changed since.
      try {
        const saved = JSON.parse(localStorage.getItem("designDraft") || "null");
        if (saved && saved.version === site.version && JSON.stringify(saved.settings.design || null) + JSON.stringify((saved.partners || []).map(p => [p.design, p.content])) !== JSON.stringify(site.settings.design || null) + JSON.stringify((site.partners || []).map(p => [p.design, p.content]))) {
          dSite = saved; dDirty = true;
          // Work out which pages the brought-back design changed.
          const pageOf = (st, slug) => slug ? JSON.stringify((st.partners || []).filter(p => p.slug === slug).map(p => [p.design, p.content])) : JSON.stringify([st.settings.design || null, st.settings.heroPhoto || null]);
          ["", ...(site.partners || []).map(p => p.slug)].forEach(sl => { if (pageOf(saved, sl) !== pageOf(site, sl)) dEdited.add(sl); });
          setTimeout(() => say($("d-msg"), "Your unsaved design was brought back. Click Save design to keep it."), 50);
        }
      } catch {}
    }
    try { dUploads = (await api("/api/logos")).files || []; } catch { dUploads = []; }
    $("d-page").innerHTML = `<option value="">Main visitor page</option>` + (dSite.partners || []).map(c => `<option value="${R.esc(c.slug)}">${R.esc(c.label)} page</option>`).join("");
    $("d-page").value = dSlug;
    drawDesign(); pushPreview(true);
  }
  $("d-page").addEventListener("change", () => { dSlug = $("d-page").value; drawDesign(); pushPreview(true); });
  ["d-badge", "d-headline", "d-sub"].forEach(id => $(id).addEventListener("input", () => { dTarget().words[id.slice(2)] = $(id).value; edited(); pushSoon(); }));
  $("d-fade").addEventListener("input", () => { dTarget().design.bgFade = Number($("d-fade").value); $("d-fade-val").textContent = $("d-fade").value + "%"; edited(); pushSoon(); });
  $("d-rowphotos").addEventListener("change", () => { dTarget().design.rowPhotos = $("d-rowphotos").checked; edited(); pushPreview(false); });
  document.querySelector('[data-panel="design"]').addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const t = dTarget();
    if (b.dataset.photo !== undefined) { t.setPhoto(b.dataset.photo); edited(); drawDesign(); pushPreview(false); }
    else if (b.dataset.bg !== undefined) { t.design.bg = b.dataset.bg; edited(); drawDesign(); pushPreview(false); }
    else if (b.dataset.side) { t.design.photoSide = b.dataset.side; edited(); drawDesign(); pushPreview(false); }
    else if (b.dataset.accent !== undefined) { t.design.accent = b.dataset.accent; edited(); drawDesign(); pushPreview(false); }
    else if (b.dataset.size) {
      $("d-size").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
      $("d-frame-wrap").classList.toggle("phone", b.dataset.size === "phone");
    }
  });
  document.querySelector('[data-panel="design"]').addEventListener("input", e => {
    if (e.target.id === "d-accent-custom") { dTarget().design.accent = e.target.value; edited(); $("d-accent").querySelectorAll(".swatch[data-accent]").forEach(x => x.setAttribute("aria-pressed", "false")); pushSoon(); }
  });
  $("d-upload").addEventListener("change", async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const dataUrl = await imageData(f, "photo"); const { file } = await api("/api/logos", { method: "POST", body: { dataUrl } }); dUploads.unshift(file); drawDesign(); say($("d-msg"), "Photo uploaded. Pick it above.", true); }
    catch (err) { say($("d-msg"), err.message); }
    e.target.value = "";
  });
  $("d-undo").addEventListener("click", () => { dSite = clone(site); dDirty = false; dEdited.clear(); drawDesign(); pushPreview(false); });
  $("d-save").addEventListener("click", async () => {
    $("d-save").disabled = true; $("d-msg").className = ""; $("d-msg").textContent = "Saving…";
    try {
      // Save only the pages changed here, on top of the newest version of the site, so nothing
      // anyone else saved in the meantime (prices, other pages) is overwritten.
      const latest = await api("/api/site");
      const next = clone(latest);
      for (const sl of dEdited) {
        if (!sl) { next.settings.design = clone(dSite.settings.design); next.settings.heroPhoto = dSite.settings.heroPhoto; continue; }
        const from = (dSite.partners || []).find(p => p.slug === sl), to = (next.partners || []).find(p => p.slug === sl);
        if (from && to) { to.design = clone(from.design); to.content = clone(from.content); }
      }
      await saveSite(next);
      dSite = clone(site); dDirty = false; dEdited.clear(); drawDesign(); pushPreview(false);
      say($("d-msg"), "Saved. Visitors see the new design now.", true);
      renderPartners(); renderPriceEditor();
    } catch (err) { say($("d-msg"), err.message); }
    finally { $("d-save").disabled = false; }
  });


  /* Kiosk editor (Website → Kiosk): look, screens, timers and wording for every desk view.
     Unsaved changes go to the preview frame through this browser's storage. */
  let kDraft = null, kDirty = false, kWhere = "", kTimer = null;
  const K_SWITCHES = [
    ["showReason", "Ask “leisure or service rental?”", "Dealership kiosk only. Service asks for the advisor's name and uses Service prices."],
    ["showRide", "Ask how they're getting here", "Shuttle ride (we call to arrange it), own ride, or already here."],
    ["showMatch", "Ask about a lower price (price match)", "Lets them add the other company's total and a photo as proof."],
    ["showHelper", "Ask who is helping them", "For example the hotel front desk person. The name shows on the request and the report."],
    ["showEmail", "Ask for email (optional)", ""],
    ["showQuestion", "“Ask a question” button", "On the welcome screen."],
    ["showCall", "“Call us” button", "Uses the direct phone number from Business info."],
    ["showBrochure", "“Brochure on your phone” button", "Shows a QR code so guests can take this page's brochure with them."],
    ["showPerks", "Perks on the welcome screen", ""],
    ["perkMiles", "No mileage fee", "", "showPerks"],
    ["perkShuttle", "Free shuttle within the shuttle miles", "", "showPerks"],
    ["perkTaxes", "Prices include taxes and fees", "", "showPerks"],
  ];
  const K_ACCENTS = [{ id: "", label: "Same as page design", color: "conic-gradient(#c8102e 0 25%, #0e6b74 0 50%, #13294b 0 75%, #b5651d 0)" },
    ...R.ACCENTS.map(a => ({ ...a, id: a.id || a.color }))];
  const kDeskUrl = () => `/${kWhere ? kWhere + "/" : ""}desk`;
  const kRotating = k => Array.isArray(k.photos) && k.photos.length > 0;
  function kPhotoHtml(k) {
    const items = [{ id: "", label: "Page photo" }, ...R.PHOTO_LIBRARY, ...dUploads.map(f => ({ id: f, label: "Uploaded photo" }))];
    const rot = kRotating(k), order = id => k.photos.indexOf(id || "page") + 1;
    return items.map(p => `<button type="button" class="pick" data-kphoto="${R.esc(p.id)}" aria-pressed="${rot ? order(p.id) > 0 : p.id === (k.photo || "")}"${rot && order(p.id) ? ` data-order="${order(p.id)}"` : ""} title="${R.esc(p.label)}">${p.id ? `<img src="${R.esc(R.photoUrl(p.id))}" alt="" loading="lazy">` : `<span>Page photo</span>`}<span class="pick-label">${R.esc(p.label)}</span></button>`).join("");
  }
  function drawKiosk() {
    const k = kDraft;
    const press = (box, attr, val) => $(box).querySelectorAll(`[data-${attr}]`).forEach(b => b.setAttribute("aria-pressed", b.dataset[attr] === val));
    press("k-layout", "layout", k.layout); press("k-theme", "theme", k.theme); press("k-size", "size", k.size);
    $("k-photo").innerHTML = kPhotoHtml(k);
    $("k-rotate").checked = kRotating(k); $("k-rotate-secs-wrap").hidden = $("k-rotate-note").hidden = !kRotating(k);
    $("k-rotate-secs").value = String([5, 8, 12, 20].includes(k.rotateSecs) ? k.rotateSecs : 8);
    $("k-photo").classList.toggle("off", k.layout === "none");
    $("k-accent").innerHTML = K_ACCENTS.map(a => `<button type="button" class="swatch" data-kaccent="${a.id}" aria-pressed="${(k.accent || "") === a.id}" style="--sw:${a.color}"><span></span>${R.esc(a.label)}</button>`).join("")
      + `<label class="swatch custom" title="Pick any color"><input type="color" id="k-accent-custom" value="${R.esc(k.accent || "#c8102e")}"> Custom</label>`;
    const st = R.settingsOf(site);
    $("k-switches").innerHTML = K_SWITCHES.map(([key, label, sub, parent]) => {
      const note = key === "showMatch" && !st.priceMatchNote ? "Off on the kiosk until a price match note is set in Business info." : key === "showCall" && !(st.directPhone || st.phone) ? "Add a phone number in Business info to show it." : sub;
      return `<label class="k-switch ${parent ? "sub" : ""}" ${parent && !k[parent] ? "data-off" : ""}><input type="checkbox" data-kswitch="${key}" ${k[key] ? "checked" : ""} ${parent && !k[parent] ? "disabled" : ""}><span class="tog" aria-hidden="true"></span><span><b>${R.esc(label)}</b>${note ? `<small>${R.esc(note)}</small>` : ""}</span></label>`;
    }).join("");
    $("k-reset-done").value = String(k.resetDone); $("k-reset-idle").value = String(k.resetIdle);
    const cats = (site.partners || []).filter(c => (c.sections || []).some(x => (x.items || []).length));
    const auto = R.servicePageOf(Object.assign({}, site, { settings: Object.assign({}, site.settings, { kiosk: Object.assign({}, k, { servicePage: "" }) }) }));
    const autoCat = cats.find(c => c.slug === auto);
    $("k-service-page").innerHTML = `<option value="">Automatic${autoCat ? ` (${R.esc(autoCat.label)})` : " (none found)"}</option>` + cats.map(c => `<option value="${R.esc(c.slug)}">${R.esc(c.label)}</option>`).join("");
    $("k-service-page").value = cats.some(c => c.slug === k.servicePage) ? k.servicePage : "";
    $("k-service-note").textContent = "When someone taps \u201cService rental\u201d at your dealership kiosk, they see this page's prices.";
    drawKioskWords();
    $("k-open").href = kDeskUrl();
  }
  function drawKioskWords() {
    const g = R.DESK_GROUPS.find(x => x.id === $("k-group").value) || R.DESK_GROUPS[0];
    $("k-words").innerHTML = g.keys.map(key => {
      const en = R.DESK_WORDS.en[key], es = R.DESK_WORDS.es[key];
      return `<div class="k-word"><div class="k-word-head">${R.esc(en)}</div>
        <div class="k-word-in"><label><span>English</span><textarea rows="1" data-kword="en" data-key="${key}" maxlength="300" placeholder="${R.esc(en)}">${R.esc(kDraft.words.en[key] || "")}</textarea></label>
        <label><span>Español</span><textarea rows="1" data-kword="es" data-key="${key}" maxlength="300" placeholder="${R.esc(es)}">${R.esc(kDraft.words.es[key] || "")}</textarea></label></div></div>`;
    }).join("");
    $("k-words").querySelectorAll("textarea").forEach(fit);
  }
  const fit = el => { el.style.height = "auto"; el.style.height = el.scrollHeight + 2 + "px"; };
  function kPush(reload) {
    try { localStorage.setItem("kioskDraft", JSON.stringify(kDraft)); } catch { say($("k-msg"), "This browser blocked the preview. Save to see changes."); return; }
    $("k-msg").className = kDirty ? "note-err" : ""; $("k-msg").textContent = kDirty ? "Unsaved changes" : "";
    const f = $("k-frame"), want = kDeskUrl() + "?preview=1";
    if (reload || f.getAttribute("src") !== want) f.src = want;
  }
  const kEdited = soon => { kDirty = true; clearTimeout(kTimer); if (soon) kTimer = setTimeout(() => kPush(false), 250); else kPush(false); };
  function kGoScreen() {
    try {
      const w = $("k-frame").contentWindow; if (!w.deskPreview) return;
      w.deskPreview.lang($("k-lang").querySelector('[aria-pressed="true"]').dataset.plang);
      w.deskPreview.show($("k-screen").value);
    } catch {}
  }
  addEventListener("message", e => { if (e.origin === location.origin && e.data && e.data.deskReady) kGoScreen(); });
  /* Dealership kiosk passcode (kept on the server, never in the site data). */
  async function loadKioskPass() {
    if (!me.admin) return; // the passcode box is admin-only (hidden via data-admin)
    try {
      const r = await api("/api/kiosk/pass");
      $("k-pass-status").innerHTML = r.set
        ? `<b class="k-on">On</b> since ${R.esc(new Date(r.setAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }))}. Tablets that haven't entered it show a lock screen.`
        : `<b class="k-off">Off</b>. Anyone with the link can open your counter kiosk.`;
      $("k-pass-off").hidden = !r.set;
      $("k-pass-save").textContent = r.set ? "Change passcode" : "Set passcode";
    } catch (err) { $("k-pass-status").textContent = err.message; }
  }
  $("k-pass-save").addEventListener("click", async () => {
    const code = $("k-pass-code").value.trim();
    if (!/^[A-Za-z0-9]{4,12}$/.test(code)) return say($("k-pass-msg"), "Use 4 to 12 letters or numbers.");
    const changing = $("k-pass-save").textContent.startsWith("Change");
    if (changing && !confirm("Change the passcode? Every kiosk tablet will lock until someone enters the new one.")) return;
    try { await api("/api/kiosk/pass", { method: "POST", body: { code } }); $("k-pass-code").value = ""; say($("k-pass-msg"), "Passcode saved. Enter it once on each counter tablet.", true); loadKioskPass(); }
    catch (err) { say($("k-pass-msg"), err.message); }
  });
  $("k-pass-off").addEventListener("click", async () => {
    if (!confirm("Turn off the passcode? Anyone with the link could open the counter kiosk and see service prices.")) return;
    try { await api("/api/kiosk/pass", { method: "DELETE" }); say($("k-pass-msg"), "Passcode turned off.", true); loadKioskPass(); }
    catch (err) { say($("k-pass-msg"), err.message); }
  });
  async function openKiosk() {
    loadKioskPass();
    if (!kDraft || !kDirty) { kDraft = R.kioskOf(site); kDirty = false; }
    if (!dUploads.length) { try { dUploads = (await api("/api/logos")).files || []; } catch {} }
    $("k-group").innerHTML = R.DESK_GROUPS.map(g => `<option value="${g.id}">${R.esc(g.label)}</option>`).join("");
    const opts = [`<option value="">Dealership counter</option>`];
    for (const c of site.partners || []) {
      opts.push(`<option value="${R.esc(c.slug)}">${R.esc(c.label)}</option>`);
      for (const l of c.locations || []) opts.push(`<option value="${R.esc(l.slug)}">   ${R.esc(l.name)}</option>`);
    }
    $("k-where").innerHTML = opts.join(""); $("k-where").value = kWhere;
    drawKiosk(); kPush(true);
  }
  const kp = document.querySelector('[data-panel="kiosk"]');
  $("k-rotate").addEventListener("change", () => { const k = kDraft; k.photos = $("k-rotate").checked ? [k.photo || "page"] : []; kEdited(); drawKiosk(); });
  $("k-rotate-secs").addEventListener("change", () => { kDraft.rotateSecs = Number($("k-rotate-secs").value) || 8; kEdited(); });
  kp.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    const k = kDraft;
    if (b.dataset.layout) { k.layout = b.dataset.layout; kEdited(); drawKiosk(); }
    else if (b.dataset.theme) { k.theme = b.dataset.theme; kEdited(); drawKiosk(); }
    else if (b.dataset.size) { k.size = b.dataset.size; kEdited(); drawKiosk(); }
    else if (b.dataset.kphoto !== undefined) {
      if (kRotating(k)) { const id = b.dataset.kphoto || "page", i = k.photos.indexOf(id); if (i >= 0) { if (k.photos.length > 1) k.photos.splice(i, 1); } else if (k.photos.length < 12) k.photos.push(id); }
      else k.photo = b.dataset.kphoto;
      kEdited(); drawKiosk();
    }
    else if (b.dataset.kaccent !== undefined) { k.accent = b.dataset.kaccent; kEdited(); drawKiosk(); }
    else if (b.dataset.plang) { $("k-lang").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b)); kGoScreen(); }
    else if (b.dataset.psize) {
      $("k-psize").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
      const w = $("k-frame-wrap"); w.classList.remove("tablet", "phone"); if (b.dataset.psize !== "desktop") w.classList.add(b.dataset.psize);
    }
  });
  kp.addEventListener("change", e => {
    const el = e.target;
    if (el.dataset.kswitch) { kDraft[el.dataset.kswitch] = el.checked; kEdited(); drawKiosk(); }
    else if (el.id === "k-service-page") { kDraft.servicePage = el.value; kEdited(); }
    else if (el.id === "k-reset-done" || el.id === "k-reset-idle") { kDraft[el.id === "k-reset-done" ? "resetDone" : "resetIdle"] = Number(el.value); kEdited(); }
    else if (el.id === "k-group") drawKioskWords();
    else if (el.id === "k-where") { kWhere = el.value; $("k-open").href = kDeskUrl(); kPush(true); }
    else if (el.id === "k-screen") kGoScreen();
  });
  kp.addEventListener("input", e => {
    const el = e.target;
    if (el.dataset.kword) { const v = el.value.trim(); if (v) kDraft.words[el.dataset.kword][el.dataset.key] = el.value; else delete kDraft.words[el.dataset.kword][el.dataset.key]; fit(el); kEdited(true); }
    else if (el.id === "k-accent-custom") { kDraft.accent = el.value; $("k-accent").querySelectorAll("[data-kaccent]").forEach(x => x.setAttribute("aria-pressed", "false")); kEdited(true); }
  });
  $("k-words-reset").addEventListener("click", () => {
    const g = R.DESK_GROUPS.find(x => x.id === $("k-group").value) || R.DESK_GROUPS[0];
    g.keys.forEach(key => { delete kDraft.words.en[key]; delete kDraft.words.es[key]; });
    kEdited(); drawKioskWords();
  });
  $("k-undo").addEventListener("click", () => { kDraft = R.kioskOf(site); kDirty = false; drawKiosk(); kPush(false); });
  $("k-save").addEventListener("click", async () => {
    $("k-save").disabled = true; $("k-msg").className = ""; $("k-msg").textContent = "Saving…";
    try {
      // Save on top of the newest version of the site so nothing else is overwritten.
      const next = clone(await api("/api/site"));
      next.settings.kiosk = clone(kDraft);
      await saveSite(next);
      kDraft = R.kioskOf(site); kDirty = false; drawKiosk(); kPush(false);
      say($("k-msg"), "Saved. Kiosks show the changes the next time they load.", true);
    } catch (err) { say($("k-msg"), err.message); }
    finally { $("k-save").disabled = false; }
  });

  /* Weekly credit: Dealerware bills every day at the daily rate, so staff enter a credit that brings
     the rental down to the price the website quotes (same rules: weekly rate per full week, extra
     days capped at the weekly rate, special weekly prices, daily-only specials). */
  let crList = [];
  function openCredit() {
    const st = R.settingsOf(site);
    const keep = $("cr-item").value;
    crList = R.allSections(site).filter(sec => (sec.items || []).length).map(sec => ({ title: sec.title, items: sec.items }));
    $("cr-item").innerHTML = crList.map((g, gi) => `<optgroup label="${R.esc(g.title)}">${g.items.map((it, ii) => {
      const r = R.rates(it, st);
      return `<option value="${gi}:${ii}">${R.esc(it.name)} – ${R.fmt(r.daily)}/day${r.week === null ? " (no weekly rate)" : ` · ${R.fmt(r.week)}/week`}</option>`;
    }).join("")}</optgroup>`).join("") + `<option value="custom">Another daily rate…</option>`;
    if (keep && [...$("cr-item").options].some(o => o.value === keep)) $("cr-item").value = keep;
    if (!$("cr-disc").value) $("cr-disc").value = String(Number(st.weeklyDiscount) || 0);
    crPick();
  }
  function crItem() {
    const v = $("cr-item").value;
    if (v === "custom" || !v) return { daily: Number($("cr-rate").value) || 0, weekly: "", noWeekly: false, name: "Another daily rate" };
    const [g, i] = v.split(":").map(Number);
    return crList[g] && crList[g].items[i];
  }
  function crPick() {
    const custom = $("cr-item").value === "custom", it = crItem();
    $("cr-rate").readOnly = !custom; $("cr-disc-wrap").hidden = !custom;
    $("cr-rate-hint").textContent = custom ? "Type the rate on the contract" : "From the price list";
    if (!custom && it) $("cr-rate").value = String(it.daily);
    crCalc();
  }
  let crCopy = null;
  function crFees() {
    const s = R.settingsOf(site), parts = [];
    parts.push(`Weekly discount ${Number(s.weeklyDiscount) || 0}%`);
    parts.push(`Colorado daily fee ${R.fmt(Number(s.dailyRentalFee) || 0)}/day`);
    parts.push(`Dealerware fee ${Number(s.dealerFeeRate) || 0}%`);
    parts.push(`Tax ${Number(s.taxRate) || 0}%`);
    if (Number(s.servicesFeeRate)) parts.push(`Connected services ${Number(s.servicesFeeRate)}%`);
    $("cr-fees").innerHTML = `Using: ${parts.map(R.esc).join(" · ")}. <a href="#" id="cr-edit-fees">Change in Business info</a>`;
  }
  $("cr-fees").addEventListener("click", e => { if (e.target.id !== "cr-edit-fees") return; e.preventDefault(); document.querySelector('.sb-nav [data-tab="business"]').click(); setTimeout(() => { const f = $("b-dailyRentalFee"); if (f) { f.scrollIntoView({ block: "center" }); f.focus(); } }, 300); });
  function crCalc() {
    crFees();
    const it = crItem(), days = Math.round(Number($("cr-days").value)), applied = Math.max(0, Number($("cr-applied").value) || 0);
    const custom = $("cr-item").value === "custom";
    const st = Object.assign({}, R.settingsOf(site), custom ? { weeklyDiscount: Math.min(100, Math.max(0, Number($("cr-disc").value) || 0)) } : {});
    crCopy = null; $("cr-copy").disabled = true; $("cr-warn").textContent = ""; $("cr-msg").textContent = "";
    if (!it || !(Number(it.daily) > 0) || !(days >= 1)) { $("cr-lines").innerHTML = `<p class="muted">Pick the vehicle and type the billed days.</p>`; $("cr-credit").textContent = "–"; return; }
    const daily = Number(it.daily), charged = R.round2(days * daily);
    const ours = R.priceFor(it, days, st);
    const credit = R.round2(charged - ours.rental), extra = R.round2(credit - applied);
    const row = (l, a, cls) => `<div class="cr-line ${cls || ""}"><span>${R.esc(l)}</span><b>${a}</b></div>`;
    // The whole contract both ways: the state fee per day doesn't change; percentages follow the rental.
    const before = R.feesFor(charged, days, st), after = ours;
    $("cr-lines").innerHTML = `<div class="cr-sub">Before the credit (Dealerware)</div>`
      + row(`${R.plural(days, "day")} × ${R.fmt(daily)}`, R.fmt(charged), "in")
      + before.lines.map(([l, a]) => row(l, R.fmt(a), "in")).join("")
      + row("Contract total", R.fmt(R.round2(charged + before.total)), "tot")
      + `<div class="cr-sub">After the credit (our quoted price)</div>`
      + ours.lines.map(([l, a]) => row(l, R.fmt(a), "in")).join("")
      + after.feeLines.map(([l, a]) => row(l, R.fmt(a), "in")).join("")
      + row("Contract total", R.fmt(after.total), "tot")
      + row("Weekly credit on the rental rate", R.fmt(credit))
      + (applied ? row("Already applied", "−" + R.fmt(applied)) : "")
      + row("Customer saves in all", R.fmt(R.round2(charged + before.total - after.total)), "save");
    $("cr-credit").textContent = R.fmt(Math.max(0, extra));
    if (R.rates(it, st).week === null) { $("cr-warn").textContent = "This price has no weekly rate, so no credit is due."; return; }
    if (extra < -0.005) { $("cr-warn").textContent = `Credits already on the contract are ${R.fmt(-extra)} more than due. Check the invoice before adding anything.`; return; }
    if (extra < 0.005) { $("cr-warn").textContent = credit < 0.005 ? "Under a week and cheaper than the weekly rate, so no credit is due." : "The full weekly credit is already applied."; return; }
    crCopy = extra.toFixed(2); $("cr-copy").disabled = false;
  }
  $("cr-item").addEventListener("change", crPick);
  ["cr-rate", "cr-days", "cr-applied", "cr-disc"].forEach(id => $(id).addEventListener("input", crCalc));
  $("cr-copy").addEventListener("click", async () => {
    if (crCopy === null) return;
    try { await navigator.clipboard.writeText(crCopy); say($("cr-msg"), "Copied " + crCopy, true); }
    catch { say($("cr-msg"), "Copy it by hand: " + crCopy); }
  });
  $("cr-reset").addEventListener("click", () => { $("cr-days").value = ""; $("cr-applied").value = "0"; crCalc(); $("cr-days").focus(); });

  /* Price check: competitor quotes vs. our total for the same vehicle and days */
  let pc = { competitors: [], checks: [] };
  const today = () => { const t = new Date(); return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())).toISOString().slice(0, 10); };
  const addDays = (iso, n) => R.isoDate(new Date(R.parseDate(iso).getTime() + n * 86400000));
  const diffHtml = (ours, theirs) => {
    const d = R.round2(theirs - ours);
    if (Math.abs(d) < 0.01) return `<span class="pc-same">Same</span>`;
    return d > 0 ? `<span class="pc-good">We're ${R.fmt(d)} less</span>` : `<span class="pc-bad">We're ${R.fmt(-d)} more</span>`;
  };
  async function openPriceCheck() {
    try { pc = await api("/api/pricechecks"); } catch { return; }
    const view = R.staffView(site);
    const keepItem = $("pc-item").value;
    $("pc-item").innerHTML = (view.sections || []).filter(s => (s.items || []).length).map(sec =>
      `<optgroup label="${R.esc(sec.title)}">${sec.items.map(it => `<option value="${R.esc(it.id)}">${R.esc(it.name)} – ${R.fmt(R.rates(it, R.settingsOf(site)).daily)}/day</option>`).join("")}</optgroup>`).join("");
    if (keepItem) $("pc-item").value = keepItem;
    const keepCo = $("pc-company").value;
    $("pc-company").innerHTML = pc.competitors.map(c => `<option>${R.esc(c)}</option>`).join("") + `<option value="__other">Other company…</option>`;
    if (keepCo && keepCo !== "__other") $("pc-company").value = keepCo;
    if (!$("pc-start").value) { $("pc-start").value = addDays(today(), 7); $("pc-end").value = addDays(today(), 10); }
    if (!$("pc-checked").value) $("pc-checked").value = today();
    const keepF = $("pc-filter").value;
    $("pc-filter").innerHTML = `<option value="">All companies</option>` + pc.competitors.map(c => `<option>${R.esc(c)}</option>`).join("");
    $("pc-filter").value = keepF;
    showOurs(); drawPcSummary(); drawPcTable();
  }
  function showOurs() {
    const f = R.findItem(R.staffView(site), $("pc-item").value);
    if (!f || !$("pc-start").value || !$("pc-end").value) { $("pc-ours").textContent = ""; return; }
    const days = R.daysBetween($("pc-start").value, $("pc-end").value);
    const ours = R.priceFor(f.item, days, R.settingsOf(site)).total;
    const theirs = Number($("pc-total").value);
    $("pc-ours").innerHTML = `Our total for <b>${R.esc(f.item.name)}</b>, ${R.esc(R.lenName(days))}: <b class="money">${R.fmt(ours)}</b> with taxes and fees${theirs > 0 ? ` · ${diffHtml(ours, theirs)}` : ""}`;
  }
  ["pc-item", "pc-start", "pc-end", "pc-total"].forEach(id => $(id).addEventListener("input", showOurs));
  $("pc-company").addEventListener("change", () => {
    if ($("pc-company").value !== "__other") return;
    const name = (window.prompt ? window.prompt("Company name") : "") || "";
    if (name.trim()) { pc.competitors.push(name.trim()); const o = new Option(name.trim(), name.trim()); $("pc-company").add(o, $("pc-company").options.length - 1); $("pc-company").value = name.trim(); }
    else $("pc-company").selectedIndex = 0;
  });
  $("pc-form").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      await api("/api/pricechecks", { method: "POST", body: {
        company: $("pc-company").value, itemId: $("pc-item").value, theirVehicle: $("pc-vehicle").value.trim(),
        start: $("pc-start").value, end: $("pc-end").value, theirTotal: Number($("pc-total").value),
        checkedOn: $("pc-checked").value, extras: $("pc-extras").value.trim(), link: $("pc-link").value.trim() } });
      say($("pc-out"), "Saved.", true);
      ["pc-vehicle", "pc-total", "pc-extras", "pc-link"].forEach(id => $(id).value = "");
      openPriceCheck();
    } catch (err) { say($("pc-out"), err.message); }
  });
  function drawPcSummary() {
    const checks = pc.checks;
    if (!checks.length) { $("pc-summary").innerHTML = `<div class="empty">No price checks yet. Add one below. Checking each company once a week for the same dates works well.</div>`; return; }
    const cutoff = addDays(today(), -30);
    $("pc-summary").innerHTML = pc.competitors.map(co => {
      const all = checks.filter(c => c.company === co);
      const recent = all.filter(c => c.checkedOn >= cutoff);
      const last = all[0];
      if (!all.length) return `<div class="pc-card"><b>${R.esc(co)}</b><span class="muted">Not checked yet</span></div>`;
      const use = recent.length ? recent : all;
      const avg = R.round2(use.reduce((s, c) => s + (c.theirTotal - c.ourTotal), 0) / use.length);
      const cheaper = use.filter(c => c.theirTotal > c.ourTotal).length;
      const age = Math.round((R.parseDate(today()) - R.parseDate(last.checkedOn)) / 86400000);
      return `<div class="pc-card">
        <b>${R.esc(co)}</b>
        <span class="pc-avg ${avg >= 0 ? "pc-good" : "pc-bad"}">${avg >= 0 ? `We average ${R.fmt(avg)} less` : `We average ${R.fmt(-avg)} more`}</span>
        <span class="muted">${recent.length ? "Last 30 days" : "All checks"}: we're cheaper in ${cheaper} of ${use.length}</span>
        <span class="muted ${age > 7 ? "pc-stale" : ""}">Last checked ${age === 0 ? "today" : age === 1 ? "yesterday" : age + " days ago"}${age > 7 ? " · time for a new check" : ""}</span>
      </div>`;
    }).join("");
  }
  function drawPcTable() {
    const f = $("pc-filter").value;
    const rows = pc.checks.filter(c => !f || c.company === f);
    $("pc-table").innerHTML = `<thead><tr><th>Checked</th><th>Company</th><th>Vehicle</th><th>Dates</th><th>Theirs</th><th>Ours</th><th>Difference</th><th></th></tr></thead><tbody>${rows.length ? rows.map(c => `<tr>
      <td>${R.esc(R.niceDate(c.checkedOn).replace(/^\w+, /, ""))}<br><span class="muted">${R.esc(c.by)}</span></td>
      <td>${R.esc(c.company)}${c.link ? `<br><a href="${R.esc(c.link)}" target="_blank" rel="noopener">their quote</a>` : ""}</td>
      <td>${R.esc(c.theirVehicle || "—")}<br><span class="muted">vs our ${R.esc(c.itemName)}</span>${c.extras ? `<br><span class="muted">${R.esc(c.extras)}</span>` : ""}</td>
      <td>${R.esc(R.niceDate(c.start).replace(/^\w+, /, "").replace(/, \d{4}$/, ""))} – ${R.esc(R.niceDate(c.end).replace(/^\w+, /, "").replace(/, \d{4}$/, ""))}<br><span class="muted">${R.esc(R.plural(c.days, "day"))}</span></td>
      <td class="money">${R.fmt(c.theirTotal)}</td>
      <td class="money">${R.fmt(c.ourTotal)}</td>
      <td>${diffHtml(c.ourTotal, c.theirTotal)}</td>
      <td><button class="btn small danger" type="button" data-pc-del="${R.esc(c.id)}">Delete</button></td>
    </tr>`).join("") : `<tr><td colspan="8" class="muted">Nothing yet.</td></tr>`}</tbody>`;
  }
  $("pc-filter").addEventListener("change", drawPcTable);
  $("pc-table").addEventListener("click", async e => {
    const b = e.target.closest("[data-pc-del]"); if (!b) return;
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Click again"; return; }
    try { await api(`/api/pricechecks/${b.dataset.pcDel}`, { method: "DELETE" }); openPriceCheck(); } catch (err) { alertInline(err.message); }
  });

  /* Boot */
  api("/api/me").then(u => { me = u; start(); }).catch(() => showLogin());
})();
