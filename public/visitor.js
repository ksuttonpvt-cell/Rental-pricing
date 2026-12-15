(function () {
  const R = window.Rates;
  const $ = id => document.getElementById(id);
  let site = null;
  const slug = location.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();

  const PREVIEW_PAGE = new URLSearchParams(location.search).get("preview") === "1";
  let lastRows = [];
  const builder = window.QuoteBuilder($("opts"), (rows, count) => {
    lastRows = rows; if (site) renderCompare();
    $("combined-wrap").hidden = count < 2;
    const combined = rows.length > 1 && $("q-combined").checked;
    const sum = R.round2(rows.reduce((s, r) => s + r.p.total, 0));
    if (!rows.length) { $("total-box").hidden = true; $("q-summary").innerHTML = ""; return; }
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
  });
  $("add-opt").addEventListener("click", () => builder.add());
  $("q-combined").addEventListener("change", () => builder.setSite(R.pageView(site, slug)));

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
    const bg = R.photoUrl(d.bg);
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
  };
  const iconFor = c => /body|repair|collision|shop/i.test(c.slug + c.label) ? "shop" : /hotel|guest|stay/i.test(c.slug + c.label) ? "hotel" : /travel|agen|business/i.test(c.slug + c.label) ? "travel" : /service|loaner/i.test(c.slug + c.label) ? "service" : "other";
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
    const opts = [{ id: "trip", ico: "travel", label: "A trip or visit" }];
    if (g.hotels.cats.length) opts.push({ id: "hotel", ico: "hotel", label: "Staying at a hotel" });
    if (g.shops.cats.length) opts.push({ id: "shop", ico: "shop", label: "My car is in the shop" });
    if (g.svc) opts.push({ id: "service", ico: "service", label: "Service at Corwin", href: `/${g.svc}` });
    g.others.forEach(c => opts.push({ id: "cat-" + c.slug, ico: iconFor(c), label: c.label, href: `/${c.slug}` }));
    $("starter-opts").innerHTML = opts.map(o => o.href
      ? `<a class="starter-opt" href="${R.esc(o.href)}">${svg(o.ico)}<span>${R.esc(o.label)}</span></a>`
      : `<button type="button" class="starter-opt" data-start="${o.id}" aria-expanded="false">${svg(o.ico)}<span>${R.esc(o.label)}</span></button>`).join("");
    $("starter").hidden = false;
    $("who").hidden = true;
  }
  function showPicker(kind) {
    const g = starterGroups(), st = R.settingsOf(site);
    document.querySelectorAll("[data-start]").forEach(b => b.setAttribute("aria-expanded", String(b.dataset.start === kind)));
    if (kind === "trip") { $("who").hidden = true; const t = $("sections"); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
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
    const needs = R.needCards(st);
    $("needs").innerHTML = needs.map(n => `<div class="need"><b>${R.esc(n.title)}</b>${n.text ? `<span>${R.esc(n.text)}</span>` : ""}</div>`).join("");
    $("needs-sec").hidden = !needs.length;
    const qa = [];
    if (R.hasFees(st)) {
      // Only list the fees that are switched on (a fee set to 0 in Business info isn't mentioned).
      const inc = [Number(st.dailyRentalFee) ? `the Colorado daily rental fee (${R.fmt(Number(st.dailyRentalFee))} a day)` : "", Number(st.taxRate) ? `${Number(st.taxRate)}% tax` : "", Number(st.servicesFeeRate) ? `the ${Number(st.servicesFeeRate)}% connected services fee` : ""].filter(Boolean);
      const list = inc.length > 1 ? `${inc.slice(0, -1).join(", ")} and ${inc[inc.length - 1]}` : inc[0];
      qa.push(["What's included in the price?", `Every estimate includes ${list}. Fuel, tolls, tickets and cleaning are extra only if they apply.`]);
    }
    const disc = Number(st.weeklyDiscount) || 0;
    qa.push(["How do weekly and longer rentals work?", `A 7-day rental gets the weekly rate${disc ? ` (${disc}% off seven daily charges unless a special weekly price is listed)` : ""}. Longer rentals pay the weekly rate for each full week and the daily rate for extra days, never more than one more week. Rentals are shorter than 30 days.`]);
    const fuel = Number(st.fuelPerGallon);
    if (fuel) qa.push(["Is there a fuel charge?", `Only if the vehicle comes back with less fuel than it left with. We refill it at ${R.fmt(fuel)} per gallon.`]);
    if (st.shuttleOn !== false && /^https:\/\//.test(st.shuttleUrl || "")) qa.push(["Can you pick me up?", `Yes. Our free shuttle can bring you to pick up your rental${Number(st.shuttleMiles) ? ` if you're within ${Number(st.shuttleMiles)} miles` : ""}.`, { href: st.shuttleUrl, label: "Request a free shuttle" }]);
    if (st.roadsidePhone) qa.push(["What if I break down?", `Call Toyota 24-hour roadside assistance at ${st.roadsidePhone}. Towing is covered up to 25 miles.`]);
    const rules = R.termLines(st);
    if (rules.length) qa.push(["All rental rules", rules]);
    $("faq").innerHTML = qa.map(([q, a, link]) => `<details><summary>${R.esc(q)}</summary>${Array.isArray(a) ? `<ul>${a.map(x => `<li>${R.esc(x)}</li>`).join("")}</ul>` : `<p>${R.esc(a)}</p>`}${link ? `<p><a href="${R.esc(link.href)}" target="_blank" rel="noopener">${R.esc(link.label)}</a></p>` : ""}</details>`).join("");
  }

  function telHref(p) { return "tel:" + String(p).replace(/[^\d+]/g, ""); }

  function render() {
    const st = R.settingsOf(site);
    const view = R.pageView(site, slug);
    const partner = R.partnerOf(site, slug);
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
    $("brand").textContent = name;
    $("foot-name").textContent = `© ${new Date().getFullYear()} ${name}`;
    if (content && content.badge) $("tagline").textContent = content.badge;
    else if (!content && design.badge) $("tagline").textContent = design.badge;
    else if (st.tagline) $("tagline").textContent = st.tagline;
    $("top-hours").textContent = R.hoursLines(st.hours)[0] || "";
    if (st.phone) { $("top-phone").hidden = false; $("top-phone").textContent = st.phone; $("top-phone").href = telHref(st.phone); }
    if (st.phone) { $("mbar-call").hidden = false; $("mbar-call").href = telHref(st.phone); $("mbar-call").textContent = "Call"; }
    const chips = [];
    if (st.shuttleOn !== false && st.shuttleUrl) chips.push(Number(st.shuttleMiles) ? `Free shuttle within ${Number(st.shuttleMiles)} mi` : "Free shuttle");
    if (R.hasFees(st)) chips.push("Taxes & fees shown up front");
    if (st.roadsidePhone) chips.push("24-hour roadside assistance");
    chips.push("Late-model Toyotas");
    $("hero-chips").innerHTML = chips.map(c => `<li>${R.esc(c)}</li>`).join("");

    if (partner && partner.logo) { const img = $("partner-logo"); img.src = `/logos/${partner.logo}`; img.alt = `${partner.label} logo`; img.hidden = false; }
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
          return `<article class="special">
            ${photoFor(it) ? `<img class="card-photo" src="${R.esc(photoFor(it))}" alt="${R.esc(it.name)}" loading="lazy">` : ""}
            <span class="tag">${R.esc(it.tag || "Special")}</span>
            <h3>${R.esc(it.name)}</h3>
            ${it.detail ? `<p>${R.esc(it.detail)}</p>` : ""}
            <div class="price"><span class="big money">${R.fmt(r.daily)}</span><span class="unit">per day</span></div>
            <span class="wk money">${r.week === null ? "Daily rate only" : R.fmt(r.week) + " for 7 days"}</span>
            <button class="btn small" data-quote="${R.esc(it.id)}">Price this</button>
          </article>`;
        }).join("")}</div>`;
      } else {
        // Vehicle cards: name, models, daily and 7-day price, and a 3-day total with fees.
        body = `<div class="fleet">${items.map(it => {
            const r = R.rates(it, st);
            const three = R.priceFor(it, 3, st).total;
            const photo = photoFor(it);
            return `<article class="vcard${photo ? "" : " no-photo"}">
              ${photo ? `<img class="vcard-photo" src="${R.esc(photo)}" alt="${R.esc(it.name)}" loading="lazy">` : ""}
              <div class="vcard-body">
                <h3>${R.esc(it.name)}</h3>
                ${it.detail ? `<p class="vcard-models">${R.esc(it.detail)}</p>` : ""}
                <div class="vcard-prices">
                  <div><span class="vcard-day money">${R.fmt(r.daily)}</span><span class="unit">/day</span></div>
                  <div class="vcard-week">${r.week === null ? `<span class="unit">Daily rate only</span>` : `<span class="unit">7 days:</span><b class="money">${R.fmt(r.week)}</b>`}</div>
                </div>
                <p class="vcard-est money">3 days: <b>${R.fmt(three)}</b> ${R.hasFees(st) ? "with taxes and fees" : ""}</p>
              </div>
              <button class="btn" data-quote="${R.esc(it.id)}">Price this</button>
            </article>`;
          }).join("")}</div>`;
      }
      const heading = content && content.pricingTitle && sec === sections.find(x => (x.items || []).length) ? content.pricingTitle : sec.title;
      el.innerHTML = `<div class="section-head"><h2>${R.esc(heading)}</h2>${sec.note ? `<p>${R.esc(sec.note)}</p>` : ""}</div>${body}`;
      mount.appendChild(el);
    });
    mount.querySelectorAll("[data-quote]").forEach(b => b.addEventListener("click", () => {
      $("qq-car").value = b.dataset.quote; $("qq-car").dispatchEvent(new Event("change"));
      $("hero").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }));

    $("terms").textContent = st.terms || "";
    // "Start your rental": the rental software's own form when there is a link,
    // otherwise our request form set to "I'm ready to rent".
    const ownStart = !/^https:\/\//.test(st.startUrl || "");
    if (!ownStart || st.requestsOn !== false) {
      for (const id of ["start-link", "top-start"]) {
        const a = $(id); a.textContent = st.startLabel || "Start your rental"; a.hidden = false;
        if (ownStart) { a.href = "#req-form"; a.removeAttribute("target"); a.onclick = e => { e.preventDefault(); goReady(); }; }
        else a.href = st.startUrl;
      }
      if (ownStart) $("start-box").querySelector("p").textContent = "Tell us you're ready and we'll reach out to confirm and get your paperwork started, so pick-up is quick.";
      $("start-box").hidden = false;
    }
    setupPriceMatch(st);
    // Brochure QR codes open /<page>#compare: go straight to the compare box once prices are in.
    if (location.hash === "#compare" && !PREVIEW_PAGE) setTimeout(() => {
      const box = !$("pm-box").hidden ? $("pm-box") : $("estimate");
      box.scrollIntoView({ behavior: "auto", block: "start" });
      if (!$("pm-box").hidden && matchMedia("(pointer: fine)").matches) $("cmp-company").focus({ preventScroll: true });
    }, 150);
    if (st.shuttleOn !== false && /^https:\/\//.test(st.shuttleUrl || "")) {
      const miles = Number(st.shuttleMiles);
      $("shuttle-note").textContent = `Our free shuttle can bring you to pick it up${miles ? ` if you're within ${miles} miles` : ""}.`;
      $("shuttle-link").href = st.shuttleUrl; $("shuttle-box").hidden = false;
      $("r-shuttle-wrap").hidden = false;
      $("r-shuttle-text").textContent = `I'd like the free shuttle ride to pick it up${miles ? ` (within ${miles} miles)` : ""}`;
      $("v-shuttle").href = st.shuttleUrl; $("v-shuttle-wrap").hidden = false;
      if (miles) $("v-shuttle").textContent = `Need a ride? Request a free shuttle (within ${miles} miles)`;
    } else if (st.directPhone || st.phone) {
      // Shuttle switched off: the same spot becomes a way to call the dealership about a ride.
      const tel = st.directPhone || st.phone;
      const miles = Number(st.shuttleMiles) || 15;
      $("shuttle-note").textContent = `We offer a free shuttle within ${miles} miles. Call us to arrange it. When we're busy it can take a little longer, so call ahead.`;
      const a = $("shuttle-link"); a.href = telHref(tel); a.removeAttribute("target"); a.textContent = `Call ${tel}`;
      $("shuttle-box").hidden = false;
    }
    renderNeedsAndFaq(st);
    if (st.directPhone) { $("v-direct-wrap").hidden = false; $("v-direct").textContent = st.directPhone; $("v-direct").href = telHref(st.directPhone); }
    if (st.roadsidePhone) { $("v-roadside").hidden = false; $("v-roadside").textContent = `Toyota 24-hour roadside assistance: ${st.roadsidePhone} (towing covered up to 25 miles)`; }
    $("v-address").textContent = st.address || "";
    $("v-hours").textContent = R.hoursLines(st.hours).join("\n");
    if (st.phone) { $("v-phone").hidden = false; $("v-phone").textContent = st.phone; $("v-phone").href = telHref(st.phone); }
    if (st.email) { $("v-email").hidden = false; $("v-email").textContent = st.email; $("v-email").href = "mailto:" + st.email; }
    const map = st.mapUrl || (st.address ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent((st.businessName ? st.businessName + " " : "") + st.address) : "");
    if (map) { $("v-map").hidden = false; $("v-map").href = map; }
    $("visit-card").hidden = !(st.address || st.phone || st.email || st.hours);

    if (st.requestsOn === false) {
      $("req-form").innerHTML = `<h3 style="font-size:20px;margin-bottom:4px">Ready to book?</h3><p class="muted" style="margin:0;font-size:14px">${st.phone ? `Call us at <a href="${R.esc(telHref(st.phone))}">${R.esc(st.phone)}</a> and mention these options.` : "Contact us and mention these options."}</p>`;
    }
    builder.setSite(view);
    setupQuickPrice(view, st);
    if (!partner) renderWho(st);
  }

  /* The short price box in the banner. */
  function setupQuickPrice(view, st) {
    const items = R.allItems(view);
    const sel = $("qq-car");
    sel.innerHTML = (view.sections || []).filter(s => (s.items || []).length).map(sec =>
      `<optgroup label="${R.esc(sec.title)}">${sec.items.map(it => `<option value="${R.esc(it.id)}">${R.esc(it.name)} – ${R.fmt(R.rates(it, st).daily)}/day</option>`).join("")}</optgroup>`).join("");
    if (!items.length) { $("qq").hidden = true; return; }
    const t = new Date(), day = 86400000;
    const start = new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate() + 1));
    if (!$("qq-start").value) $("qq-start").value = R.isoDate(start);
    if (!$("qq-end").value) $("qq-end").value = R.isoDate(new Date(start.getTime() + 3 * day));
    $("qq-start").min = R.isoDate(new Date(start.getTime() - day));
    if (/^https:\/\//.test(st.startUrl || "")) { $("qq-start-link").href = st.startUrl; $("qq-start-link").textContent = st.startLabel || "Start your rental"; $("qq-start-link").hidden = false; }
    else if (st.requestsOn !== false) {
      const a = $("qq-start-link"); a.href = "#req-form"; a.removeAttribute("target"); a.textContent = st.startLabel || "Start your rental"; a.hidden = false;
      a.onclick = e => { e.preventDefault(); builder.quoteDates(sel.value, $("qq-start").value, $("qq-end").value); goReady(); };
    }
    const update = () => {
      const f = R.findItem(view, sel.value); if (!f) return;
      const a = $("qq-start").value, b = $("qq-end").value;
      if (a && b && b <= a) $("qq-end").value = R.isoDate(new Date(R.parseDate(a).getTime() + day));
      const asked = Math.round((R.parseDate($("qq-end").value) - R.parseDate(a)) / day);
      const days = R.daysBetween(a, $("qq-end").value);
      const p = R.priceFor(f.item, days, st);
      $("qq-total").textContent = R.fmt(p.total);
      $("qq-sub").textContent = `${R.lenName(days)} · ${R.totalNote(st)}${asked > R.MAX_DAYS ? ` · rentals are under 30 days, so this is for ${R.MAX_DAYS}` : ""}`;
    };
    ["qq-car", "qq-start", "qq-end"].forEach(id => { $(id).oninput = update; $(id).onchange = update; });
    $("qq-more").onclick = () => {
      builder.quoteDates(sel.value, $("qq-start").value, $("qq-end").value);
      $("estimate").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    update();
  }

  const smooth = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  // Request form: "Just a quote" or "I'm ready to rent".
  function setKind() {
    const ready = $("r-ready").checked;
    $("r-title").textContent = ready ? "Ready to rent" : "Request this quote";
    $("r-intro").textContent = ready ? "Send us your details and we'll reach out to confirm and get your paperwork started." : "Send us these options and we'll get back to you to confirm.";
    $("r-send").textContent = ready ? "Send: I'm ready to rent" : "Send request";
  }
  document.querySelectorAll('input[name="r-kind"]').forEach(r => r.addEventListener("change", setKind));
  function goReady() {
    $("r-ready").checked = true; setKind();
    $("req-form").scrollIntoView({ behavior: smooth(), block: "start" });
    setTimeout(() => $("r-name").focus({ preventScroll: true }), 400);
  }

  /* Price match: links to other companies, and the "I found a lower price" fields. */
  function setupPriceMatch(st) {
    const on = !!st.priceMatchNote;
    $("pm-box").hidden = !on;
    $("pm-fields").hidden = !on || st.requestsOn === false;
    if (!on) return;
    $("pm-note").textContent = st.priceMatchNote;
    $("pm-rivals").innerHTML = R.RIVALS.map(r => `<a class="cmp-rival" href="${R.esc(r.url)}" target="_blank" rel="noopener">${R.esc(r.name)} <span aria-hidden="true">↗</span></a>`).join("");
    $("pm-open").hidden = st.requestsOn === false;
    $("cmp-company").innerHTML = `<option value="">Company…</option>` + R.RIVALS.map(r => `<option>${R.esc(r.name)}</option>`).join("") + `<option value="other">Another company</option>`;
    const miles = Number(st.shuttleMiles) || 0;
    $("cmp-incl").innerHTML = ["No mileage fee", R.hasFees(st) ? "Taxes and fees already included" : "", miles ? `Free shuttle within ${miles} miles (call to arrange)` : ""]
      .filter(Boolean).map(x => `<li>${R.esc(x)}</li>`).join("");
    renderCompare();
    $("pm-company").innerHTML = `<option value="">Pick one…</option>` + R.RIVALS.map(r => `<option>${R.esc(r.name)}</option>`).join("") + `<option value="other">Another company</option>`;
  }
  /* Compare: our estimate next to the total the customer found elsewhere. */
  function cmpRow() {
    const i = Number($("cmp-opt").value) || 0;
    return lastRows[i] || lastRows[0] || null;
  }
  function renderCompare() {
    if ($("pm-box").hidden) return;
    const keep = $("cmp-opt").value;
    $("cmp-opt-wrap").hidden = lastRows.length < 2;
    $("cmp-opt").innerHTML = lastRows.map((r, i) => `<option value="${i}">Option ${r.n}: ${R.esc(R.optionLabel(r))}, ${R.esc(R.lenName(r.days))}</option>`).join("");
    if (keep && Number(keep) < lastRows.length) $("cmp-opt").value = keep;
    const r = cmpRow();
    $("cmp-ours").textContent = r ? R.fmt(r.p.total) : "–";
    $("cmp-ours-sub").textContent = r ? `${R.lenName(r.days)} · ${R.optionLabel(r)} · ${R.fmt(R.round2(r.p.total / r.days))}/day with taxes and fees` : "Pick a vehicle above to see our price.";
    const theirs = Number($("cmp-total").value), co = $("cmp-company").value === "other" ? "the other company" : ($("cmp-company").value || "them");
    const out = $("cmp-result");
    if (!r || !(theirs > 0)) { out.hidden = true; $("pm-open").textContent = "I found a lower price"; return; }
    const diff = R.round2(theirs - r.p.total), perDay = R.fmt(R.round2(theirs / r.days));
    out.hidden = false;
    if (diff > 0.005) {
      out.className = "cmp-result good";
      out.innerHTML = `<b>We're ${R.fmt(diff)} less</b> than ${R.esc(co)} for ${R.esc(R.lenName(r.days))}.<span>${R.esc(co === "them" ? "Theirs" : co)}: ${perDay}/day · Ours: ${R.fmt(R.round2(r.p.total / r.days))}/day</span>`;
      $("pm-open").textContent = "Ready to rent? Send a request";
    } else if (diff < -0.005) {
      out.className = "cmp-result match";
      out.innerHTML = `<b>${R.esc(co === "them" ? "They're" : co + " is")} ${R.fmt(-diff)} less. We'll match it.</b><span>Send it to us with a screenshot of their price and we'll confirm.</span>`;
      $("pm-open").textContent = "Send it for a price match";
    } else {
      out.className = "cmp-result good";
      out.innerHTML = `<b>Same price.</b><span>And ours has no mileage fee.</span>`;
      $("pm-open").textContent = "Ready to rent? Send a request";
    }
  }
  ["cmp-total", "cmp-company", "cmp-opt"].forEach(id => $(id).addEventListener(id === "cmp-total" ? "input" : "change", renderCompare));
  $("pm-company").addEventListener("change", () => { $("pm-other-wrap").hidden = $("pm-company").value !== "other"; });
  $("pm-open").addEventListener("click", () => {
    // Carry what they typed in the comparison into the price-match request.
    const theirs = Number($("cmp-total").value), r = cmpRow();
    if (r && theirs > 0 && theirs >= r.p.total) { $("req-form").scrollIntoView({ behavior: smooth(), block: "start" }); return; }
    if ($("cmp-company").value) { $("pm-company").value = $("cmp-company").value; $("pm-other-wrap").hidden = $("pm-company").value !== "other"; }
    if (theirs > 0) $("pm-total").value = String(theirs);
    $("pm-fields").open = true;
    $("pm-fields").scrollIntoView({ behavior: smooth(), block: "center" });
    setTimeout(() => $("pm-company").focus({ preventScroll: true }), 400);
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

  $("req-form").addEventListener("submit", async e => {
    e.preventDefault();
    const out = $("r-msg-out");
    const name = $("r-name").value.trim(), phone = $("r-phone").value.trim(), email = $("r-email").value.trim();
    if (!name) { out.className = "note-err"; out.textContent = "Please enter your name."; $("r-name").focus(); return; }
    if (!phone && !email) { out.className = "note-err"; out.textContent = "Please enter a phone number or email so we can reach you."; $("r-phone").focus(); return; }
    const rows = builder.rows();
    if (!rows.length) { out.className = "note-err"; out.textContent = "Pick at least one vehicle first."; return; }
    let match = null;
    try { match = await readMatch(); } catch (err) {
      out.className = "note-err";
      out.textContent = err.message === "proof_bad" ? "We couldn't read that picture. Try a screenshot (PNG or JPG)." : err.message;
      if (err.el) $(err.el).focus();
      return;
    }
    $("r-send").disabled = true; out.className = ""; out.textContent = "Sending…";
    try {
      const res = await fetch("/api/requests", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, phone, email, message: $("r-msg").value.trim(), company: $("r-company").value,
          ready: $("r-ready").checked, shuttle: !$("r-shuttle-wrap").hidden && $("r-shuttle").checked, ...(match ? { match } : {}),
          source: slug || "", combined: rows.length > 1 && $("q-combined").checked,
          options: rows.map(r => ({ itemId: r.item.id, model: r.model, mode: r.mode, days: r.days, start: r.start, end: r.end }))
        })
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "failed");
      out.className = "note-ok";
      out.textContent = $("r-ready").checked ? "Got it, you're ready to rent. We'll reach out soon to confirm." : "Request sent. We'll be in touch soon.";
      if (match) out.textContent += " We'll check the lower price and confirm the match with you.";
      $("req-form").reset(); $("pm-fields").open = false; $("pm-other-wrap").hidden = true; setKind();
    } catch (err) {
      out.className = "note-err";
      out.textContent = err.message === "rate_limited" ? "Too many requests. Please call us instead."
        : err.message === "proof_too_big" ? "That screenshot is too large. Try a smaller one, or send the link instead."
        : err.message === "proof_bad" ? "We couldn't read that picture. Try a screenshot (PNG or JPG)."
        : "Couldn't send. Please try again or call us.";
    } finally { $("r-send").disabled = false; }
  });

  // Design editor preview: the staff page puts its unsaved design in this browser's storage,
  // and this page (opened in the editor with ?preview=1) shows it and reloads when it changes.
  // Footer: this page's printable brochure (/brochure or /<partner>/brochure).
  { const sl = location.pathname.split("/").filter(Boolean)[0] || ""; const a = $("foot-brochure"); if (a) a.href = `/${sl ? sl + "/" : ""}brochure`; }
  const PREVIEW = new URLSearchParams(location.search).get("preview") === "1";
  if (PREVIEW) {
    let draft = null;
    try { draft = JSON.parse(localStorage.getItem("designDraft") || "null"); } catch {}
    if (draft) {
      try { const y = Number(sessionStorage.getItem("previewScroll")); sessionStorage.removeItem("previewScroll"); if (y) addEventListener("load", () => scrollTo(0, y)); } catch {}
      $("req-form").addEventListener("submit", e => { e.stopImmediatePropagation(); e.preventDefault(); $("r-msg-out").textContent = "Preview only: requests aren't sent from the design editor."; }, true);
      site = draft; render();
      return;
    }
  }
  fetch("/api/site").then(r => r.json()).then(s => { site = s; render(); })
    .catch(() => { $("sections").innerHTML = `<div class="empty">Prices couldn't load. Please refresh the page.</div>`; });
})();
