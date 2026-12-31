/* Step-by-step rental request pop-up: Ready? → Vehicle → When → Deals → Good to know → Your details.
   It drives the page's own estimate (visitor.js) and moves the page's real deals list and request form
   into the pop-up while it's open, so prices, discounts and sending work exactly as on the page. */
(function () {
  "use strict";
  const R = window.Rates, $ = id => document.getElementById(id);
  const F = () => window.RentFlow;
  const es = () => window.SiteLang === "es";
  const t = (en, sp) => es() ? sp : en;
  const STEPS = ["start", "vehicle", "when", "model", "deals", "good", "details"];
  const NAMES = { start: ["Start", "Inicio"], vehicle: ["Vehicle", "Vehículo"], when: ["When", "Cuándo"], model: ["Model", "Modelo"], deals: ["Deals", "Ofertas"], good: ["Good to know", "Bueno saber"], details: ["Your details", "Sus datos"] };
  let dlg, cur = "start", ready = false, borrowed = [];

  function build() {
    dlg = document.createElement("dialog");
    dlg.id = "flow"; dlg.className = "flow"; dlg.setAttribute("aria-labelledby", "flow-h");
    dlg.innerHTML = `<div class="flow-top"><ol class="flow-steps" id="flow-steps"></ol><button type="button" class="flow-x" id="flow-x" aria-label="${t("Close", "Cerrar")}">✕</button></div>
      <div class="flow-body"><h2 id="flow-h"></h2><p class="flow-p" id="flow-p"></p><div id="flow-main"></div></div>
      <div class="flow-foot"><button type="button" class="btn ghost" id="flow-back">← ${t("Back", "Atrás")}</button><span class="flow-total money" id="flow-total" data-no-tr></span><button type="button" class="btn primary" id="flow-next">${t("Next", "Siguiente")} →</button></div>`;
    document.body.appendChild(dlg);
    $("flow-x").addEventListener("click", close);
    dlg.addEventListener("cancel", e => { e.preventDefault(); close(); });
    dlg.addEventListener("click", e => { if (e.target === dlg) close(); });
    $("flow-back").addEventListener("click", () => go(prev(cur)));
    $("flow-next").addEventListener("click", () => go(next(cur)));
    $("flow-main").addEventListener("click", onClick);
    $("flow-main").addEventListener("change", onChange);
  }
  const RO = () => !!F().reserveOnly; // reservation-only page: no prices, no discounts
  const CONFIRM = () => t("This is a reservation request. It isn't confirmed until we reach out to you by phone, text or email.", "Esta es una solicitud de reservación. No está confirmada hasta que le contactemos por teléfono, mensaje de texto o correo.");
  const skip = s => (s === "vehicle" && vehList().length === 1) || (s === "deals" && (RO() || !hasDeals())) || (s === "model" && !models().length);
  // Vehicles to pick from: the regular ones, or (a body shop or repair shop page, whose price is one
  // "any vehicle" rate) whatever that page lists.
  function vehList() { const E = F().est, all = R.allItems(E.view || {}), reg = all.filter(x => x.section.kind !== "special"); return reg.length ? reg : all; }
  function models() { const it = item(); return it ? R.modelsOf(R.settingsOf(F().est.view), it.name, it.detail || "") : []; }
  const next = s => { let i = STEPS.indexOf(s) + 1; while (i < STEPS.length - 1 && skip(STEPS[i])) i++; return STEPS[Math.min(i, STEPS.length - 1)]; };
  const prev = s => { let i = STEPS.indexOf(s) - 1; while (i > 0 && skip(STEPS[i])) i--; return STEPS[Math.max(i, 0)]; };
  function hasDeals() { F().render(); return !$("est-deals").hidden && !!$("est-deals").textContent.trim(); }

  // Page parts the pop-up borrows go back where they came from when it closes.
  function borrow(id) {
    const el = $(id); if (!el || el.closest("#flow")) return el;
    const mark = document.createComment("flow:" + id); el.parentNode.insertBefore(mark, el);
    borrowed.push([el, mark, el.hidden]); return el;
  }
  function giveBack() {
    for (const [el, mark, wasHidden] of borrowed) { mark.parentNode.insertBefore(el, mark); mark.remove(); el.hidden = wasHidden; }
    borrowed = [];
  }

  function open(opt = {}) {
    if (!F() || !F().site) return;
    if (!dlg) build();
    ready = !!opt.ready;
    cur = opt.at && STEPS.includes(opt.at) ? opt.at : "start";
    if (!dlg.open) { dlg.showModal(); document.documentElement.classList.add("flow-on"); }
    F().step("form"); // started a request (counted once per visit, as the form used to be)
    draw();
  }
  function close() {
    giveBack();
    if (dlg && dlg.open) dlg.close();
    document.documentElement.classList.remove("flow-on");
    F().render();
  }
  function go(s) { if (s === cur && s !== "details") return; giveBack(); cur = s; draw(); dlg.querySelector(".flow-body").scrollTop = 0; }

  const fmt = n => R.fmt(n);
  function item() { const f = R.findItem(F().est.view, F().est.itemId); return f && f.item; }
  function totalLine() {
    const it = item(); if (!it) return "";
    const d = F().days(), p = F().priceOf(it, d);
    if (RO()) { const E2 = F().est; return `${R.esc(E2.model ? `${E2.model} (${it.name})` : it.name)}${E2.mode === "dates" && E2.start ? ` · ${R.esc(R.whenOf(E2.start, E2.startTime))} → ${R.esc(R.whenOf(E2.end, E2.endTime))}` : ` · ${R.esc(R.lenName(d))}`}`; }
    const E = F().est, when = E.mode === "dates" && E.start ? ` · ${R.esc(R.whenOf(E.start, E.startTime))} → ${R.esc(R.whenOf(E.end, E.endTime))}` : "";
    return `${R.esc(E.model ? `${E.model} (${it.name})` : it.name)} · ${R.esc(R.lenName(d))}${when} · <b>${fmt(p.total)}</b>`;
  }

  function draw() {
    const main = $("flow-main"), E = F().est;
    const idx = STEPS.indexOf(cur), shown = STEPS.filter(s => !skip(s));
    $("flow-steps").innerHTML = shown.map(s => `<li class="${s === cur ? "on" : STEPS.indexOf(s) < idx ? "done" : ""}"><span>${t(...NAMES[s])}</span></li>`).join("");
    $("flow-back").hidden = cur === "start";
    $("flow-next").hidden = cur === "start" || cur === "details" || cur === "vehicle";
    $("flow-next").innerHTML = cur === "good" ? `${t("Looks good, continue", "Se ve bien, continuar")} →` : `${t("Next", "Siguiente")} →`;
    dlg.querySelector(".flow-foot").hidden = cur === "start";
    $("flow-total").innerHTML = cur === "start" ? "" : totalLine();
    const H = (h, p) => { $("flow-h").textContent = h; $("flow-p").textContent = p || ""; $("flow-p").hidden = !p; };

    if (cur === "start" && RO()) {
      H(t("Request a reservation", "Pida una reservación"), CONFIRM());
      main.innerHTML = `<div class="flow-boxes">
        ${bigBox("ready", "📋", t("Request a reservation", "Pedir una reservación"), t("Pick a vehicle and dates; we'll reach out to confirm", "Elija vehículo y fechas; le contactamos para confirmar"))}
        ${bigBox("look", "👀", t("Let me look around first", "Primero quiero ver"), t("See our vehicles and models", "Vea nuestros vehículos y modelos"))}
      </div>`;
    } else if (cur === "start") {
      H(t("Are you ready to rent?", "¿Listo para rentar?"), t("Pick what fits. You can change your mind at any step.", "Elija lo que le quede. Puede cambiar en cualquier paso."));
      main.innerHTML = `<div class="flow-boxes">
        ${bigBox("ready", "✅", t("Yes, I'm ready to rent", "Sí, estoy listo para rentar"), t("Pick a vehicle and dates, and we'll call to confirm", "Elija vehículo y fechas, y le llamamos para confirmar"))}
        ${bigBox("quote", "💬", t("Just get me a price", "Solo quiero un precio"), t("We'll send you a quote, no commitment", "Le enviamos una cotización, sin compromiso"))}
        ${bigBox("look", "👀", t("Let me look around first", "Primero quiero ver"), t("Browse our vehicles and prices", "Vea nuestros vehículos y precios"))}
        ${bigBox("compare", "⚖️", t("Compare prices", "Comparar precios"), t("See every vehicle side by side, and how we compare", "Vea todos los vehículos lado a lado"))}
      </div>`;
    } else if (cur === "vehicle") {
      H(t("Which vehicle?", "¿Qué vehículo?"), RO() ? "" : t(`Prices for ${R.lenName(F().days())}, taxes and fees included. You can change the length next.`, `Precios por ${F().days()} días, con impuestos y cargos. Puede cambiar los días en el siguiente paso.`));
      const st = R.settingsOf(E.view), from = F().start();
      main.innerHTML = `<div class="flow-veh">${vehList().map(({ item: it }) => {
        const full = R.isBookedUp(st, it, from), d = F().days(), p = F().priceOf(it, d), photo = F().photo(it);
        return `<button type="button" class="fveh${it.id === E.itemId ? " on" : ""}" data-veh="${R.esc(it.id)}"${full ? " disabled" : ""}>
          ${photo ? `<img src="${R.esc(photo)}" alt="" loading="lazy">` : `<span class="fveh-ph" aria-hidden="true">🚙</span>`}
          <b>${R.esc(it.name)}</b>${it.detail ? `<small>${R.esc(it.detail)}</small>` : ""}
          <span class="fveh-p money" data-no-tr>${full ? t("Booked up", "Agotado") : RO() ? "" : `${fmt(R.round2(p.total / d))}${t("/day", "/día")}`}</span></button>`;
      }).join("")}</div>`;
    } else if (cur === "when") {
      H(t("When do you need it?", "¿Cuándo lo necesita?"), t("Not sure yet? That's fine: pick about how long, and we'll sort out the dates when we call.", "¿No está seguro? Está bien: elija cuántos días y vemos las fechas cuando le llamemos."));
      const byDates = E.mode === "dates";
      main.innerHTML = `<div class="flow-boxes two">
          ${bigBox("dates", "📅", t("I know my dates", "Sé mis fechas"), "", byDates)}
          ${bigBox("days", "🤷", t("Not sure yet", "Aún no sé"), t("Just pick about how many days", "Solo elija cuántos días"), !byDates)}
        </div>
        ${byDates ? `<div class="two flow-dates"><div class="field"><label for="f-start">${t("Pick-up", "Recoger")}</label><input type="date" id="f-start" min="${F().todayIso()}" value="${R.esc(E.start)}"></div>
          <div class="field"><label for="f-end">${t("Return", "Devolver")}</label><input type="date" id="f-end" min="${R.esc(E.start)}" value="${R.esc(E.end)}"></div>
          <div class="field"><label for="f-stime">${t("Pick-up time", "Hora de recoger")}</label><select id="f-stime"></select></div>
          <div class="field"><label for="f-etime">${t("Return time", "Hora de devolver")}</label><select id="f-etime"></select></div></div>
          <p class="note-err" id="f-closed" role="status" hidden></p>`
        : `<div class="flow-len">${[[1, t("1 day", "1 día")], [3, t("3 days", "3 días")], [5, t("5 days", "5 días")], [7, t("1 week", "1 semana")], [14, t("2 weeks", "2 semanas")], [28, t("4 weeks", "4 semanas")]].map(([n, l]) => `<button type="button" class="flow-chip${R.cleanDays(E.days) === n ? " on" : ""}" data-len="${n}">${l}</button>`).join("")}</div>`}`;
      if (byDates) { F().fillTimes($("f-stime"), E.start, "startTime"); F().fillTimes($("f-etime"), E.end, "endTime"); }
      closedNote();
    } else if (cur === "model") {
      const it = item(), st = R.settingsOf(E.view), show = st.autoFull !== false, d = F().days(), from = F().start();
      H(t("Which model would you like?", "¿Qué modelo prefiere?"), `${it.name} · ` + (E.mode === "dates" ? t("availability for your dates.", "disponibilidad para sus fechas.") : t(`availability for ${R.lenName(d)} from ${R.niceDate(from)}.`, `disponibilidad por ${d} días desde ${R.niceDate(from)}.`)));
      main.innerHTML = `<div class="flow-boxes">${models().map(m => {
        const left = show ? R.modelFree(st, it.name, m.name, from, d) : null, none = left !== null && left <= 0;
        return `<button type="button" class="fbox fmodel${E.model === m.name ? " on" : ""}" data-model="${R.esc(m.name)}" data-no-tr><span class="fbox-ico" aria-hidden="true">🚙</span><span class="fbox-txt"><b>${R.esc(m.name)}</b><small>${R.esc(F().specLine(m))}${m.note ? ` · ${R.esc(m.note)}` : ""}</small>${F().availWord(left)}${none ? `<small>${t("You can still ask: we'll check, or offer the closest match.", "Aún puede pedirlo: revisamos u ofrecemos lo más parecido.")}</small>` : ""}</span><span class="fbox-go" aria-hidden="true">→</span></button>`;
      }).join("")}
        ${bigBox("nopref", "👍", t("No preference", "Sin preferencia"), t(`Any ${it.name}`, `Cualquier ${it.name}`), !E.model)}</div>
        <p class="flow-avnote">${R.esc(F().AVAIL_NOTE())}</p>`;
      $("flow-next").hidden = true;
    } else if (cur === "deals") {
      H(t("Any discounts?", "¿Algún descuento?"), t("Pick the one that saves you the most. Discounts don't combine.", "Elija el que más le ahorre. Los descuentos no se combinan."));
      main.innerHTML = ""; main.appendChild(borrow("est-deals")); $("est-deals").hidden = false;
    } else if (cur === "good") {
      H(t("Good to know before you send", "Bueno saber antes de enviar"), RO() ? t("How it works, and what to bring.", "Cómo funciona y qué traer.") : t("No surprises: here's everything in your price, and what to bring.", "Sin sorpresas: esto es todo lo que incluye su precio y qué traer."));
      const st = R.settingsOf(E.view), it = item(), d = F().days(), p = it ? F().priceOf(it, d) : null;
      const lines = p && !RO() ? [...p.lines, ...p.feeLines].map(([l, a]) => `<li><span>${R.esc(l)}</span><span>${fmt(a)}</span></li>`).join("") + `<li class="combined"><span>${t("Total", "Total")}</span><span class="amt">${fmt(p.total)}</span></li>` : "";
      const facts = [
        RO() ? CONFIRM() : "",
        R.hasFees(st) && !RO() ? t("Taxes and fees are already in the total above. Nothing is added at the counter for them.", "Los impuestos y cargos ya están en el total. No se agregan en el mostrador.") : "",
        RO() ? "" : t("No mileage fee.", "Sin cargo por millaje."),
        F().AVAIL_NOTE(),
        t(`Free shuttle within ${Number(st.shuttleMiles) || 15} miles: call us to arrange it.`, `Transporte gratis dentro de ${Number(st.shuttleMiles) || 15} millas: llámenos para coordinarlo.`),
        R.priceNoticeOf && !RO() ? (R.priceNoticeOf(st, es() ? "es" : "en") || "") : "",
      ].filter(Boolean);
      const needs = R.needCards ? R.needCards(st) : [];
      main.innerHTML = `${lines ? `<ul class="summary money flow-brk" data-no-tr>${lines}</ul>` : ""}
        <ul class="flow-facts">${facts.map(f => `<li>${R.esc(f)}</li>`).join("")}</ul>
        ${needs.length ? `<h3 class="flow-sub">${t("What to bring", "Qué traer")}</h3><ul class="flow-facts">${needs.map(n => `<li><b>${R.esc(n.title)}</b>${n.text ? ` · ${R.esc(n.text)}` : ""}</li>`).join("")}</ul>` : ""}`;
    } else if (cur === "details") {
      H(RO() ? t("Almost done: how do we reach you to confirm?", "Casi listo: ¿cómo le contactamos para confirmar?") : ready ? t("Almost done: how do we reach you?", "Casi listo: ¿cómo le contactamos?") : t("Where should we send your quote?", "¿A dónde le enviamos la cotización?"), "");
      main.innerHTML = ""; main.appendChild(borrow("req-form"));
      F().prepForm(ready || RO());
      if (RO()) { $("r-send").textContent = t("Send my reservation request", "Enviar mi solicitud de reservación"); main.insertAdjacentHTML("afterbegin", `<p class="flow-confirm">${R.esc(CONFIRM())}</p>`); }
      setTimeout(() => { const n = $("r-name"); if (n && !n.value) n.focus(); }, 60);
    }
  }
  function bigBox(id, ico, title, sub, on) {
    return `<button type="button" class="fbox${on ? " on" : ""}" data-pick="${id}"><span class="fbox-ico" aria-hidden="true">${ico}</span><span class="fbox-txt"><b>${R.esc(title)}</b>${sub ? `<small>${R.esc(sub)}</small>` : ""}</span><span class="fbox-go" aria-hidden="true">→</span></button>`;
  }
  function closedNote() {
    const el = $("f-closed"); if (!el) return;
    const E = F().est, why = E.mode === "dates" && E.start ? R.closedOn(R.settingsOf(F().site), E.start) : "";
    el.hidden = !why; el.textContent = why ? t(`We're closed on ${why}. Please pick another pick-up day.`, `Estamos cerrados: ${why}. Elija otro día para recoger.`) : "";
  }
  function onClick(e) {
    const E = F().est;
    const g = e.target.closest("[data-go]"); if (g) { go(g.dataset.go); return; }
    const b = e.target.closest("[data-pick]");
    if (b) {
      const k = b.dataset.pick;
      if (k === "ready" || k === "quote") { ready = k === "ready"; const vl = vehList(); if (vl.length === 1) { F().est.itemId = vl[0].item.id; F().render(); } go(next("start")); return; }
      if (k === "look") { close(); F().openPrices("sections"); const s = $("sections"); if (s) s.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      if (k === "compare") { close(); F().openPrices("estimate"); setTimeout(() => { const v = $("est-veh"); if (v) v.click(); }, 350); return; }
      if (k === "dates") { if (E.mode !== "dates") { E.mode = "dates"; if (!E.start || E.start < F().todayIso()) E.start = F().addIso(F().todayIso(), 1); E.end = F().addIso(E.start, R.cleanDays(E.days)); F().fixDates(); } F().render(); draw(); return; }
      if (k === "days") { E.mode = "days"; F().render(); draw(); return; }
      if (k === "nopref") { E.model = ""; F().render(); go(next("model")); return; }
    }
    const md = e.target.closest("[data-model]"); if (md) { E.model = md.dataset.model; F().render(); go(next("model")); return; }
    const v = e.target.closest("[data-veh]"); if (v && !v.disabled) { if (E.itemId !== v.dataset.veh) E.model = ""; E.itemId = v.dataset.veh; F().render(); go("when"); return; }
    const l = e.target.closest("[data-len]"); if (l) { E.mode = "days"; E.days = Number(l.dataset.len); F().render(); draw(); }
  }
  function onChange(e) {
    const E = F().est;
    if (e.target.id === "f-stime") { E.startTime = e.target.value; $("flow-total").innerHTML = totalLine(); return; }
    if (e.target.id === "f-etime") { E.endTime = e.target.value; $("flow-total").innerHTML = totalLine(); return; }
    if (e.target.id === "f-start" || e.target.id === "f-end") {
      E.mode = "dates"; E.start = $("f-start").value || E.start; E.end = $("f-end").value || E.end;
      F().fixDates(); F().render(); draw();
      return;
    }
    if (e.target.closest("#est-deals")) setTimeout(() => { $("flow-total").innerHTML = totalLine(); }, 0);
  }
  window.Flow = { open, close };
})();
