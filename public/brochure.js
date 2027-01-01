/* Live brochure: /brochure (main page) or /<partner>/brochure. Built from the current prices and
   page wording, so it is never out of date. Its QR code opens that partner's own page, so anyone
   who scans it and sends a request counts for that partner in the report. */
(() => {
  "use strict";
  const R = window.Rates;
  const $ = id => document.getElementById(id);
  const parts = location.pathname.toLowerCase().split("/").filter(Boolean);
  const slug = parts.length === 2 ? parts[0] : "";

  const MAIN_WHY = ["No mileage fee", "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)", "Reliable late-model Toyota vehicles", "Great for trips, visits, business travel, or while your car is in the shop", "Pickup at the Corwin Toyota Boulder service drive"];
  const MAIN_STEPS = ["Scan the code to see your price", "Send a request or give us a call", "We confirm your Toyota and get you on the road"];

  function qrSvg(text) {
    const q = window.qrcode(0, "M"); q.addData(text); q.make();
    const n = q.getModuleCount(), m = 2, size = n + m * 2;
    let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#0f1f3a"/></svg>`;
  }
  const list = (el, items) => { el.innerHTML = items.map(x => `<li>${R.esc(x)}</li>`).join(""); };
  const msg = t => { $("bar-msg").textContent = t; setTimeout(() => { if ($("bar-msg").textContent === t) $("bar-msg").textContent = ""; }, 3000); };

  function render(site) {
    const st = R.settingsOf(site), p = R.partnerOf(site, slug);
    document.documentElement.classList.toggle("look-toyota", st.look !== "classic");
    const cat = p ? (p.kind === "location" ? p.category : p) : null;
    const c = p ? R.pageContent(site, slug) : null;
    const design = R.designOf(site, slug);
    const name = st.businessName || "Corwin Toyota Boulder";
    document.documentElement.style.setProperty("--b-red", st.look !== "classic" ? "#eb0a1e" : "#c8102e"); // Toyota red

    $("b-dealer").textContent = name;
    // Real logos (owner's permission): Corwin Toyota Boulder and the Rent a Toyota mark, in the Toyota look.
    const logos = st.look !== "classic" && /corwin/i.test(name);
    document.documentElement.classList.toggle("b-logos", logos);
    $("b-logo-dealer").hidden = !logos; $("b-rat-lock").hidden = !logos; $("b-p-uslogo").hidden = !logos;
    $("bar-for").textContent = p ? `· ${p.label}` : "";
    $("b-badge").textContent = p ? (p.kind === "location" ? `For ${p.label} ${R.groupOf(cat) === "leisure" ? "guests" : "customers"}` : (c.badge || cat.label)) : (st.tagline || "Car, SUV & truck rentals");
    // A partner business (a location): their logo and name next to ours in a strip under the top bar.
    const isLoc = !!(p && p.kind === "location");
    $("b-partner").hidden = !isLoc;
    document.documentElement.classList.toggle("b-is-partner", isLoc);
    if (isLoc) {
      $("b-pname").textContent = p.label; $("b-pus").textContent = name;
      if (p.logo) { $("b-plogo").src = `/logos/${p.logo}`; $("b-plogo").alt = p.label; $("b-plogo").hidden = false; $("b-partner").classList.add("has-logo"); }
      $("b-pline").textContent = "Rental partners";
      $("b-badge").textContent = "Partner rental program";
    } else if (p && p.logo) { $("b-logo").src = `/logos/${p.logo}`; $("b-logo").hidden = false; }

    const words = p ? c : (site.settings.design || {});
    const head = p && p.kind === "location" ? R.categoryContent(cat).headline : p ? c.headline : words.headline;
    $("b-headline").textContent = head || "Explore Colorado in a Toyota";
    $("b-sub").textContent = (p ? c.sub : words.sub) || "Cars, SUVs, and trucks for your next adventure, business trip, or while your vehicle is in the shop.";
    const photo = (c && c.photo) || design.photo || st.heroPhoto;
    if (photo) $("b-hero").style.backgroundImage = `url("${R.photoUrl(photo)}")`;

    // Vehicles and prices: exactly what this page shows visitors.
    const view = R.pageView(site, slug), set = R.settingsOf(view);
    // A page with prices of its own (service, body shop, a business with its own rate) shows only
    // those on the brochure, even if the website page also lists regular prices for visitors.
    const own = (view.sections || []).filter(sec => !(site.sections || []).includes(sec) && (sec.items || []).length);
    if (slug && own.length) view.sections = own;
    const items = (view.sections || []).flatMap(sec => (sec.items || []).map(it => ({ it, special: sec.kind === "special" })));
    $("b-cars-title").textContent = (c && c.pricingTitle) || "Choose the right Toyota";
    $("b-grid").innerHTML = items.map(({ it, special }) => {
      const r = R.rates(it, set), ph = R.itemPhoto(it);
      return `<div class="b-car ${special ? "special" : ""}">
        ${ph ? `<div class="b-car-ph" style="background-image:url('${R.esc(ph)}')"></div>` : ""}
        <div class="b-car-tx"><b>${R.esc(it.name)}</b>${it.detail ? `<span>${R.esc(it.detail)}</span>` : ""}</div>
        ${R.reserveOnly(site, slug) ? "" : `<div class="b-price"><span><strong>${R.fmt(r.daily)}</strong>/day</span>${r.week != null ? `<span><strong>${R.fmt(r.week)}</strong>/week</span>` : ""}</div>`}</div>`;
    }).join("");
    $("b-grid").style.setProperty("--cols", items.length <= 6 ? items.length || 1 : Math.ceil(items.length / 2));
    $("sheet").classList.toggle("many", items.length > 5);
    $("b-grid").classList.toggle("few", items.length <= 2);
    const low = items.length && !R.reserveOnly(site, slug) ? Math.min(...items.map(x => R.rates(x.it, set).daily)) : 0; // reservation-only page: no prices
    $("b-from").innerHTML = low ? `<span>From</span> <b>${R.fmt(low)}</b><span>/day</span>` : "";
    $("b-from").hidden = !low;
    const disc = Number(set.weeklyDiscount) || 0;
    // Only mention weekly savings when at least one price here actually has a weekly rate.
    const weekly = items.some(({ it }) => R.rates(it, set).week !== null);
    // Price notice from Business info (e.g. while switching rental systems), printed too.
    { const n = R.priceNoticeOf(set, "en"); $("b-notice").hidden = !n; $("b-notice").textContent = n; }
    $("b-weekly").textContent = disc && weekly ? `Weekly savings: ${disc}% off seven daily rates  ·  No mileage fee` : "No mileage fee";

    const why = (c && (c.benefits.length ? c.benefits : c.why)) || MAIN_WHY;
    $("b-why-title").textContent = (c && !c.benefits.length && c.whyTitle) || "Why Rent a Toyota";
    list($("b-why"), (why.length ? why : MAIN_WHY).slice(0, 6));
    const steps = c ? c.steps : MAIN_STEPS;
    $("b-steps-wrap").hidden = !steps.length;
    $("b-steps-title").textContent = (c && c.stepsTitle) || "How it works";
    list($("b-steps"), steps.slice(0, 4));

    const direct = st.directPhone || st.phone;
    $("b-phone").textContent = direct || "";
    $("b-phone2").textContent = st.directPhone && st.phone && st.phone !== st.directPhone ? `Service backup: ${st.phone}` : "";
    $("b-addr").textContent = [name, (st.address || "").split("\n")[0]].filter(Boolean).join(" · ");
    $("b-hours").textContent = st.hours ? `Hours: ${st.hours.split("\n").join(" · ")}` : "";
    // With price match on, the QR code invites a comparison and opens straight to the compare box.
    const match = !!st.priceMatchNote;
    $("b-match").textContent = match ? "We price match" : "";
    $("b-qr-head").textContent = match ? "Seen a lower price?" : "Scan for prices";
    $("b-qr-sub").textContent = match ? "Scan to compare. We'll match it." : "and to request your rental";

    // The QR opens this partner's own page, so scans are credited to them.
    const page = `${location.origin}/${slug}`, target = `${page}?src=qr${match ? "#compare" : ""}`;
    $("b-qr-img").innerHTML = qrSvg(target);
    $("b-url").textContent = page.replace(/^https?:\/\//, "");
    $("b-compare").hidden = !match; $("b-compare").href = `/${slug}#compare`;
    const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    $("b-fine").textContent = `Prices as of ${today}. Daily and weekly rates before taxes and fees. ${R.payNote()} Vehicle models are examples; availability varies.`;

    // Sharing
    const here = location.origin + location.pathname.replace(/\/$/, "");
    const title = `${name}: Rent a Toyota${p ? ` (${p.label})` : ""}`;
    const body = `Here's the Rent a Toyota brochure from ${name}, with current prices: ${here}`;
    $("b-text").href = `sms:?&body=${encodeURIComponent(body)}`;
    $("b-mail").href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    $("b-share").addEventListener("click", async () => {
      if (navigator.share) { try { await navigator.share({ title, text: body, url: here }); } catch {} return; }
      try { await navigator.clipboard.writeText(here); msg("Link copied"); } catch { prompt("Copy this link:", here); }
    });
    $("qr-big").innerHTML = qrSvg(here);
    document.title = title;
  }

  $("b-print").addEventListener("click", () => print());
  const modal = open => { $("qr-modal").hidden = !open; if (open) $("qr-close").focus(); };
  $("b-qr").addEventListener("click", () => modal(true));
  $("qr-close").addEventListener("click", () => modal(false));
  $("qr-modal").addEventListener("click", e => { if (e.target === $("qr-modal")) modal(false); });
  addEventListener("keydown", e => { if (e.key === "Escape") modal(false); });
  if (new URLSearchParams(location.search).get("print") === "1") addEventListener("load", () => setTimeout(print, 400));

  // Website switched off in staff → Server: brochures are off too for customers (staff can still open them).
  async function start(site) {
    const st = R.settingsOf(site);
    if (st.visitorSiteOn === false && !(await fetch("/api/me").then(r => r.ok).catch(() => false))) {
      const tel = st.directPhone || st.phone, name = st.businessName || "Rentals";
      document.querySelector(".bar-acts").hidden = true;
      $("sheet").innerHTML = `<div class="b-off"><h1>${R.esc(name)}</h1><p>${R.esc(st.offlineMessage || "Our rental prices page is being updated. Please call us for a quote.")}</p>${tel ? `<a class="ba primary" href="tel:${R.esc(tel.replace(/[^\d+]/g, ""))}">Call ${R.esc(tel)}</a>` : ""}</div>`;
      return;
    }
    render(site);
  }
  R.trackTaps(`brochure:${slug || "main"}`, { "#b-print": "print", "#b-share": "share", "#b-text": "text", "#b-mail": "email", "#b-qr": "qr" });
  fetch("/api/site").then(r => r.json()).then(start)
    .catch(() => { $("sheet").innerHTML = "<p style='padding:24px'>The brochure couldn't load. Please refresh.</p>"; });
})();
