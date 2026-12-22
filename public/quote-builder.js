/* Multi-vehicle quote builder used on both the visitor page and the staff page. */
(function () {
  const { esc, fmt, round2, rates, priceFor, findItem, allItems, isoDate, daysBetween, cleanDays, lenName, optionLabel, settingsOf, MAX_DAYS, parseDate, customFeesOf, FEE_KINDS } = window.Rates;
  const CUSTOM = "__custom";
  const QUICK = [[1, "1 day"], [2, "2 days"], [3, "3 days"], [7, "1 week"], [14, "2 weeks"], [21, "3 weeks"]];
  const uid = () => Math.random().toString(36).slice(2, 9);
  const today = (() => { const t = new Date(); return new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())); })();

  window.QuoteBuilder = function (container, onChange) {
    let site = null;
    let opts = [];
    const newOpt = itemId => ({ id: uid(), itemId: itemId || "", model: "", mode: "days", days: 3, start: isoDate(today), end: isoDate(new Date(today.getTime() + 3 * 86400000)), touched: false,
      // Custom price (staff): any daily rate, optional weekly price. Fee choices: off = fees turned off,
      // picks = optional custom fees added, oneOff = fees typed in just for this quote.
      cName: "Custom price", cDaily: "", cWeekly: "", cNoWeekly: false, off: [], picks: [], oneOff: [], feesOpen: false,
      askVals: {} }); // price and taxed choice typed for "set per quote" fees, by fee id
    const customItem = o => ({ id: "custom", name: (o.cName || "").trim() || "Custom price", detail: "", daily: Number(o.cDaily) || 0, weekly: Number(o.cWeekly) > 0 ? Number(o.cWeekly) : "", noWeekly: !!o.cNoWeekly, tag: "" });
    function feeOpt(o) {
      const st = settingsOf(site), optional = customFeesOf(st).filter(f => !f.auto);
      const picked = optional.filter(f => o.picks.includes(f.id)).map(f => {
        if (!f.ask) return f;
        const v = o.askVals[f.id] || {};
        return Number(v.amount) > 0 ? Object.assign({}, f, { amount: Number(v.amount), taxable: v.taxable !== undefined ? !!v.taxable : !!f.taxable, ask: false }) : null;
      }).filter(Boolean);
      return { off: [...o.off], extra: [...picked, ...o.oneOff] };
    }
    const optDays = o => o.mode === "dates" ? daysBetween(o.start, o.end) : cleanDays(o.days);

    function itemOptions(selected) {
      const st = settingsOf(site);
      return ((site && site.sections) || []).filter(s => (s.items || []).length).map(sec =>
        `<optgroup label="${esc(sec.title)}">${sec.items.map(it => `<option value="${esc(it.id)}" ${it.id === selected ? "selected" : ""}>${esc(it.name)} – ${fmt(rates(it, st).daily)}/day${(st.bookedUp || []).includes(String(it.name || "").trim().toLowerCase()) ? " (booked up)" : ""}</option>`).join("")}</optgroup>`).join("")
        + `<optgroup label="Your own price"><option value="${CUSTOM}" ${selected === CUSTOM ? "selected" : ""}>Custom price…</option></optgroup>`;
    }

    function rows() {
      const st = settingsOf(site);
      return opts.map((o, i) => {
        const f = o.itemId === CUSTOM ? (Number(o.cDaily) > 0 ? { item: customItem(o), section: { title: "Custom price", kind: "custom" } } : null) : findItem(site, o.itemId);
        if (!f) return null;
        const days = optDays(o), fo = feeOpt(o);
        return { n: i + 1, id: o.id, item: f.item, section: f.section, model: o.model.trim(), days, mode: o.mode, start: o.start, end: o.end, feeOpt: fo, p: priceFor(f.item, days, st, fo, o.mode === "dates" ? o.start : "") };
      }).filter(Boolean);
    }

    function render() {
      container.innerHTML = opts.map((o, i) => `
        <div class="opt-card" data-opt="${o.id}">
          <div class="opt-head">
            <h3>Option ${i + 1}</h3>
            <span class="opt-total money" data-total></span>
            ${opts.length > 1 ? `<button class="btn small danger" type="button" data-remove aria-label="Remove option ${i + 1}">Remove</button>` : ""}
          </div>
          <div class="two">
            <div class="field"><label for="o-item-${o.id}">Vehicle or special</label><select id="o-item-${o.id}" data-k="itemId">${itemOptions(o.itemId)}</select></div>
            <div class="field"><label for="o-model-${o.id}">Model <span class="hint">(optional)</span></label><input id="o-model-${o.id}" data-k="model" value="${esc(o.model)}" placeholder="e.g. Highlander" maxlength="60"></div>
          </div>
          ${o.itemId === CUSTOM ? `<div class="opt-custom">
            <div class="field"><label for="o-cname-${o.id}">Name on the quote</label><input id="o-cname-${o.id}" data-k="cName" value="${esc(o.cName)}" maxlength="60"></div>
            <div class="field"><label for="o-cdaily-${o.id}">Daily rate ($)</label><input id="o-cdaily-${o.id}" type="number" min="0" step="0.01" inputmode="decimal" data-k="cDaily" value="${esc(o.cDaily)}" placeholder="0.00"></div>
            <div class="field"><label for="o-cweekly-${o.id}">7-day price ($) <span class="hint">blank = ${esc(String(Number(settingsOf(site).weeklyDiscount) || 0))}% off</span></label><input id="o-cweekly-${o.id}" type="number" min="0" step="0.01" inputmode="decimal" data-k="cWeekly" value="${esc(o.cWeekly)}" ${o.cNoWeekly ? "disabled" : ""}></div>
            <label class="check"><input type="checkbox" data-cnoweekly ${o.cNoWeekly ? "checked" : ""}> Daily rate only (no weekly discount)</label>
          </div>` : ""}
          ${feePanel(o)}
          <div class="opt-len">
            <span class="label">Rental length</span>
            <div class="seg" role="group" aria-label="How to enter the rental length for option ${i + 1}">
              <button type="button" data-mode="days" aria-pressed="${o.mode === "days"}">Days</button>
              <button type="button" data-mode="dates" aria-pressed="${o.mode === "dates"}">Dates</button>
            </div>
          </div>
          ${o.mode === "days" ? `<div>
            <div class="stepper">
              <button type="button" data-step="-1" aria-label="One less day">−</button>
              <input id="o-days-${o.id}" type="number" min="1" max="${MAX_DAYS}" value="${o.days}" inputmode="numeric" data-k="days" aria-label="Number of days for option ${i + 1}">
              <button type="button" data-step="1" aria-label="One more day">+</button>
            </div>
            <div class="quick">${QUICK.map(([n, l]) => `<button type="button" data-days="${n}" aria-pressed="${Number(o.days) === n}">${l}</button>`).join("")}</div>
          </div>` : `<div class="two">
            <div class="field"><label for="o-start-${o.id}">Pick-up date</label><input id="o-start-${o.id}" type="date" data-k="start" value="${o.start}"></div>
            <div class="field"><label for="o-end-${o.id}">Return date</label><input id="o-end-${o.id}" type="date" data-k="end" value="${o.end}"></div>
          </div>`}
          <p class="opt-break money" data-break></p>
        </div>`).join("");
      update();
    }

    // Fees on one option: the usual fees (can be turned off), your optional custom fees, one-off fees.
    function feePanel(o) {
      const st = settingsOf(site), all = customFeesOf(st);
      const std = [["daily", Number(st.dailyRentalFee) ? `Colorado daily rental fee (${fmt(Number(st.dailyRentalFee))}/day)` : ""], ["dealer", Number(st.dealerFeeRate) ? `Dealerware fee (${Number(st.dealerFeeRate)}%)` : ""],
        ["tax", Number(st.taxRate) ? `Tax (${Number(st.taxRate)}%)` : ""], ["services", Number(st.servicesFeeRate) ? `Connected services fee (${Number(st.servicesFeeRate)}%)` : ""]].filter(x => x[1]);
      const what = f => f.kind === "percent" ? `${Number(f.amount)}%` : `${fmt(Number(f.amount))} ${FEE_KINDS[f.kind]}`;
      const changed = o.off.length + o.picks.length + o.oneOff.length;
      return `<details class="opt-fees" data-fees ${o.feesOpen ? "open" : ""}>
        <summary>Fees ${changed ? `<span class="fee-flag">${changed} change${changed === 1 ? "" : "s"}</span>` : `<span class="hint">(standard)</span>`}</summary>
        <div class="fee-grid">
          ${std.map(([k, l]) => `<label class="check"><input type="checkbox" data-feeoff="${k}" ${o.off.includes(k) ? "" : "checked"}> ${esc(l)}</label>`).join("")}
          ${all.filter(f => f.auto).map(f => `<label class="check"><input type="checkbox" data-feeoff="${esc(f.id)}" ${o.off.includes(f.id) ? "" : "checked"}> ${esc(f.name)} (${esc(what(f))})</label>`).join("")}
          ${all.filter(f => !f.auto).map(f => {
            const on = o.picks.includes(f.id), v = o.askVals[f.id] || {};
            if (!f.ask) return `<label class="check"><input type="checkbox" data-feepick="${esc(f.id)}" ${on ? "checked" : ""}> ${esc(f.name)} (${esc(what(f))}) <span class="hint">optional</span></label>`;
            return `<div class="fee-ask"><label class="check"><input type="checkbox" data-feepick="${esc(f.id)}" ${on ? "checked" : ""}> ${esc(f.name)} <span class="hint">${esc(FEE_KINDS[f.kind])}, you set the price</span></label>
              ${on ? `<input type="number" min="0" step="0.01" inputmode="decimal" placeholder="Amount" data-askamt="${esc(f.id)}" value="${esc(v.amount || "")}" aria-label="${esc(f.name)} amount">
              <label class="check"><input type="checkbox" data-asktax="${esc(f.id)}" ${(v.taxable !== undefined ? v.taxable : f.taxable) ? "checked" : ""}> Taxed</label>` : ""}</div>`;
          }).join("")}
          ${o.oneOff.map((f, i) => `<div class="fee-one"><span>${esc(f.name)} (${esc(what(f))})${f.taxable ? " · taxed" : ""}</span><button class="btn small ghost" type="button" data-feedel="${i}">Remove</button></div>`).join("")}
        </div>
        <div class="fee-add">
          <input data-fn placeholder="One-off fee, e.g. Delivery" maxlength="60" aria-label="One-off fee name">
          <input data-fa type="number" min="0" step="0.01" inputmode="decimal" placeholder="Amount" aria-label="Amount">
          <select data-fk aria-label="How it's charged">${Object.entries(FEE_KINDS).map(([k, l]) => `<option value="${k}" ${k === "rental" ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
          <label class="check"><input type="checkbox" data-ft> Taxed</label>
          <button class="btn small" type="button" data-feeadd>Add fee</button>
        </div>
      </details>`;
    }

    function update() {
      const rs = rows();
      container.querySelectorAll("[data-opt]").forEach(card => {
        const r = rs.find(x => x.id === card.dataset.opt);
        card.querySelector("[data-total]").textContent = r ? fmt(r.p.total) : "";
        const o = opts.find(x => x.id === card.dataset.opt);
        const asked = o.mode === "dates" ? Math.round((parseDate(o.end) - parseDate(o.start)) / 86400000) : Math.round(Number(o.days));
        const tooLong = asked > MAX_DAYS ? ` Rentals must be shorter than 30 days, so this is priced for ${MAX_DAYS}.` : "";
        card.querySelector("[data-break]").textContent = r ? `${lenName(r.days)}: ${[...r.p.lines, ...r.p.feeLines].map(([l, a]) => `${l} ${fmt(a)}`).join(" + ")}.${tooLong}` : "";
      });
      onChange && onChange(rs, opts.length);
    }

    container.addEventListener("toggle", e => {
      const card = e.target.closest && e.target.closest("[data-opt]");
      if (card && e.target.matches("[data-fees]")) opts.find(x => x.id === card.dataset.opt).feesOpen = e.target.open;
    }, true);
    container.addEventListener("change", e => {
      const card = e.target.closest("[data-opt]"); if (!card) return;
      const o = opts.find(x => x.id === card.dataset.opt), t = e.target;
      if (t.dataset.feeoff !== undefined) { o.off = t.checked ? o.off.filter(x => x !== t.dataset.feeoff) : [...o.off, t.dataset.feeoff]; render(); }
      else if (t.dataset.feepick !== undefined) { o.picks = t.checked ? [...o.picks, t.dataset.feepick] : o.picks.filter(x => x !== t.dataset.feepick); render(); }
      else if (t.matches("[data-cnoweekly]")) { o.cNoWeekly = t.checked; render(); }
      else if (t.dataset.asktax !== undefined) { o.askVals[t.dataset.asktax] = Object.assign({}, o.askVals[t.dataset.asktax], { taxable: t.checked }); update(); }
      else if (t.dataset.k === "itemId") { render(); }
    });
    container.addEventListener("input", e => {
      if (e.target.dataset.askamt !== undefined) {
        const c = e.target.closest("[data-opt]"), o = opts.find(x => x.id === c.dataset.opt);
        o.askVals[e.target.dataset.askamt] = Object.assign({}, o.askVals[e.target.dataset.askamt], { amount: e.target.value });
        update(); return;
      }
      const card = e.target.closest("[data-opt]"), k = e.target.dataset.k;
      if (!card || !k) return;
      const o = opts.find(x => x.id === card.dataset.opt);
      o[k] = e.target.value; o.touched = true;
      if (k === "days") card.querySelectorAll("[data-days]").forEach(b => b.setAttribute("aria-pressed", Number(b.dataset.days) === Number(o.days)));
      update();
    });
    container.addEventListener("click", e => {
      const card = e.target.closest("[data-opt]"), b = e.target.closest("button");
      if (!card || !b) return;
      const o = opts.find(x => x.id === card.dataset.opt);
      if (b.dataset.remove !== undefined) { opts = opts.filter(x => x !== o); render(); return; }
      if (b.dataset.feeadd !== undefined) {
        const box = b.closest(".fee-add"), name = box.querySelector("[data-fn]").value.trim(), amount = Number(box.querySelector("[data-fa]").value);
        if (!name || !(amount > 0)) { box.querySelector(name ? "[data-fa]" : "[data-fn]").focus(); return; }
        o.oneOff.push({ name, amount, kind: box.querySelector("[data-fk]").value, taxable: box.querySelector("[data-ft]").checked });
        o.feesOpen = true; render(); return;
      }
      if (b.dataset.feedel !== undefined) { o.oneOff.splice(Number(b.dataset.feedel), 1); o.feesOpen = true; render(); return; }
      if (b.dataset.mode) { o.mode = b.dataset.mode; o.touched = true; render(); return; }
      if (b.dataset.days) o.days = Number(b.dataset.days);
      else if (b.dataset.step) o.days = Math.min(MAX_DAYS, Math.max(1, optDays(o) + Number(b.dataset.step)));
      else return;
      o.touched = true;
      const inp = card.querySelector('[data-k="days"]'); if (inp) inp.value = o.days;
      card.querySelectorAll("[data-days]").forEach(x => x.setAttribute("aria-pressed", Number(x.dataset.days) === Number(o.days)));
      update();
    });

    return {
      setSite(s) {
        site = s;
        const items = allItems(site);
        if (!opts.length) opts.push(newOpt());
        opts.forEach(o => { if (o.itemId !== CUSTOM && !findItem(site, o.itemId) && items.length) o.itemId = items[0].item.id; });
        render();
      },
      add(itemId) {
        const last = opts[opts.length - 1];
        opts.push(newOpt(itemId || (last && last.itemId)));
        render();
        const cards = container.querySelectorAll("[data-opt]");
        const sel = cards[cards.length - 1] && cards[cards.length - 1].querySelector("select");
        if (sel) sel.focus();
      },
      quote(itemId) {
        const only = opts.length === 1 && !opts[0].touched ? opts[0] : null;
        if (only) { only.itemId = itemId; only.touched = true; render(); }
        else this.add(itemId);
      },
      // Start (or add) an option for a vehicle with pick-up and return dates, from the price box.
      quoteDates(itemId, start, end) {
        const only = opts.length === 1 && !opts[0].touched ? opts[0] : null;
        const o = only || newOpt(itemId);
        Object.assign(o, { itemId, mode: "dates", start, end, touched: true });
        if (!only) opts.push(o);
        render();
      },
      reset() { opts = []; this.setSite(site); },
      // Re-open a logged quote with its custom price and fee choices.
      addSaved(o) {
        const n = newOpt(o.custom ? CUSTOM : o.itemId);
        if (o.custom) Object.assign(n, { cName: o.custom.name || "Custom price", cDaily: String(o.custom.daily || ""), cWeekly: o.custom.weekly ? String(o.custom.weekly) : "", cNoWeekly: !!o.custom.noWeekly });
        if (o.fees) {
          const saved = customFeesOf(settingsOf(site)), isSaved = f => saved.some(x => x.id === f.id && !x.auto);
          const extra = o.fees.extra || [];
          Object.assign(n, { off: [...(o.fees.off || [])], oneOff: extra.filter(f => !isSaved(f)), picks: extra.filter(isSaved).map(f => f.id) });
          extra.filter(f => saved.some(x => x.id === f.id && x.ask)).forEach(f => { n.askVals[f.id] = { amount: String(f.amount), taxable: !!f.taxable }; });
        }
        Object.assign(n, { mode: o.mode === "dates" ? "dates" : "days", days: o.days || 3, start: o.start || n.start, end: o.end || n.end, model: o.model || "", touched: true });
        const only = opts.length === 1 && !opts[0].touched;
        if (only) opts = [n]; else opts.push(n);
        render();
      },
      rows,
      sum() { return round2(rows().reduce((s, r) => s + r.p.total, 0)); },
      label: optionLabel
    };
  };
})();
