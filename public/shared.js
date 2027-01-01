/* Price math and quote text, shared by the visitor page, the staff page and the server. */
(function (root) {
  const round2 = n => Math.round(n * 100) / 100;
  const fmt = n => "$" + round2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const lenName = n => `${plural(n, "day")}${n % 7 === 0 ? ` (${plural(n / 7, "week")})` : ""}`;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const MAX_DAYS = 29; // rentals must be shorter than 30 consecutive days
  const DEFAULT_TERMS = [
    "Drivers must be 21 or older, with a valid driver's license and your own auto insurance.",
    "Vehicles may only be driven in the United States. They have GPS and connected services.",
    "Rentals are shorter than 30 days. Return the vehicle by the due date and time.",
    "Late returns: there's a 2-hour grace period, then $25 for each day late.",
    "The rental is paid in full up front, when it starts. A $250 hold is also placed on your credit card (not a charge) and released after the vehicle is returned.",
    "Return it with the same amount of fuel, or we refill it at the fuel price per gallon.",
    "No smoking or vaping: $350 cleaning fee.",
    "No pets (service animals welcome): $350 cleaning fee.",
    "Return it reasonably clean. If it needs more than a standard cleaning, the cleaning fee is $350.",
    "Lost or missing key or key fob: $750.",
    "Electric vehicles: $999.99 if the charging cord isn't returned.",
    "You pay any tickets, tolls or violations.",
    "You're responsible for the vehicle until we check it in. We're not responsible for items left inside."
  ].join("\n");

  const DEFAULT_NEEDS = [
    "Driver's license | Valid and in the renter's name. Drivers 21 and older.",
    "Credit card | In the renter's name. The rental is paid in full up front, plus a $250 hold on the card (not a charge).",
    "Your auto insurance | Proof of your own auto insurance policy.",
    "Stay in the USA | Rentals are under 30 days and stay in the United States."
  ].join("\n");
  // "Title | text" lines -> [{ title, text }]
  // Customer reviews staff paste in (Business info), one per line: "Name, City | what they said". At most 6.
  const reviewsOf = st => String(st.reviews || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    const i = l.indexOf("|"); return i < 0 ? { who: "", text: l } : { who: l.slice(0, i).trim(), text: l.slice(i + 1).trim() };
  }).filter(r => r.text).slice(0, 6);
  const needCards = st => String(st.needs || "").split("\n").map(l => l.trim()).filter(Boolean)
    .map(l => { const i = l.indexOf("|"); return i < 0 ? { title: l, text: "" } : { title: l.slice(0, i).trim(), text: l.slice(i + 1).trim() }; });

  // "Hotel guests" → "Hotel guests rental rates", but "Service Rental" → "Service Rental rates".
  function ratesTitle(label) { return /\brentals?$/i.test(String(label).trim()) ? `${String(label).trim()} rates` : `${label} rental rates`; }
  function settingsOf(site) {
    return Object.assign({
      businessName: "", tagline: "", phone: "", email: "", address: "", hours: "", mapUrl: "",
      weeklyDiscount: 30, fuelPerGallon: 10, terms: "", contact: "",
      directPhone: "", roadsidePhone: "(800) 444-4195", textPhone: "", replyPromise: "", reviews: "", followUpHours: 2, quoteFollowUpDays: 2, closedDates: "",
      // Link to the rental software's own booking form. Blank: "Start your rental" opens our "I'm ready to rent" form.
      startUrl: "", startLabel: "Start your rental",
      look: "toyota", // "toyota": Rent A Toyota look (red, black, white) · "classic": the earlier look
      // Shown in the estimator with links to other rental companies. Blank turns price matching off.
      priceMatchNote: "Found a lower price at another rental company? Send it to us and we'll match it.",
      // Shuttle ride to come pick up the rental.
      shuttleUrl: "https://turaslubtha.com/shuttle/request", shuttleMiles: 15,
      // Taxes and fees, worked out like page 1 of the rental agreement.
      dailyRentalFee: 5.57, taxRate: 9.195, servicesFeeRate: 3.95, dealerFeeRate: 0,
      rentalTerms: DEFAULT_TERMS,
      needs: DEFAULT_NEEDS,
      heroPhoto: "/img/hero-4runner.jpg"
    }, (site && site.settings) || {});
  }

  function rates(item, settings) {
    const daily = Number(item.daily) || 0;
    if (item.noWeekly) return { daily, week: null, custom: false };
    const custom = item.weekly !== "" && item.weekly != null && Number(item.weekly) > 0; // 0 or junk = automatic
    const disc = Number(settings.weeklyDiscount) || 0;
    const week = custom ? Number(item.weekly) : round2(daily * 7 * (1 - disc / 100));
    return { daily, week, custom };
  }

  function rentalPrice(item, days, settings) {
    const r = rates(item, settings);
    if (r.week === null) return { total: round2(days * r.daily), lines: [[`${plural(days, "day")} × ${fmt(r.daily)}`, round2(days * r.daily)]] };
    const weeks = Math.floor(days / 7), extra = days % 7;
    const lines = [];
    if (weeks) lines.push([`${plural(weeks, "week")} × ${fmt(r.week)}`, round2(weeks * r.week)]);
    if (extra) {
      const dayCost = extra * r.daily;
      if (dayCost > r.week) lines.push([`${plural(extra, weeks ? "extra day" : "day")} (capped at the weekly rate)`, r.week]);
      else lines.push([`${plural(extra, "day")} × ${fmt(r.daily)}`, round2(dayCost)]);
    }
    return { total: round2(lines.reduce((s, l) => s + l[1], 0)), lines };
  }
  /* Taxes and fees, in the same order as the rental agreement:
     daily rental fee per day, tax on the rental, then the connected services fee on all of that. */
  /* Custom fees (Business info → Custom fees, or added to one quote):
     { id, name, amount, kind: "day" (per day) | "rental" (once) | "percent" (of the rental), taxable, auto }
     "auto" fees are on every quote, website and kiosk too; the others are picked per quote by staff. */
  const FEE_KINDS = { day: "per day", rental: "per rental", percent: "% of the rental" };
  // "ask" fees (like Delivery) have no set price: staff type the amount on each quote.
  const customFeesOf = settings => (Array.isArray(settings && settings.customFees) ? settings.customFees : []).filter(f => f && f.name && (Number(f.amount) > 0 || f.ask));
  const feeAmount = (f, rental, days) => round2(f.kind === "day" ? Number(f.amount) * days : f.kind === "percent" ? rental * Number(f.amount) / 100 : Number(f.amount));
  const feeLabel = (f, days) => f.kind === "day" ? `${f.name} (${plural(days, "day")} × ${fmt(Number(f.amount))})` : f.kind === "percent" ? `${f.name} (${Number(f.amount)}% of the rental)` : f.name;
  /* Taxes and fees, in the same order as the rental agreement: the state fee per day, custom fees,
     Dealerware's %, tax on the rental (plus taxed custom fees), then the connected services fee.
     opt (staff quotes only): { off: ["daily", "dealer", "tax", "services", <custom fee id>...], extra: [fees] } */
  function feesFor(rental, days, settings, opt) {
    const off = new Set((opt && opt.off) || []);
    const dailyFee = off.has("daily") ? 0 : round2(days * (Number(settings.dailyRentalFee) || 0));
    const customs = [...customFeesOf(settings).filter(f => f.auto && !f.ask && !off.has(f.id)), ...((opt && opt.extra) || []).filter(f => f && f.name && Number(f.amount) > 0)]
      .map(f => ({ f, amt: feeAmount(f, rental, days) })).filter(x => x.amt > 0);
    const customTotal = round2(customs.reduce((s, x) => s + x.amt, 0));
    const taxedCustom = round2(customs.filter(x => x.f.taxable).reduce((s, x) => s + x.amt, 0));
    // Dealerware's percentage, charged on the rental rate (daily or weekly). 0 until it's known.
    const dealer = off.has("dealer") ? 0 : round2(rental * (Number(settings.dealerFeeRate) || 0) / 100);
    const tax = off.has("tax") ? 0 : round2((rental + taxedCustom) * (Number(settings.taxRate) || 0) / 100);
    const services = off.has("services") ? 0 : round2((rental + dailyFee + customTotal + tax) * (Number(settings.servicesFeeRate) || 0) / 100);
    const lines = [];
    if (dailyFee) lines.push([`Colorado daily rental fee (${plural(days, "day")} × ${fmt(Number(settings.dailyRentalFee))})`, dailyFee]);
    customs.forEach(x => lines.push([feeLabel(x.f, days), x.amt]));
    if (dealer) lines.push([`Rental service fee (${Number(settings.dealerFeeRate)}% of the rental)`, dealer]);
    if (tax) lines.push([`Tax (${Number(settings.taxRate)}%)`, tax]);
    if (services) lines.push([`Connected services fee (${Number(settings.servicesFeeRate)}%)`, services]);
    return { lines, total: round2(dailyFee + customTotal + dealer + tax + services) };
  }
  const hasFees = settings => !!(Number(settings.dailyRentalFee) || Number(settings.taxRate) || Number(settings.servicesFeeRate) || Number(settings.dealerFeeRate) || customFeesOf(settings).some(f => f.auto && !f.ask));
  // How payment works, shown next to every total (owner's rule: full cost up front, $250 card hold, not a charge).
  const DEPOSIT = 250;
  const payNote = () => "Paid in full up front, plus a $250 hold on your card (not a charge; released after you return it).";
  const fasterPickup = "Want a faster pickup? Ask us for a link to finish your paperwork before you come in.";
  const totalNote = settings => hasFees(settings) ? "with taxes and fees" : "before taxes and fees";
  // p.total is what the customer pays (with taxes and fees); p.rental is the rental before them.
  // start: the pick-up date (YYYY-MM-DD) when the rental has dates; it turns on date pricing.
  /* promo: discounts chosen for this rental, each its own line: a special (see promosFit) and/or a group
     discount ({ group: true, name, pct }). They change only the rental rate; taxes and fees follow it. */
  function priceFor(item, days, settings, opt, start, promo) {
    const r = rentalPrice(item, days, settings);
    let base = r.total; const disc = [], used = [];
    for (const p of [].concat(promo || [])) {
      if (!p || !item || item.id === "custom" || !base) continue;
      let nb = base;
      if (p.group) nb = base * (1 - Math.min(Number(p.pct) || 0, 90) / 100);
      else if (p.kind === "package") { if (days === Number(p.days)) nb = Math.min(base, Number(p.amount)); }
      else if (p.kind === "pct") nb = base * (1 - Math.min(Number(p.amount) || 0, 90) / 100);
      else {
        const d = Number(item.daily) || 0, nd = promoDaily(p, d), k = d ? nd / d : 1;
        const cheaper = rentalPrice(Object.assign({}, item, { daily: nd, weekly: item.weekly !== "" && Number(item.weekly) > 0 ? round2(Number(item.weekly) * k) : "" }), days, settings);
        nb = r.total ? base * cheaper.total / r.total : base;
      }
      const off = Math.min(0, round2(nb - base));
      if (!off) continue;
      disc.push([p.group ? `${p.name} discount (${Number(p.pct)}% off)` : `${p.name} (special${p.kind === "pct" ? `, ${Number(p.amount)}% off` : p.kind === "package" ? `, ${plural(Number(p.days), "day")} for ${fmt(Number(p.amount))}` : ""})`, off]);
      base = round2(base + off); used.push(p);
    }
    const extra = item && item.id === "custom" ? [] : seasonLines(base, days, settings, start, used.length > 0) // staff's own prices are as typed
      .concat(surgeLines(base, days, settings, start, item)); // busy days (applies with discounts too, owner's rule)
    const rental = Math.max(0, round2(base + extra.reduce((s, l) => s + l[1], 0)));
    const f = feesFor(rental, days, settings, opt);
    const special = used.find(p => !p.group), group = used.find(p => p.group);
    return { rental, lines: r.lines.concat(disc, extra), feeLines: f.lines, fees: f.total, total: round2(rental + f.total),
      ...(used.length ? { saved: round2(r.total - base), promo: special ? special.id : undefined, group: group ? group.id : undefined } : {}) };
  }

  /* Specials (Staff → Specials), settings.promos: [{ id, name, nameEs, text, textEs,
       items: [vehicle ids] ([] = every vehicle on the main prices),
       kind: "package" (amount = the rental price for exactly `days` days) | "pct" | "off" (per day) | "price" (per day),
       amount, days, start / end: "YYYY-MM-DDTHH:MM" in store time (end "" = no end), weekdays: [0-6] ([] = every day),
       minFree: show only while at least this many of that vehicle are free today (0 = always), page: "" or a page link,
       paused }]
     Owner's rules: a special changes only the day or week rate (taxes and fees are added as usual); a
     package is for exactly its length (shorter or longer trips get normal prices); customers pick
     which special or group discount they want, one per rental (unless settings.discountStack); anyone
     who sends a request while a special is showing gets its price, for any dates.
     Group discounts, settings.groups: [{ id, name, nameEs, pct, idNote, idNoteEs, off }]. */
  const promosOf = st => (Array.isArray(st && st.promos) ? st.promos : []).filter(p => p && p.id && p.name && Number(p.amount) > 0 && (p.kind !== "package" || Number(p.days) > 0));
  const groupsOf = st => (Array.isArray(st && st.groups) ? st.groups : []).filter(g => g && g.id && g.name && Number(g.pct) > 0 && !g.off);
  const groupDisc = g => g ? { group: true, id: g.id, name: g.name, pct: Number(g.pct) } : null;
  const stampOf = (d = new Date()) => { const n = storeNow(d); return `${n.iso}T${String(Math.floor(n.mins / 60)).padStart(2, "0")}:${String(n.mins % 60).padStart(2, "0")}`; };
  const stampMins = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16)) / 60000;
  // "on", "paused", "soon" (not started), "ended", or "offday" (not one of its weekdays)
  function promoState(p, d = new Date()) {
    if (p.paused) return "paused";
    const now = stampOf(d);
    if (p.start && now < p.start) return "soon";
    if (p.end && now >= p.end) return "ended";
    if (Array.isArray(p.weekdays) && p.weekdays.length && !p.weekdays.includes(parseDate(now.slice(0, 10)).getUTCDay())) return "offday";
    return "on";
  }
  // The day rate under a rate special (packages don't change the day rate).
  function promoDaily(p, daily) {
    const a = Number(p.amount) || 0;
    if (p.kind === "package") return daily;
    return round2(Math.max(0, p.kind === "pct" ? daily * (1 - Math.min(a, 100) / 100) : p.kind === "off" ? daily - a : Math.min(daily, a)));
  }
  const promoDeal = (p, lang) => {
    const es = lang === "es", a = Number(p.amount), n = Number(p.days);
    if (p.kind === "package") return es ? `${n} ${n === 1 ? "día" : "días"} por ${fmt(a)}` : `${plural(n, "day")} for ${fmt(a)}`;
    return p.kind === "pct" ? (es ? `${a}% de descuento` : `${a}% off`) : p.kind === "off" ? (es ? `${fmt(a)} menos por día` : `${fmt(a)} off per day`) : (es ? `${fmt(a)}/día` : `${fmt(a)}/day`);
  };
  // "Ends in 42 min", "Ends in 3 h 5 min", "Ends Jan 31", or "" (no end).
  function promoEnds(p, lang, d = new Date()) {
    if (!p.end) return "";
    const es = lang === "es", left = Math.max(0, Math.round(stampMins(p.end) - stampMins(stampOf(d))));
    if (left < 60) return es ? `Termina en ${Math.max(1, left)} min` : `Ends in ${Math.max(1, left)} min`;
    if (left < 24 * 60) { const h = Math.floor(left / 60), m = left % 60; return es ? `Termina en ${h} h${m ? ` ${m} min` : ""}` : `Ends in ${h} h${m ? ` ${m} min` : ""}`; }
    const day = parseDate(p.end.slice(0, 10)).toLocaleDateString(es ? "es-US" : "en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    return es ? `Termina el ${day}` : `Ends ${day}`;
  }
  // Specials showing now on a page: the main page and leisure pages, unless a special is for one page.
  function promosOn(site, slug, d = new Date()) {
    const st = (site && site.settings) || {};
    let pageOk = !slug;
    if (slug) { const p = partnerOf(site, slug); pageOk = !!p && groupOf(p.kind === "location" ? p.category : p) === "leisure"; }
    return promosOf(st).filter(p => (p.page ? p.page === slug : pageOk) && promoState(p, d) === "on");
  }
  // Specials on now for a vehicle on this page (the customer picks one). st.freeNow (from the server):
  // free cars today per counted vehicle, for "only while at least N are free".
  function promosFit(site, slug, item, d = new Date()) {
    if (!item || item.id === "custom") return [];
    const st = (site && site.settings) || {}, mainIds = new Set(allItems({ sections: (site && site.sections) || [] }).map(x => x.item.id));
    const free = st.freeNow || {};
    return promosOn(site, slug, d).filter(p => {
      if (Array.isArray(p.items) && p.items.length ? !p.items.includes(item.id) : !mainIds.has(item.id)) return false;
      const n = free[fleetKey(item.name)];
      return !(Number(p.minFree) > 0 && n !== undefined && n < Number(p.minFree));
    });
  }
  // Does a special apply to this many days? (A package is for exactly its length.)
  const promoApplies = (p, days) => !!p && (p.kind !== "package" || Number(days) === Number(p.days));
  // The best special for this rental length, or null (used when nobody picked, like the kiosk).
  // Specials don't combine with date-pricing discounts, so a special only wins if it's cheaper than the
  // date discount alone (for a pick-up tomorrow).
  function promoFor(site, slug, item, d = new Date(), days) {
    const st = (site && site.settings) || {};
    const fits = promosFit(site, slug, item, d).filter(p => days === undefined ? p.kind !== "package" : promoApplies(p, days));
    const n = days === undefined ? 1 : days, start = daysStart();
    const best = fits.map(p => ({ p, v: priceFor(item, n, st, undefined, start, p).rental })).sort((a, b) => a.v - b.v)[0];
    return best && best.v < priceFor(item, n, st, undefined, start).rental ? best.p : null;
  }
  // Does a special cover every vehicle on the main prices? (Then it's shown as "all vehicles".)
  const promoForAll = (site, p) => !(Array.isArray(p.items) && p.items.length) || allItems({ sections: (site && site.sections) || [] }).every(x => p.items.includes(x.item.id));
  // Free cars today for each counted vehicle (fleet count minus reservations, or a hand-set mark).
  function freeToday(requests, st, today = storeNow().iso) {
    const fleet = fleetOf(st), marks = marksOf(st), use = fleetUse(requests, today, 1, today, st && st.fleetHolds), out = {};
    for (const name of Object.keys(fleet)) {
      const own = Number(fleet[name]) || 0; if (!own) continue;
      const mark = (marks[name] || {})[today], left = Math.max(0, own - ((use[name] || {})[today] || []).length);
      out[name] = mark === "full" ? 0 : mark === "last" ? 1 : mark === "open" ? Math.max(left, 2) : left;
    }
    return out;
  }
  function allItems(site) {
    const out = [];
    ((site && site.sections) || []).forEach(s => (s.items || []).forEach(it => out.push({ section: s, item: it })));
    return out;
  }
  function findItem(site, id) { return allItems(site).find(x => x.item.id === id); }

  /* Partner pages.
     Categories (e.g. Body shop) live in site.partners and have their own prices.
     Each category can have locations (e.g. ABC Collision) with their own link, name and logo.
     A location uses its category's prices unless it is set to use its own. */
  function partnerOf(site, slug) {
    slug = String(slug || "").toLowerCase();
    if (!slug) return null;
    for (const cat of (site && site.partners) || []) {
      if (cat.slug === slug) return Object.assign({ kind: "category" }, cat);
      for (const loc of cat.locations || []) {
        if (loc.slug !== slug) continue;
        return {
          kind: "location", category: cat, slug: loc.slug, label: loc.name, logo: loc.logo || "",
          headline: loc.headline || `${loc.name} customer rental rates`,
          message: loc.message || cat.message || "",
          sections: loc.useOwnPrices ? (loc.sections || []) : (cat.sections || []),
          alsoMainSpecials: cat.alsoMainSpecials, alsoRegular: cat.alsoRegular,
        };
      }
    }
    return null;
  }
  /* What a partner page says, taken from the partner flyers. Staff can change all of it per category
     (saved as category.content); locations use their category's. */
  const SHOP_CONTENT = {
    badge: "Partner rental program",
    headline: "Keep Your Customers Moving",
    sub: "Partner Rental Program for Body Shops & Repair Shops",
    photo: "/img/shops.jpg",
    benefits: ["Special partner pricing for repair and body shop referrals", "No mileage fee", "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)", "Reliable late-model Toyota vehicles", "Easy customer referral process", "Pickup at Corwin Toyota Boulder service drive"],
    stepsTitle: "How it works",
    steps: ["Refer your customer", "Customer contacts Corwin Toyota Boulder", "We confirm availability and help get them moving"],
    whyTitle: "", why: [], pricingTitle: "Partner pricing"
  };
  const PAGE_CONTENT = {
    "body-shop": SHOP_CONTENT,
    "repair-shop": SHOP_CONTENT,
    "hotels": {
      badge: "For hotels",
      headline: "Give Your Guests More Freedom to Explore",
      sub: "Rental options for hotel guests visiting Boulder and beyond.",
      photo: "/img/hotels.jpg",
      benefits: ["No mileage fee", "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)", "Reliable late-model Toyota vehicles", "Great for visitors, families, and business travelers", "Pickup at Corwin Toyota Boulder service drive", "Easy guest referral process"],
      stepsTitle: "Guest referral: how it works",
      steps: ["Guest contacts Corwin Toyota Boulder", "We confirm availability and arrange pickup when applicable", "Guest calls us to arrange a free shuttle pickup within 15 miles, or comes to the dealership", "Guest enjoys their Toyota rental"],
      whyTitle: "", why: [], pricingTitle: "Leisure Rental Pricing"
    },
    "travel-agents": {
      badge: "For travel agencies",
      headline: "A Trusted Local Rental Option for Your Clients",
      sub: "Help travelers explore Colorado in a late-model Toyota.",
      photo: "/img/travel-agents.jpg",
      benefits: ["No mileage fee", "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)", "Reliable late-model Toyota vehicles", "Great for family vacations, business trips, and Colorado adventures", "Local Boulder dealership support", "Easy rental inquiry process"],
      stepsTitle: "",
      steps: [],
      whyTitle: "Why refer Corwin Toyota Boulder?",
      why: ["Local, trusted rental option", "Variety of Toyota vehicle choices", "Convenient for travelers visiting Boulder and nearby destinations", "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)"],
      pricingTitle: "Leisure Rental Rates"
    },
    "ski-trips": {
      badge: "Ski & mountain trips",
      headline: "Ski Trips Start in Boulder",
      sub: "Toyota SUVs and trucks for I-70, the mountains and everywhere in between.",
      photo: "/img/4runner.jpg",
      benefits: ["No mileage fee, so drive to any resort", "SUVs and trucks with room for the whole crew and your gear", "Taxes and fees shown up front", "Reliable late-model Toyota vehicles", "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)", "Local Boulder dealership support"],
      stepsTitle: "Plan your trip",
      steps: ["Pick a vehicle and your dates below", "Send your request. We call or text you to confirm", "Pick up in Boulder and head for the mountains"],
      whyTitle: "", why: [], pricingTitle: "Mountain trip rental prices"
    },
    // Event page: opens priced for the event dates (from/to) and shows availability for them.
    "sundance": {
      badge: "Sundance Film Festival · Boulder · Jan 21–31, 2027",
      headline: "Your Ride for Sundance in Boulder",
      sub: "The festival comes to Boulder January 21–31, 2027. Rent a Toyota from Corwin Toyota Boulder, priced below for the festival dates. Reserve early: rentals will go fast.",
      photo: "/img/flatirons.jpg", from: "2027-01-21", to: "2027-01-31",
      benefits: ["No mileage fee: get between screenings, your hotel, Denver and the mountains", "All-wheel drive SUVs and 4x4 trucks for January snow", "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)", "Taxes and fees shown up front", "Reliable late-model Toyota vehicles"],
      stepsTitle: "How to reserve for the festival",
      steps: ["Pick a vehicle below. It's already priced for January 21–31", "Coming for part of the festival? Change the dates", "Send your request. We call or text you to confirm"],
      whyTitle: "Good to know",
      why: ["The festival runs January 21–31, 2027, at theaters across Boulder, including CU Boulder, the Boulder Theater and Chautauqua", "Snow is possible in January, so we suggest an all-wheel drive SUV or a 4x4", "Not affiliated with Sundance Institute or the Sundance Film Festival"],
      pricingTitle: "Festival rentals"
    }
  };
  const BLANK_CONTENT = { badge: "", headline: "", sub: "", photo: "", from: "", to: "", benefits: [], stepsTitle: "", steps: [], whyTitle: "", why: [], pricingTitle: "" };
  // A page's event dates if they haven't passed: { from, to } (YYYY-MM-DD), else null.
  function eventOf(content) {
    const c = content || {}, ok = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
    return ok(c.from) && ok(c.to) && c.to > c.from && c.to >= storeNow().iso ? { from: c.from, to: c.to } : null;
  }
  // The category's page content: what staff saved, or the flyer wording for the four starting categories.
  function categoryContent(cat) {
    const base = PAGE_CONTENT[cat.slug] || BLANK_CONTENT;
    const c = Object.assign({}, BLANK_CONTENT, base, cat.content || {});
    if (!c.headline) c.headline = cat.headline || (cat.label ? ratesTitle(cat.label) : "");
    return c;
  }
  // Photo setting -> address: "" none, "/img/..." built-in, otherwise an uploaded file.
  const photoUrl = v => !v ? "" : v.startsWith("/img/") ? v : `/logos/${v}`;
  // The page background is mostly faded out, so a built-in photo uses its small soft copy (-soft.jpg).
  const bgUrl = d => { const u = photoUrl(d && d.bg); return /^\/img\/[a-z0-9-]+\.jpg$/.test(u) && !/-soft\.jpg$/.test(u) && Number(d.bgFade) >= 50 ? u.replace(/\.jpg$/, "-soft.jpg") : u; };
  /* Built-in photos the design editor offers. Uploaded photos are added to these on the staff side. */
  const PHOTO_LIBRARY = [
    { id: "/img/hero-4runner.jpg", label: "Blue 4Runner" },
    { id: "/img/4runner.jpg", label: "Green 4Runner" },
    { id: "/img/tundra.jpg", label: "Tundra" },
    { id: "/img/corolla-cross.jpg", label: "Corolla Cross" },
    { id: "/img/corolla.jpg", label: "Corolla" },
    { id: "/img/4runner-rear.jpg", label: "Green 4Runner, rear" },
    { id: "/img/4runner-blue-rear.jpg", label: "Blue 4Runner, rear" },
    { id: "/img/tundra-rear.jpg", label: "Tundra, rear" },
    { id: "/img/cross-rear.jpg", label: "Corolla Cross, rear" },
    { id: "/img/flatirons.jpg", label: "Flatirons, Boulder" },
    { id: "/img/aspens.jpg", label: "Colorado aspens" },
    { id: "/img/shops.jpg", label: "Flyer: Corolla" },
    { id: "/img/hotels.jpg", label: "Flyer: 4Runner" },
    { id: "/img/travel-agents.jpg", label: "Flyer: Corolla Cross" },
  ];
  /* How a page looks. The main page keeps it in settings.design, a category in category.design;
     locations use their category's. The top photo is settings.heroPhoto / category.content.photo. */
  const DEFAULT_DESIGN = { photoSide: "right", bg: "", bgFade: 86, accent: "", rowPhotos: false, badge: "", headline: "", sub: "" };

  /* Kiosk (desk view) wording and settings. Staff can change any line in English and Spanish
     (Website → Kiosk); a blank line uses the wording below. */
  const DESK_WORDS = {
    en: {
      welcomeTitle: "Rent a Toyota", welcomeSub: "See your price in a few taps, then we'll call you to confirm.",
      getPrice: "Get a price", askQuestion: "Ask a question", call: "Call us: {phone}",
      brochureBtn: "Take our brochure on your phone", brochureTitle: "Take our brochure with you", brochureSub: "Point your phone camera at the code. You'll get our prices, photos and phone number.",
      perkMiles: "No mileage fee", perkShuttle: "Free courtesy shuttle within {miles} miles (pickup times vary)", perkTaxes: "Prices include taxes and fees",
      reasonTitle: "What brings you in today?", leisure: "Leisure", leisureSub: "A trip, a visit, or just need a car",
      service: "Service rental", serviceSub: "My vehicle is being serviced or repaired",
      fromPrice: "From {price}/day", priceLeisure: "Leisure prices", priceService: "Service rental prices",
      advisorLabel: "Your service advisor's name", next: "Next", back: "← Back",
      carTitle: "What would you like to drive?", perDay: "/day", special: "Special",
      datesTitle: "When do you need it?", pickUp: "Pick up", return: "Return", pickUpTime: "Pick-up time", returnTime: "Return time", anyTime: "Any time", closedDay: "Closed that day", modelTitle: "Which model would you like?", noPref: "No preference", nAvail: "{n} available", noneAvail: "None available", availNote: "Availability may not be up to date: a vehicle can show as available but already be out, before our list catches up. A vehicle is only held for you once we confirm your rental.", seats: "seats",
      bookedUp: "Booked up right now", totalNote: "Estimated total with taxes and fees", payNote: "Paid in full up front, plus a $250 hold on your card (not a charge; released after you return it).", maxDays: "Rentals are {max} days at most, so we set the return date to fit.",
      rideTitle: "How are you getting to us?", rideShuttle: "I need a ride", rideOwn: "I have a ride",
      rideOwnSub: "I'll drive, or someone is bringing me", rideHere: "I'm already here", rideHereSub: "I'm at the dealership now",
      rideShuttleSub: "Free courtesy shuttle within {miles} miles. We'll call you to set it up.",
      pickupLabel: "Where should we pick you up? (hotel or address)",
      shuttleWarn: "The shuttle is a free courtesy, so pickup depends on driver availability and can take a while. We'll call you to arrange it; please plan extra time.",
      matchTitle: "Found a lower price somewhere else?", matchNo: "No", matchYes: "Yes, I have a lower price",
      matchCompany: "Which company?", other: "Other", otherPh: "Company name",
      matchTotal: "Their total, with taxes and fees", matchProof: "Photo or screenshot of their price (optional)",
      matchProofBtn: "📷 Take or choose a photo", matchProofDone: "✓ Photo added. Tap to change it.",
      matchFine: "Same kind of vehicle and dates, please. We'll check it and confirm the matched price with you.",
      errCompany: "Pick the company.", errTotal: "Enter their total price.", errPhoto: "We couldn't read that photo. Try another one.",
      cmpOurs: "Our price", cmpOursSub: "{days} · {car} · {perDay}/day with taxes and fees",
      cmpLess: "We're {diff} less than {co}.", cmpMore: "{co} is {diff} less. We'll match it.", cmpSame: "Same price, and ours has no mileage fee.",
      cmpPerDay: "{co}: {theirs}/day · Ours: {ours}/day", cmpMatchNote: "Add a photo of their price below and we'll confirm the match.",
      contactTitle: "How can we reach you?", wantRent: "I'm ready to rent", wantRentSub: "Please reserve it and call me",
      wantInfo: "Just want more info", wantInfoSub: "Call me with answers first",
      yourName: "Your name", yourPhone: "Mobile phone", yourEmail: "Email", optional: "(optional)",
      questionLabel: "Questions or notes", questionLabelInfo: "What would you like to know?",
      helperPartner: "Staff member helping you", helperDealer: "Corwin team member helping you",
      send: "Send to Corwin Toyota", sending: "Sending…",
      errName: "Please enter your name.", errPhone: "Please enter a phone number or email.", errQuestion: "Please type your question.", errContact: "Please check the phone number or email so we can reach you.",
      offTitle: "Call us to rent", offSub: "We'll set up your rental by phone.",
      errRate: "Too many requests from this device. Please call us.", errSend: "Couldn't send. Please try again or call us.",
      doneRent: "Thanks, {name}! You're all set.", doneInfo: "Thanks, {name}! We got your question.",
      doneTextRent: "We'll call you{phone} to confirm your {car} for {dates}.",
      doneTextInfo: "We'll call you{phone} with answers soon.",
      doneTextRentEmail: "We'll email you to confirm your {car} for {dates}.", doneTextInfoEmail: "We'll email you with answers soon.",
      doneShuttle: " We'll set up your courtesy shuttle on that call. Pickup depends on driver availability and can take a while.",
      doneMatch: " We'll check the lower price you found and confirm the match.",
      startOver: "Start over", resetIn: "This screen clears itself in {s} seconds for the next guest.",
    },
    es: {
      welcomeTitle: "Renta un Toyota", welcomeSub: "Vea su precio en unos toques y le llamamos para confirmar.",
      getPrice: "Ver precio", askQuestion: "Hacer una pregunta", call: "Llámenos: {phone}",
      brochureBtn: "Llévese nuestro folleto en su teléfono", brochureTitle: "Llévese nuestro folleto", brochureSub: "Apunte la cámara de su teléfono al código. Verá nuestros precios, fotos y teléfono.",
      perkMiles: "Sin cargo por millaje", perkShuttle: "Transporte de cortesía gratis dentro de {miles} millas (el tiempo de recogida varía)", perkTaxes: "Precios con impuestos y cargos incluidos",
      reasonTitle: "¿Qué le trae hoy?", leisure: "Paseo o viaje", leisureSub: "Un viaje, una visita o solo necesita un auto",
      service: "Renta por servicio", serviceSub: "Mi vehículo está en servicio o reparación",
      fromPrice: "Desde {price}/día", priceLeisure: "Precios de paseo", priceService: "Precios de renta por servicio",
      advisorLabel: "Nombre de su asesor de servicio", next: "Siguiente", back: "← Atrás",
      carTitle: "¿Qué le gustaría manejar?", perDay: "/día", special: "Especial",
      datesTitle: "¿Cuándo lo necesita?", pickUp: "Recoger", return: "Devolver", pickUpTime: "Hora de recoger", returnTime: "Hora de devolver", anyTime: "Cualquier hora", closedDay: "Cerrado ese día", modelTitle: "¿Qué modelo prefiere?", noPref: "Sin preferencia", nAvail: "{n} disponibles", noneAvail: "Sin disponibilidad", availNote: "La disponibilidad puede no estar al día: un vehículo puede aparecer disponible y ya estar rentado antes de que se actualice nuestra lista. El vehículo se aparta solo cuando confirmamos su renta.", seats: "asientos",
      bookedUp: "Agotado por ahora", totalNote: "Total estimado con impuestos y cargos", payNote: "Se paga completo por adelantado, más una retención de $250 en su tarjeta (no es un cargo; se libera al devolver el vehículo).", maxDays: "Las rentas son de {max} días como máximo, así que ajustamos la fecha de devolución.",
      rideTitle: "¿Cómo llegará con nosotros?", rideShuttle: "Necesito transporte", rideOwn: "Tengo cómo llegar",
      rideOwnSub: "Voy manejando o alguien me lleva", rideHere: "Ya estoy aquí", rideHereSub: "Estoy en el concesionario",
      rideShuttleSub: "Transporte de cortesía gratis dentro de {miles} millas. Le llamamos para coordinarlo.",
      pickupLabel: "¿Dónde lo recogemos? (hotel o dirección)",
      shuttleWarn: "El transporte es una cortesía gratuita, así que la recogida depende de que haya un conductor disponible y puede tardar. Le llamaremos para coordinarlo; considere tiempo extra.",
      matchTitle: "¿Encontró un precio más bajo en otro lugar?", matchNo: "No", matchYes: "Sí, tengo un precio más bajo",
      matchCompany: "¿Qué compañía?", other: "Otra", otherPh: "Nombre de la compañía",
      matchTotal: "Su total, con impuestos y cargos", matchProof: "Foto o captura de pantalla de su precio (opcional)",
      matchProofBtn: "📷 Tomar o elegir una foto", matchProofDone: "✓ Foto agregada. Toque para cambiarla.",
      matchFine: "Mismo tipo de vehículo y fechas, por favor. Lo revisamos y le confirmamos el precio igualado.",
      errCompany: "Elija la compañía.", errTotal: "Escriba su precio total.", errPhoto: "No pudimos leer esa foto. Pruebe con otra.",
      cmpOurs: "Nuestro precio", cmpOursSub: "{days} · {car} · {perDay}/día con impuestos y cargos",
      cmpLess: "Somos {diff} más baratos que {co}.", cmpMore: "{co} es {diff} más barato. Lo igualamos.", cmpSame: "Mismo precio, y el nuestro no cobra millaje.",
      cmpPerDay: "{co}: {theirs}/día · Nosotros: {ours}/día", cmpMatchNote: "Agregue abajo una foto de su precio y le confirmamos el precio igualado.",
      contactTitle: "¿Cómo lo contactamos?", wantRent: "Estoy listo para rentar", wantRentSub: "Resérvelo y llámeme",
      wantInfo: "Solo quiero información", wantInfoSub: "Llámeme primero con respuestas",
      yourName: "Su nombre", yourPhone: "Teléfono celular", yourEmail: "Correo electrónico", optional: "(opcional)",
      questionLabel: "Preguntas o notas", questionLabelInfo: "¿Qué le gustaría saber?",
      helperPartner: "Empleado que le ayuda", helperDealer: "Miembro del equipo Corwin que le ayuda",
      send: "Enviar a Corwin Toyota", sending: "Enviando…",
      errName: "Escriba su nombre.", errPhone: "Escriba un teléfono o correo.", errQuestion: "Escriba su pregunta.", errContact: "Revise el teléfono o correo para que podamos contactarlo.",
      offTitle: "Llámenos para rentar", offSub: "Le preparamos su renta por teléfono.",
      errRate: "Demasiadas solicitudes desde este equipo. Por favor llámenos.", errSend: "No se pudo enviar. Intente de nuevo o llámenos.",
      doneRent: "¡Gracias, {name}! Todo listo.", doneInfo: "¡Gracias, {name}! Recibimos su pregunta.",
      doneTextRent: "Le llamaremos{phone} para confirmar su {car} para {dates}.",
      doneTextInfo: "Le llamaremos{phone} pronto con respuestas.",
      doneTextRentEmail: "Le enviaremos un correo para confirmar su {car} para {dates}.", doneTextInfoEmail: "Le enviaremos un correo pronto con respuestas.",
      doneShuttle: " Coordinaremos su transporte de cortesía en esa llamada. La recogida depende de que haya un conductor disponible y puede tardar.",
      doneMatch: " Revisaremos el precio más bajo que encontró y le confirmaremos.",
      startOver: "Empezar de nuevo", resetIn: "Esta pantalla se borra sola en {s} segundos para el siguiente cliente.",
    },
  };
  // Which screen each line belongs to, for the staff editor.
  const DESK_GROUPS = [
    { id: "welcome", label: "Welcome screen", keys: ["welcomeTitle", "welcomeSub", "getPrice", "askQuestion", "call", "perkMiles", "perkShuttle", "perkTaxes"] },
    { id: "brochure", label: "Brochure on your phone", keys: ["brochureBtn", "brochureTitle", "brochureSub"] },
    { id: "reason", label: "Leisure or service (dealership)", keys: ["reasonTitle", "leisure", "leisureSub", "service", "serviceSub", "fromPrice", "advisorLabel", "priceLeisure", "priceService"] },
    { id: "car", label: "Vehicle and dates", keys: ["carTitle", "perDay", "special", "datesTitle", "pickUp", "return", "totalNote", "payNote", "maxDays"] },
    { id: "ride", label: "Getting here (shuttle)", keys: ["rideTitle", "rideShuttle", "rideShuttleSub", "rideOwn", "rideOwnSub", "rideHere", "rideHereSub", "pickupLabel", "shuttleWarn"] },
    { id: "match", label: "Lower price (price match)", keys: ["matchTitle", "matchNo", "matchYes", "matchCompany", "other", "otherPh", "matchTotal", "matchProof", "matchProofBtn", "matchProofDone", "matchFine", "errCompany", "errTotal", "errPhoto", "cmpOurs", "cmpOursSub", "cmpLess", "cmpMore", "cmpSame", "cmpPerDay", "cmpMatchNote"] },
    { id: "contact", label: "Contact details", keys: ["contactTitle", "wantRent", "wantRentSub", "wantInfo", "wantInfoSub", "yourName", "yourPhone", "yourEmail", "optional", "questionLabel", "questionLabelInfo", "helperPartner", "helperDealer", "send", "sending", "errName", "errPhone", "errQuestion", "errContact", "errRate", "errSend", "offTitle", "offSub"] },
    { id: "done", label: "Thank-you screen", keys: ["doneRent", "doneInfo", "doneTextRent", "doneTextInfo", "doneTextRentEmail", "doneTextInfoEmail", "doneShuttle", "doneMatch", "startOver", "resetIn"] },
    { id: "buttons", label: "Shared buttons", keys: ["next", "back"] },
  ];
  const DEFAULT_KIOSK = {
    layout: "top",        // top: photo above the buttons · side: photo beside them · none: no photo
    photo: "",            // "" = the page's own photo
    photos: [],           // 2 or more = the welcome photo rotates through these ("page" = the page's own photo)
    rotateSecs: 8,        // seconds each rotating photo shows
    accent: "",           // "" = the page's design color
    theme: "light",       // light or dark
    size: "normal",       // normal or large text and buttons
    showReason: true, showRide: true, showMatch: true, showQuestion: true, showCall: true, showBrochure: true,
    showPerks: true, perkMiles: true, perkShuttle: true, perkTaxes: true, showHelper: true, showEmail: true,
    resetDone: 30, resetIdle: 90,
    servicePage: "",      // partner page whose prices service rentals use; "" = find the page with "service" in its name
    words: { en: {}, es: {} },
  };
  // The price page service rentals use at the dealership kiosk: the one chosen in Website → Kiosk,
  // or else the category whose link or name says "service" (for example service-rental).
  function servicePageOf(site) {
    const cats = (site && site.partners) || [];
    const chosen = kioskOf(site).servicePage;
    if (chosen && cats.some(c => c.slug === chosen)) return chosen;
    const own = c => (c.sections || []).some(s => (s.items || []).length);
    const hit = cats.find(c => /service/i.test(c.slug + " " + c.label) && own(c)) || cats.find(c => /service/i.test(c.slug + " " + c.label));
    return hit ? hit.slug : "";
  }
  function kioskOf(site) {
    const k = Object.assign({}, DEFAULT_KIOSK, (site && site.settings && site.settings.kiosk) || {});
    k.words = { en: Object.assign({}, k.words && k.words.en), es: Object.assign({}, k.words && k.words.es) };
    return k;
  }
  const ACCENTS = [
    { id: "", label: "Teal (standard)", color: "#0e6b74" },
    { id: "#c8102e", label: "Toyota red", color: "#c8102e" },
    { id: "#13294b", label: "Navy", color: "#13294b" },
    { id: "#2f6b3a", label: "Forest green", color: "#2f6b3a" },
    { id: "#b5651d", label: "Canyon orange", color: "#b5651d" },
  ];
  function designOf(site, slug) {
    const p = partnerOf(site, slug);
    const cat = p ? (p.kind === "location" ? p.category : p) : null;
    const saved = cat ? cat.design : (site && site.settings && site.settings.design);
    const d = Object.assign({}, DEFAULT_DESIGN, saved || {});
    d.photo = cat ? categoryContent(cat).photo : settingsOf(site).heroPhoto;
    return d;
  }

  /* Photos of the real fleet for each vehicle group. A price with its own photo setting uses that
     ("" = no photo); otherwise the group name picks one. */
  function itemPhoto(item) {
    if (item.photo !== undefined && item.photo !== null) return photoUrl(item.photo);
    const n = String(item.name || "");
    if (/crossover|compact suv/i.test(n)) return "/img/corolla-cross.jpg";
    if (/compact|sedan/i.test(n)) return "/img/corolla.jpg";
    if (/adventure/i.test(n)) return "/img/4runner.jpg";
    if (/truck/i.test(n)) return "/img/tundra.jpg";
    return "";
  }
  function pageContent(site, slug) {
    const p = partnerOf(site, slug);
    if (!p) return null;
    const cat = p.kind === "location" ? p.category : p;
    const c = Object.assign({}, categoryContent(cat));
    if (p.kind === "location") c.headline = p.headline;
    return c;
  }

  // "ABC Collision (Body shop)" or "Body shop"
  function sourceLabel(site, slug) {
    const p = partnerOf(site, slug);
    if (!p) return slug || "";
    return p.kind === "location" ? `${p.label} (${p.category.label})` : p.label;
  }
  function pageSections(site, slug) {
    const main = (site && site.sections) || [];
    const p = partnerOf(site, slug);
    if (!p) return main;
    // A partner page shows only its own prices. With none of its own yet, it shows regular pricing.
    // Staff can tick "Also show..." on the category to add more.
    const own = (p.sections || []).filter(s => (s.items || []).length);
    const hasOwn = own.length > 0;
    return [
      ...own,
      ...main.filter(s => s.kind === "special" ? !!p.alsoMainSpecials : (!hasOwn || !!p.alsoRegular))
    ];
  }
  /* Every price anywhere, for the staff quote builder, labelled with the category or location name. */
  function allSections(site) {
    const out = [...((site && site.sections) || [])];
    ((site && site.partners) || []).forEach(p => {
      (p.sections || []).forEach(s => out.push(Object.assign({}, s, { title: `${p.label}: ${s.title}` })));
      (p.locations || []).forEach(l => { if (l.useOwnPrices) (l.sections || []).forEach(s => out.push(Object.assign({}, s, { title: `${l.name}: ${s.title}` }))); });
    });
    return out;
  }
  // Booked up right now (staff → Prices): matched by vehicle name on every page and the kiosk.
  const localToday = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  // "Available again" date for a booked-up vehicle (Prices → Booked up), or "".
  const bookedUntil = (settings, item) => item ? String(((settings && settings.bookedUntil) || {})[String(item.name || "").trim().toLowerCase()] || "") : "";
  // Booked up: checked in Prices, until its "available again" date (if one is set). A rental that
  // starts on or after that date can still be asked for.
  const isBookedUp = (settings, item, start) => {
    if (!item || !((settings && settings.bookedUp) || []).includes(String(item.name || "").trim().toLowerCase())) return false;
    const until = bookedUntil(settings, item);
    if (!until) return true;
    if (localToday() >= until) return false;
    return !(start && start >= until);
  };

  /* Holiday and busy-week pricing (Prices → Date pricing): { name, from, to, pct } with pct from -50
     to +100. It changes the rental rate for the days of a rental that fall in those dates, so it
     only applies when the rental has dates (estimates by number of days show a note instead). */
  const seasonsOf = settings => (Array.isArray(settings && settings.seasons) ? settings.seasons : [])
    .filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.from) && /^\d{4}-\d{2}-\d{2}$/.test(x.to) && x.to >= x.from && Number(x.pct));
  const addDaysIso = (iso, n) => new Date(parseDate(iso).getTime() + n * 86400e3).toISOString().slice(0, 10); // parseDate is UTC midnight
  // noDiscounts: a special or group discount is used, so date-pricing discounts (−%) don't also apply
  // (owner's rule: one discount per rental). Busy-week increases (+%) still do.
  function seasonLines(rental, days, settings, start, noDiscounts) {
    if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !(days > 0) || !rental) return [];
    const out = [];
    for (const s of seasonsOf(settings)) {
      if (noDiscounts && Number(s.pct) < 0) continue;
      let n = 0; for (let i = 0; i < days; i++) { const d = addDaysIso(start, i); if (d >= s.from && d <= s.to) n++; }
      if (!n) continue;
      const pct = Math.max(-50, Math.min(100, Number(s.pct)));
      const amt = round2(rental * pct / 100 * n / days);
      if (amt) out.push([`${s.name || (pct > 0 ? "Holiday pricing" : "Special dates")} (${pct > 0 ? "+" : ""}${pct}%${n < days ? ` on ${n} of ${days} days` : ""})`, amt]);
    }
    return out;
  }
  /* Busy-day pricing (Staff → Prices): settings.surge = { on, steps: [{ at: 75, pct: 10 }, { at: 90, pct: 20 }] }.
     On a day when at least `at`% of a vehicle is booked (from the fleet calendar), its rate goes up `pct`%
     for that day. settings.busyDays (worked out by the server): { vehicle: { "YYYY-MM-DD": share 0–1 } }. */
  function surgeOf(st) {
    const s = st && st.surge; if (!s || !s.on) return null;
    const steps = (Array.isArray(s.steps) ? s.steps : []).filter(x => x && Number(x.at) > 0 && Number(x.at) <= 100 && Number(x.pct) > 0).map(x => ({ at: Number(x.at), pct: Number(x.pct) })).sort((a, b) => a.at - b.at);
    return steps.length ? { steps } : null;
  }
  // The busy-day increase (%) for a booked share (0–1), or 0.
  const surgePct = (sg, share) => { let p = 0; for (const s of (sg && sg.steps) || []) if (share * 100 >= s.at) p = s.pct; return p; };
  function surgeLines(rental, days, settings, start, item) {
    const sg = surgeOf(settings); if (!sg || !item || !start || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !(days > 0) || !rental) return [];
    const map = ((settings.busyDays || {})[fleetKey(item.name)]) || {}, by = {};
    for (let i = 0; i < days; i++) { const p = surgePct(sg, Number(map[addDaysIso(start, i)]) || 0); if (p) by[p] = (by[p] || 0) + 1; }
    return Object.entries(by).map(([p, n]) => [`High demand (+${p}%${n < days ? ` on ${n} of ${days} days` : ""})`, round2(rental * Number(p) / 100 * n / days)]).filter(l => l[1]);
  }
  // Booked share of each counted vehicle per day (reservations, blocked-out vehicles and days set by hand).
  function busyShare(requests, st, from, days) {
    const fleet = fleetOf(st), marks = marksOf(st), use = fleetUse(requests, from, days, undefined, st && st.fleetHolds), out = {};
    for (const name of Object.keys(fleet)) {
      const own = Number(fleet[name]) || 0; if (!own) continue;
      const m = marks[name] || {}, u = use[name] || {}, row = {};
      for (let i = 0; i < days; i++) {
        const d = addDaysIso(from, i), mk = m[d];
        const share = mk === "full" ? 1 : mk === "last" ? (own - 1) / own : mk === "open" ? 0 : Math.min(1, (u[d] || []).length / own);
        if (share > 0) row[d] = round2(share);
      }
      out[name] = row;
    }
    return out;
  }
  // Date pricing that's on now or coming up, for a note when someone prices by number of days.
  const upcomingSeasons = settings => seasonsOf(settings).filter(s => s.to >= localToday());
  // Pricing by number of days (no dates picked) counts from tomorrow's pick-up, so date pricing that's
  // on now (a busy week, a discount) shows in those prices too.
  const daysStart = () => addDaysIso(storeNow().iso, 1);
  // Date pricing that covers a pick-up on this day, or null.
  const seasonOn = (settings, iso = daysStart()) => seasonsOf(settings).find(s => iso >= s.from && iso <= s.to) || null;
  // The announcement banner, or "" when it's empty or past its last day (the visitor's own date).
  function bannerOf(settings, lang) {
    const s = settings || {}, text = lang === "es" && s.bannerTextEs ? s.bannerTextEs : s.bannerText;
    if (!text) return "";
    if (s.bannerUntil) { const t = new Date(), today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; if (today > s.bannerUntil) return ""; }
    return text;
  }
  // Pick-up and return times ("16:30" → "4:30 PM"); half-hour choices while the store is open that day.
  const timeName = t => { const m = /^(\d{2}):(\d{2})$/.exec(String(t || "")); if (!m) return ""; const h = Number(m[1]); return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`; };
  function timeSlots(st, iso) {
    let h = iso ? dateHours(st, iso) : null;
    if (iso && !h) { if (hoursSpec(st).length || closedOn(st, iso)) return []; h = null; } // no hours we can read: don't guess "closed"
    const open = h ? h.open : "08:00", close = h ? h.close : "17:00";
    const mins = t => { const [a, b] = String(t).split(":").map(Number); return a * 60 + (b || 0); };
    const out = []; for (let m = Math.ceil(mins(open) / 30) * 30; m <= mins(close) - 30; m += 30) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    return out;
  }
  // "Jan 18, 2027 at 4:30 PM" for a request option's pick-up or return.
  const whenOf = (iso, time) => iso ? `${niceDate(iso)}${timeName(time) ? ` at ${timeName(time)}` : ""}` : "";
  // "How did you hear about us?" on the request form (optional): [key, English, Spanish].
  const HEARD = [["google", "Google search", "Búsqueda en Google"], ["maps", "Google Maps", "Google Maps"], ["facebook", "Facebook", "Facebook"], ["instagram", "Instagram", "Instagram"],
    ["tiktok", "TikTok", "TikTok"], ["friend", "A friend or family", "Un amigo o familiar"], ["hotel", "My hotel", "Mi hotel"], ["shop", "My body or repair shop", "Mi taller"],
    ["corwin", "Corwin Toyota (service or sales)", "Corwin Toyota (servicio o ventas)"], ["flyer", "A flyer or sign", "Un volante o letrero"], ["sundance", "Sundance", "Sundance"],
    ["drove-by", "Drove by", "Pasé por aquí"], ["before", "I've rented here before", "Ya he rentado aquí"], ["other", "Something else", "Otro"]];
  const heardLabel = k => (HEARD.find(h => h[0] === k) || [])[1] || "";
  // Price notice (Business info → Price notice), e.g. while moving to a new rental system: shown at the
  // top of the prices, under every estimate total and on the kiosk. "" when blank or past its last day.
  function priceNoticeOf(st, lang) {
    const s = st || {}, text = lang === "es" && s.priceNoticeEs ? s.priceNoticeEs : s.priceNotice;
    if (!text || s.priceNoticeOff) return "";
    if (s.priceNoticeUntil && storeNow().iso > s.priceNoticeUntil) return "";
    return String(text);
  }
  // The dealership's Rent A Toyota page, linked at the top of the website (owner: a compliance link).
  // Business info → Dealership link; blank hides it.
  const DEALER_URL = "https://www.corwintoyotaboulder.com/rent-a-car/index.htm";
  const dealerUrlOf = st => { const v = st && st.dealerUrl; return v === undefined || v === null ? DEALER_URL : /^https:\/\//.test(String(v)) ? String(v) : ""; };
  // The banner's link (Business info → Announcement banner → Link), until its own last day:
  // { text, href } or null. Not shown on the page it points to. Spanish pages link to the Spanish page.
  function bannerLinkOf(settings, lang, slug) {
    const s = settings || {}, text = lang === "es" && s.bannerLinkTextEs ? s.bannerLinkTextEs : s.bannerLinkText, to = String(s.bannerLink || "");
    if (!text || !to) return null;
    if (s.bannerLinkUntil && storeNow().iso > s.bannerLinkUntil) return null;
    const inside = /^\/[a-z0-9-]*$/.test(to);
    if (!inside && !/^https:\/\//.test(to)) return null;
    if (inside && to.slice(1) === String(slug || "")) return null;
    return { text, href: inside && lang === "es" ? "/es" + (to === "/" ? "" : to) : to, outside: !inside };
  }
  // The banner as HTML: the message, then the link.
  function bannerHtml(settings, lang, slug) {
    const msg = bannerOf(settings, lang), l = bannerLinkOf(settings, lang, slug);
    return (msg ? `<span>${esc(msg)}</span>` : "") + (l ? `<a class="banner-link" href="${esc(l.href)}"${l.outside ? ' target="_blank" rel="noopener"' : ""}>${esc(l.text)}</a>` : "");
  }
  // Earlier requests from the same person (same phone number or email), oldest first. Staff only.
  function earlierRequests(requests, r) {
    const ph = x => { const d = String(x.phone || "").replace(/\D/g, "").slice(-10); return d.length >= 7 ? d : ""; };
    const em = x => String(x.email || "").trim().toLowerCase();
    const p = ph(r), e = em(r);
    if (!p && !e) return [];
    return (requests || []).filter(x => x !== r && x.id !== r.id && String(x.createdAt) < String(r.createdAt) && ((p && ph(x) === p) || (e && em(x) === e)))
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  }
  const pageView = (site, slug) => ({ settings: (site && site.settings) || {}, sections: pageSections(site, slug), partners: (site && site.partners) || [] });
  const staffView = site => ({ settings: (site && site.settings) || {}, sections: allSections(site), partners: (site && site.partners) || [] });

  function parseDate(s) { const [y, m, d] = String(s).split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function isoDate(d) { return d.toISOString().slice(0, 10); }
  function niceDate(s) { return parseDate(s).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }); }
  function daysBetween(a, b) {
    if (!a || !b) return 1;
    const d = Math.round((parseDate(b) - parseDate(a)) / 86400000);
    return Number.isFinite(d) ? Math.max(1, Math.min(MAX_DAYS, d)) : 1;
  }
  function cleanDays(n) { const d = Math.round(Number(n)); return Number.isFinite(d) && d >= 1 ? Math.min(d, MAX_DAYS) : 1; }

  const COMPARE = [1, 3, 7, 14, 21, 28];
  // Hours can be typed on separate lines or on one line split with "|".
  const termLines = st => String(st.rentalTerms || "").split("\n").map(x => x.trim()).filter(Boolean)
    .map(t => t.replace(/the fuel price per gallon/i, fmt(Number(st.fuelPerGallon) || 0) + " per gallon"));
  const hoursLines = h => String(h || "").split(/\n|\|/).map(x => x.trim()).filter(Boolean);
  const optionLabel = r => `${r.model ? r.model + " · " : ""}${r.item.name}`;

  function howItWorks(settings, rows) {
    const L = [];
    const disc = Number(settings.weeklyDiscount) || 0;
    L.push(`Rentals are charged per day. A 7-day rental gets the weekly rate${disc ? ` (${disc}% off seven daily charges unless a special weekly price is listed)` : ""}.`);
    L.push("Longer rentals: each full week at the weekly rate, extra days at the daily rate.");
    const dailyOnly = [...new Set((rows || []).filter(r => rates(r.item, settings).week === null).map(r => r.item.name))];
    if (dailyOnly.length) L.push(`${dailyOnly.join(", ")}: daily rate only, no weekly discount.`);
    if (Number(settings.fuelPerGallon)) L.push(`Fuel: return the vehicle with a full tank, or we refill it at ${fmt(Number(settings.fuelPerGallon))} per gallon.`);
    return L;
  }

  /* rows: [{n, item, section, model, days, start, end, mode, p}]
     The estimate email staff copy from the quote builder: plain text, the total first, then the
     breakdown, other lengths, what to do next and the rental rules as short bullets. */
  // A short text message version of the quote, for staff to copy or send from a phone.
  // Always under SMS_MAX characters (owner's rule): it gets shorter step by step when needed.
  const SMS_MAX = 500;
  function buildText(site, rows, opt) {
    const st = settingsOf(site);
    const combined = rows.length > 1 && opt.combined;
    const sum = round2(rows.reduce((s, r) => s + r.p.total, 0));
    const tel = st.directPhone || st.phone;
    const fees = hasFees(st) ? "with taxes and fees" : "before taxes and fees";
    const when = (r, dates) => dates && r.mode === "dates" && r.start && r.end ? `${lenName(r.days)} (${niceDate(r.start)} to ${niceDate(r.end)})` : lenName(r.days);
    const make = (level, show) => {
      const short = level >= 2, dates = level < 3;
      const L = [short ? `${opt.name ? opt.name + ", y" : "Y"}our rental estimate from ${st.businessName || "us"}:` : `Hi${opt.name ? " " + opt.name : ""}, here's your rental estimate from ${st.businessName || "us"}:`];
      if (rows.length === 1) L.push(`${optionLabel(rows[0])}, ${when(rows[0], dates)}: ${fmt(rows[0].p.total)} ${fees}.`);
      else {
        rows.slice(0, show).forEach(r => L.push(`${r.n}. ${optionLabel(r)}, ${when(r, dates)}: ${fmt(r.p.total)}`));
        if (show < rows.length) L.push(`+${rows.length - show} more option${rows.length - show === 1 ? "" : "s"}. Ask us for the full quote.`);
        L.push(combined && show === rows.length ? `All ${rows.length} together: ${fmt(sum)} ${fees}.` : `Prices are ${fees}.`);
      }
      L.push(short ? `No mileage fee. Paid in full up front + $${DEPOSIT} card hold (not a charge).` : `No mileage fee. ${payNote()}`);
      L.push(level >= 1 ? `Questions? Reply here${tel ? ` or call ${tel}` : ""}.`
        : `Ready to rent or have a question? Reply here${tel ? ` or call ${tel}` : ""}. We can also text you a link to do the paperwork before you come in.`);
      return L.join("\n");
    };
    for (let level = 0; level <= 3; level++) { const t = make(level, rows.length); if (t.length <= SMS_MAX) return t; }
    for (let show = rows.length - 1; show >= 1; show--) { const t = make(3, show); if (t.length <= SMS_MAX) return t; }
    return make(3, 1).slice(0, SMS_MAX); // only if a single vehicle name is extremely long
  }

  function buildEmail(site, rows, opt) {
    const st = settingsOf(site);
    const combined = rows.length > 1 && opt.combined;
    const sum = round2(rows.reduce((s, r) => s + r.p.total, 0));
    const name = st.businessName || "us";
    const rule = "────────────────────────────";
    const incl = hasFees(st) ? "Includes taxes and fees · No mileage fee" : "No mileage fee";
    const tel = st.directPhone || st.phone;
    const disc = Number(st.weeklyDiscount) || 0;
    const what = r => `${optionLabel(r)}${r.section.kind !== "special" && r.item.detail ? ` (${r.item.detail})` : ""}`;
    const when = r => r.mode === "dates" && r.start && r.end ? `${niceDate(r.start)} to ${niceDate(r.end)}, ${lenName(r.days)}` : lenName(r.days);
    const L = [];
    L.push(opt.name ? `Hi ${opt.name},` : "Hi,", "");
    L.push(`Thanks for asking about a rental with ${name}. ${rows.length === 1 ? "Here's your estimate." : "Here are the options you asked about."}`, "");

    // The headline: one total, or each option's total.
    L.push(rule);
    if (rows.length === 1) {
      const r = rows[0];
      L.push(`YOUR ESTIMATE: ${fmt(r.p.total)}`, what(r), when(r), incl, payNote());
    } else {
      L.push("YOUR OPTIONS");
      rows.forEach(r => L.push(`${r.n}. ${optionLabel(r)}, ${lenName(r.days)}: ${fmt(r.p.total)}`));
      if (combined) L.push(`All ${rows.length} together: ${fmt(sum)}`);
      L.push(incl, payNote());
    }
    L.push(rule);

    // What makes up each price.
    rows.forEach(r => {
      L.push("", rows.length === 1 ? "What makes up the price" : `Option ${r.n}: ${what(r)}, ${when(r)}`);
      if (r.section.kind === "special") L.push(`  ${r.section.title}${r.item.detail ? `: ${r.item.detail}` : ""}`);
      [...r.p.lines, ...r.p.feeLines].forEach(([l, a]) => L.push(`  • ${l}: ${fmt(a)}`));
      L.push(`  Total: ${fmt(r.p.total)}`);
      if (opt.compare) {
        L.push("", rows.length === 1 ? "Other rental lengths (same vehicle)" : "  Other lengths:");
        // (same fees as this option, including any custom or turned-off fees)
        COMPARE.filter(n => n !== r.days).forEach(n => {
          const label = n % 7 === 0 ? plural(n / 7, "week") : plural(n, "day");
          L.push(`  • ${label}: ${fmt(priceFor(r.item, n, st, r.feeOpt).total)}${n === 7 && disc && rates(r.item, st).week !== null ? `  (weekly rate, ${disc}% off)` : ""}`);
        });
      }
    });
    if (combined) L.push("", `All ${rows.length} rentals together: ${fmt(sum)}`);

    // What to do next.
    L.push("", "Next steps");
    if (st.startUrl) L.push(`  • Ready to rent? ${st.startLabel || "Start your rental"} here: ${st.startUrl}`);
    else L.push(`  • Ready to rent? Reply to this email${tel ? ` or call ${tel}` : ""}.`);
    L.push(`  • ${fasterPickup}`);
    if (st.priceMatchNote) L.push("  • Found a lower price somewhere else? Send it to us and we'll match it.");
    if (st.shuttleUrl && st.shuttleOn !== false) L.push(`  • Need a ride? Request a free courtesy shuttle${Number(st.shuttleMiles) ? ` (within ${Number(st.shuttleMiles)} miles)` : ""}: ${st.shuttleUrl} (pickup times vary, so plan extra time)`);
    else if (Number(st.shuttleMiles) && tel) L.push(`  • Need a ride? Free courtesy shuttle within ${Number(st.shuttleMiles)} miles. Call ${tel} to arrange it (pickup times vary, so plan extra time).`);

    // How longer rentals are priced, only when it matters.
    const long = rows.some(r => r.days >= 7) || opt.compare;
    const dailyOnly = [...new Set(rows.filter(r => rates(r.item, st).week === null).map(r => r.item.name))];
    if (long && disc) {
      L.push("", "How weekly pricing works");
      L.push(`  • 7 days gets the weekly rate: ${disc}% off seven daily charges (unless a special weekly price is listed).`);
      L.push("  • Longer rentals: each full week at the weekly rate, extra days at the daily rate.");
      if (dailyOnly.length) L.push(`  • ${dailyOnly.join(", ")}: daily rate only, no weekly discount.`);
    }

    // The rental rules, as short bullets.
    const terms = termLines(st);
    if (terms.length) { L.push("", "Good to know before you rent"); terms.forEach(t => L.push(`  • ${t}`)); }
    if (st.terms) L.push("", st.terms);

    // Signature.
    const sig = [st.contact, st.businessName, st.directPhone && `Rentals direct: ${st.directPhone}`, st.phone && `Main: ${st.phone}`, st.address].filter(Boolean);
    if (sig.length) L.push("", "Thanks,", ...sig);
    return L.join("\n");
  }

  /* ---------- Partner performance report ----------
     Built only from requests.json and the partner pages (see docs/partner-report.md). */
  const STAGES = ["inquiry", "quoted", "reserved", "completed", "canceled"];
  const STAGE_NAMES = { inquiry: "Inquiry", quoted: "Quote sent", reserved: "Reserved", completed: "Completed", canceled: "Didn't rent" };
  // Why a customer didn't rent (picked by staff), to learn what to change.
  const LOST_REASONS = { price: "Price too high", dates: "No vehicle free for their dates", vehicle: "Wanted a vehicle we don't have",
    elsewhere: "Rented somewhere else", noanswer: "Couldn't reach them", plans: "Plans changed or trip canceled", other: "Other" };
  const LEISURE = ["hotels", "travel-agents"];
  // Leisure partners (hotels, travel agents) use the main prices; repair partners have their own.
  const groupOf = cat => cat && (cat.group === "leisure" || cat.group === "repair") ? cat.group : (cat && LEISURE.includes(cat.slug) ? "leisure" : "repair");
  // Who referred a request: a single business (location), a category's general link, or nobody (main site).
  function refOf(site, slug) {
    const p = partnerOf(site, slug);
    if (!p) return { slug: "", name: "Main site (no partner)", category: "", categoryName: "Direct", group: "direct" };
    const cat = p.kind === "location" ? p.category : p;
    return { slug: p.slug, name: p.kind === "location" ? p.label : `${cat.label} (general link)`, category: cat.slug, categoryName: cat.label, group: groupOf(cat) };
  }
  const stageOf = r => STAGES.includes(r && r.stage) ? r.stage : "inquiry";
  // Has the request ever reached this stage? (A canceled reservation still counts as a reservation made.)
  function reached(r, stage) {
    const order = { inquiry: 0, quoted: 1, reserved: 2, completed: 3 };
    const seen = [stageOf(r), ...((r && r.history) || []).map(h => h.stage)];
    return seen.some(s => s !== "canceled" && order[s] >= order[stage]);
  }
  // A request's referral: the saved snapshot if there is one, else worked out from its source now.
  function requestRef(site, r) {
    const now = refOf(site, r.source);
    if (r.ref && r.ref.slug && !partnerOf(site, r.ref.slug)) return Object.assign({ categoryName: r.ref.category || "" }, r.ref); // business since removed
    return now;
  }
  function partnerReport(site, requests, f = {}) {
    const inRange = r => { const d = String(r.createdAt || "").slice(0, 10); return (!f.from || d >= f.from) && (!f.to || d <= f.to); };
    const rows = new Map();
    const blank = ref => ({ key: ref.slug || "", name: ref.name, category: ref.category, categoryName: ref.categoryName, group: ref.group,
      inquiries: 0, quotes: 0, reservations: 0, pending: 0, completed: 0, canceled: 0, rentalDays: 0, revenue: 0, shuttle: 0, ready: 0, priceMatch: 0, desk: 0 });
    // Every active business shows, even with no requests yet, so quiet partners are visible.
    for (const cat of (site && site.partners) || []) for (const l of cat.locations || []) {
      if (l.active === false) continue;
      const ref = refOf(site, l.slug); rows.set(ref.slug, blank(ref));
    }
    const list = [], reasons = {};
    for (const r of requests || []) {
      if (!inRange(r)) continue;
      const ref = requestRef(site, r);
      if (f.group && ref.group !== f.group) continue;
      if (f.category && ref.category !== f.category && !(f.category === "direct" && ref.group === "direct")) continue;
      if (!rows.has(ref.slug)) rows.set(ref.slug, blank(ref));
      const row = rows.get(ref.slug), st = stageOf(r);
      row.inquiries++;
      if (reached(r, "quoted")) row.quotes++;
      if (reached(r, "reserved")) row.reservations++;
      if (st === "reserved") row.pending++;
      if (st === "completed") { row.completed++; row.rentalDays += Number(r.rentalDays) || 0; row.revenue = round2(row.revenue + (Number(r.revenue) || 0)); }
      if (st === "canceled") { row.canceled++; const k = LOST_REASONS[r.lostReason] ? r.lostReason : "unknown"; reasons[k] = (reasons[k] || 0) + 1; }
      if (r.shuttle) row.shuttle++;
      if (r.ready) row.ready++;
      if (r.match) row.priceMatch++;
      if (r.origin === "desk") row.desk++;
      list.push({ r, ref, stage: st });
    }
    let out = [...rows.values()].filter(row => (!f.group || row.group === f.group) && (!f.category || row.category === f.category || (f.category === "direct" && row.group === "direct")));
    const rate = (a, b) => b ? a / b : 0;
    out.forEach(row => Object.assign(row, { quoteRate: rate(row.quotes, row.inquiries), reserveRate: rate(row.reservations, row.inquiries), conversion: rate(row.completed, row.inquiries) }));
    const rank = (a, b) => b.completed - a.completed || b.revenue - a.revenue || b.inquiries - a.inquiries || a.name.localeCompare(b.name);
    out.sort(rank);
    const total = blank({ slug: "*", name: "All referrals", category: "", categoryName: "", group: "" });
    out.forEach(row => { for (const k of ["inquiries", "quotes", "reservations", "pending", "completed", "canceled", "rentalDays", "shuttle", "ready", "priceMatch", "desk"]) total[k] += row[k]; total.revenue = round2(total.revenue + row.revenue); });
    Object.assign(total, { quoteRate: rate(total.quotes, total.inquiries), reserveRate: rate(total.reservations, total.inquiries), conversion: rate(total.completed, total.inquiries) });
    const top = out.filter(row => row.group !== "direct" && row.inquiries > 0).slice(0, 5);
    return { rows: out, total, top, requests: list, reasons };
  }

  // Other rental companies customers can compare with (price match).
  const RIVALS = [
    { name: "Enterprise", url: "https://www.enterprise.com" }, { name: "Hertz", url: "https://www.hertz.com" },
    { name: "Budget", url: "https://www.budget.com" }, { name: "Avis", url: "https://www.avis.com" },
    { name: "National", url: "https://www.nationalcar.com" },
  ];

  /* A random number for each visit, so its pages and taps stay in order. It says nothing about who the
     visitor is, the browser forgets it when the tab closes, and there is none if the browser asks not
     to be tracked. Website pages only: a kiosk is one tablet for everybody. */
  function visitId(page) {
    if (!/^page:/.test(page) || navigator.globalPrivacyControl || navigator.doNotTrack === "1") return "";
    try {
      let v = sessionStorage.getItem("rt_visit");
      if (!v) { v = [...crypto.getRandomValues(new Uint8Array(8))].map(n => n.toString(16).padStart(2, "0")).join(""); sessionStorage.setItem("rt_visit", v); }
      return v;
    } catch { return ""; }
  }
  // These identifiers describe the creative, never the customer. Use short public slugs.
  function marketingTag(value) {
    return typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(value) ? value.toLowerCase() : "";
  }
  function arrivalTags(href) {
    const u = new URL(href);
    const src = u.searchParams.get("src") || "";
    const campaign = marketingTag(u.searchParams.get("campaign"));
    const post = marketingTag(u.searchParams.get("post"));
    const changed = ["src", "campaign", "post"].some(k => u.searchParams.has(k));
    for (const k of ["src", "campaign", "post"]) u.searchParams.delete(k);
    return { src, campaign, post, changed, cleanPath: u.pathname + u.search + u.hash };
  }
  function trackVisit(page, lang, src, campaign, post) {
    if (typeof document === "undefined" || /[?&]preview=1/.test(location.search)) return;
    const v = visitId(page); if (!v) return;
    const send = what => { try { const body = new Blob([JSON.stringify({ page, v, ...what })], { type: "application/json" }); if (navigator.sendBeacon) navigator.sendBeacon("/api/usage/visit", body); } catch {} };
    let ref = ""; try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch {}
    send({ ref, src: String(src || "").slice(0, 40), campaign: marketingTag(campaign), post: marketingTag(post), lang });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") send({ left: true }); });
  }

  /* Anonymous tap counting for the weekly review (browser only). Each page passes its own map of
     CSS selectors → button names; phone links count as "call" everywhere. Never in previews. */
  function trackTaps(page, map) {
    if (typeof document === "undefined" || /[?&]preview=1/.test(location.search)) return;
    const send = key => {
      try {
        const body = new Blob([JSON.stringify({ page, key, v: visitId(page) || undefined })], { type: "application/json" });
        if (!(navigator.sendBeacon && navigator.sendBeacon("/api/usage/tap", body))) fetch("/api/usage/tap", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
      } catch {}
    };
    document.addEventListener("click", e => {
      const el = e.target.closest && e.target.closest("a, button");
      if (!el) return;
      if (/^tel:/.test(el.getAttribute("href") || "")) return send("call");
      if (/^sms:/.test(el.getAttribute("href") || "")) return send("text-us");
      for (const [sel, key] of Object.entries(map)) if (el.matches(sel)) return send(key);
    }, true);
  }
  /* ----- Fleet calendar: how many of each vehicle are reserved on each day -----
     settings.fleet = { "compacts & sedans": 3, ... } (how many the store owns, by vehicle name).
     A Reserved request holds one vehicle from its pick-up day up to (not including) its return day. */
  // Vehicle names match loosely, so "Adventure Vehicles" on one page and "Adventure Vehicle" on another
  // are the same group: case, extra spaces, "&" vs "and" and a plural "s" are ignored.
  const fleetKey = s => String(s || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9-]+/g, " ").trim().split(" ").filter(Boolean)
    .map(w => w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w).join(" ");
  // Counts saved before the looser matching used the old keys; read them the new way.
  const fleetOf = st => Object.fromEntries(Object.entries((st && st.fleet) || {}).map(([k, v]) => [fleetKey(k), v]));
  const resItemOf = r => String((r && r.resItem) || (((r && r.options) || [])[0] || {}).itemName || "");
  // (today: a reservation past its return date that isn't marked Completed is still out, so it
  // keeps its vehicle through today.)
  function resDays(r, today) {
    if (!r || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.pickUpDate || ""))) return [];
    let end = r.returnDate && r.returnDate > r.pickUpDate ? r.returnDate : addDaysIso(r.pickUpDate, 1); const out = [];
    if (today && r.returnDate && end <= today && r.pickUpDate <= today) end = addDaysIso(today, 1);
    for (let d = r.pickUpDate; d < end && out.length < 120; d = addDaysIso(d, 1)) out.push(d);
    return out;
  }
  // { "compacts & sedans": { "2026-12-28": [request, ...] } } for the days from `from` (YYYY-MM-DD).
  // holds: vehicles blocked out by hand in the Calendar (booked in another system, in the shop...):
  // [{ name, n, from, to, note }], out from `from` up to (not including) `to`.
  /* Models in each vehicle group (Staff → Fleet → "How many you own"): settings.models =
     { "<group fleetKey>": [{ name: "Highlander", n: 3, seats: 8, drive: "AWD", fuel: "Hybrid", note: "" }] }. */
  const modelKey = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  // The free shuttle is a courtesy (owner): pickup depends on a driver being free and can take a while.
  const shuttleNote = (miles, lang) => lang === "es"
    ? `Transporte de cortesía gratis dentro de ${miles} millas. Como es un servicio de cortesía, la recogida depende de que haya un conductor disponible y puede tardar, así que llame con anticipación y considere tiempo extra.`
    : `Free courtesy shuttle within ${miles} miles. Because it's a courtesy service, pickup depends on driver availability and can take a while, so call ahead and plan extra time.`;
  // "Reservation only" pages (Staff → Partners → a page): no prices shown, customers just reserve a vehicle.
  const reserveOnly = (site, slug) => { const p = slug ? partnerOf(site, slug) : null, c = p && (p.kind === "location" ? p.category : p); return !!(c && c.reserveOnly); };
  // Usual specs for Toyota models (used until the owner fills in their own in Staff).
  const MODEL_SPECS = { corolla: { seats: 5, drive: "FWD", fuel: "Gas" }, camry: { seats: 5, drive: "FWD", fuel: "Hybrid" }, prius: { seats: 5, drive: "FWD", fuel: "Hybrid" },
    "corolla cross": { seats: 5, drive: "AWD", fuel: "Gas" }, rav4: { seats: 5, drive: "AWD", fuel: "Gas" }, "c-hr": { seats: 5, drive: "FWD", fuel: "Gas" }, bz4x: { seats: 5, drive: "AWD", fuel: "Electric" },
    tacoma: { seats: 5, drive: "4x4", fuel: "Gas" }, "4runner": { seats: 5, drive: "4x4", fuel: "Gas" }, highlander: { seats: 8, drive: "AWD", fuel: "Gas" }, "grand highlander": { seats: 8, drive: "AWD", fuel: "Gas" },
    sienna: { seats: 8, drive: "AWD", fuel: "Hybrid" }, sequoia: { seats: 7, drive: "4x4", fuel: "Hybrid" }, tundra: { seats: 5, drive: "4x4", fuel: "Gas" } };
  // A group's models: the ones saved in Staff, or else the models named on the price list
  // ("Highlander, Sienna") with the usual specs and no count yet.
  const modelsOf = (st, groupName, detail) => {
    const saved = ((st && st.models) || {})[fleetKey(groupName)]; if (saved && saved.length) return saved;
    const it = detail !== undefined ? { detail } : allItems({ sections: (st && st._sections) || [] }).find(x => x.item.name === groupName);
    const text = it ? (it.detail !== undefined ? it.detail : it.item.detail) : "";
    return String(text || "").split(/,|\/|&| and /i).map(w => w.trim()).filter(w => MODEL_SPECS[w.toLowerCase()]).map(name => Object.assign({ name, n: 0 }, MODEL_SPECS[name.toLowerCase()]));
  };
  // Which model a reservation or block-out holds ("" = not chosen: it counts against the group only).
  const modelOfUse = (x, list) => { const m = modelKey(x.hold ? x.model : (x.resModel || (((x.options || [])[0] || {}).model) || "")); if (!m) return ""; const byLen = [...list].sort((a, b) => modelKey(b.name).length - modelKey(a.name).length); const hit = list.find(e => modelKey(e.name) === m) || byLen.find(e => m.includes(modelKey(e.name))); return hit ? hit.name : ""; };
  /* Cars left of each model, per day: the model's own count minus what's booked for that model, but
     never more than the whole group has left. Only days with fewer than all of them free are listed. */
  function modelLeft(requests, st, from, days, today = storeNow().iso) {
    const fleet = fleetOf(st), marks = marksOf(st), use = fleetUse(requests, from, days, today, st && st.fleetHolds), out = {};
    for (const [group, list] of Object.entries((st && st.models) || {})) {
      if (!Array.isArray(list) || !list.length) continue;
      const own = Number(fleet[group]) || list.reduce((s, m) => s + (Number(m.n) || 0), 0), row = {};
      for (let i = 0, d = from; i < days; i++, d = addDaysIso(d, 1)) {
        const booked = (use[group] || {})[d] || [], mark = (marks[group] || {})[d];
        const groupLeft = mark === "full" ? 0 : mark === "last" ? 1 : Math.max(0, own - booked.length);
        for (const m of list) {
          const n = Number(m.n) || 0; if (!n) continue;
          const left = Math.max(0, Math.min(n - booked.filter(x => modelOfUse(x, list) === m.name).length, groupLeft));
          if (left < n) ((row[m.name] = row[m.name] || {})[d] = left);
        }
      }
      if (Object.keys(row).length) out[group] = row;
    }
    return out;
  }
  // How many of a model are free for a whole rental (the fewest on any of its days).
  function modelFree(st, groupName, model, start, nDays) {
    const m = modelsOf(st, groupName).find(e => e.name === model); if (!m || !(Number(m.n) > 0)) return null;
    const row = (((st && st.modelLeft) || {})[fleetKey(groupName)] || {})[model] || {};
    let left = Number(m.n); for (let i = 0, d = start; i < Math.max(1, nDays); i++, d = addDaysIso(d, 1)) if (d in row) left = Math.min(left, row[d]);
    return left;
  }
  function fleetUse(requests, from, days, today = storeNow().iso, holds = []) {
    const to = addDaysIso(from, days), use = {};
    const add = (name, d, x) => ((use[name] = use[name] || {})[d] = use[name][d] || []).push(x);
    for (const r of requests || []) {
      if (stageOf(r) !== "reserved") continue;
      const name = fleetKey(resItemOf(r)); if (!name) continue;
      for (const d of resDays(r, today)) if (d >= from && d < to) add(name, d, r);
    }
    for (const h of holds || []) {
      const name = fleetKey(h.name), n = Math.max(1, Math.min(999, Math.round(Number(h.n) || 1)));
      if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(String(h.from || ""))) continue;
      const end = h.to && h.to > h.from ? h.to : addDaysIso(h.from, 1);
      for (let d = h.from > from ? h.from : from, i = 0; d < end && d < to && i < 400; d = addDaysIso(d, 1), i++) for (let k = 0; k < n; k++) add(name, d, { hold: true, name: h.note || "Blocked out", id: h.id, model: h.model || "" });
    }
    return use;
  }
  // Days each counted vehicle is fully reserved: { "compacts & sedans": ["2026-12-28", ...] }.
  function fullDates(requests, st, from, days) { return availability(requests, st, from, days).full; }
  // For the website: { full: { name: [dates] }, last: { name: [dates with one left] } }. Dates only.
  // Days set by hand in Staff → Calendar: { vehicle key: { "2026-12-24": "open" | "last" | "full" } }.
  // A day set by hand wins over the count.
  function marksOf(st) {
    const out = {};
    for (const [k, byDay] of Object.entries((st && st.dayMarks) || {})) {
      const key = fleetKey(k); out[key] = Object.assign(out[key] || {}, byDay || {});
    }
    return out;
  }
  // What the website shows for one vehicle on one day, from the counts and the days set by hand:
  // "open", "last", "full", or "" when that vehicle isn't tracked at all.
  function webDay(own, used, mark) {
    if (mark) return mark;
    if (!own) return "";
    return used >= own ? "full" : own > 1 && used === own - 1 ? "last" : "open";
  }
  function availability(requests, st, from, days) {
    const fleet = fleetOf(st), marks = marksOf(st), full = {}, last = {}, to = addDaysIso(from, days);
    const use = fleetUse(requests, from, days, undefined, st && st.fleetHolds);
    const names = new Set([...Object.keys(fleet).filter(k => Number(fleet[k]) > 0), ...Object.keys(marks).filter(k => Object.keys(marks[k]).length)]);
    for (const name of names) {
      const own = Number(fleet[name]) || 0, byDay = use[name] || {}, m = marks[name] || {};
      const dates = new Set([...Object.keys(byDay), ...Object.keys(m)].filter(d => d >= from && d < to));
      const f = [], l = [];
      for (const d of [...dates].sort()) { const s = webDay(own, (byDay[d] || []).length, m[d]); if (s === "full") f.push(d); else if (s === "last") l.push(d); }
      if (f.length) full[name] = f;
      if (l.length) last[name] = l;
    }
    return { full, last, tracked: [...names] };
  }
  // The website's view of one vehicle on one day: "full", "last", "open", or "" when it isn't counted.
  function dayStatus(st, item, d) {
    const k = fleetKey(item && item.name);
    if (!(Number(fleetOf(st)[k]) > 0) && !(st.trackedFleet || []).includes(k)) return "";
    return (((st.fullDates || {})[k]) || []).includes(d) ? "full" : (((st.lastDates || {})[k]) || []).includes(d) ? "last" : "open";
  }
  // Is this vehicle fully reserved on any day from start up to end (visitor estimate, by date)?
  function fullFor(st, item, start, end) {
    const full = ((st && st.fullDates) || {})[fleetKey(item && item.name)];
    if (!full || !start) return "";
    const stop = end && end > start ? end : addDaysIso(start, 1);
    for (let d = start; d < stop; d = addDaysIso(d, 1)) if (full.includes(d)) return d;
    return "";
  }

  /* ----- Opening hours and closed days (the store's own time zone) ----- */
  const STORE_TZ = "America/Denver";
  function hoursSpec(st) {
    const DAY = { m: "Mo", mo: "Mo", mon: "Mo", monday: "Mo", t: "Tu", tu: "Tu", tue: "Tu", tues: "Tu", tuesday: "Tu", w: "We", we: "We", wed: "We", wednesday: "We", th: "Th", thu: "Th", thur: "Th", thurs: "Th", thursday: "Th", f: "Fr", fr: "Fr", fri: "Fr", friday: "Fr", sa: "Sa", sat: "Sa", saturday: "Sa", su: "Su", sun: "Su", sunday: "Su" };
    const t24 = (h, mi, ap) => { h = Number(h) % 12 + (/p/i.test(ap) ? 12 : 0); return `${String(h).padStart(2, "0")}:${mi ? mi.slice(1) : "00"}`; };
    const out = [];
    for (const part of String(st.hours || "").split(/\||\n|;/)) {
      if (/closed/i.test(part)) continue;
      const tm = part.match(/(\d{1,2})(:\d\d)?\s*(am|pm)\s*(?:to|-|–)\s*(\d{1,2})(:\d\d)?\s*(am|pm)/i);
      const dm = part.slice(0, tm ? tm.index : 0).toLowerCase().match(/([a-z]+)\s*(?:-|–|to)\s*([a-z]+)|([a-z]+)/);
      if (!tm || !dm) continue;
      const days = dm[3] ? DAY[dm[3]] : DAY[dm[1]] && DAY[dm[2]] ? `${DAY[dm[1]]}-${DAY[dm[2]]}` : null;
      if (days) out.push(`${days} ${t24(tm[1], tm[2], tm[3])}-${t24(tm[4], tm[5], tm[6])}`);
    }
    return out;
  }

  const DOW = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  // Hours for a weekday (0 = Sunday): { open: "07:00", close: "18:00" }, or null when closed.
  function dayHours(st, dow) {
    for (const h of hoursSpec(st)) {
      const m = /^(\w\w)(?:-(\w\w))? (\d\d:\d\d)-(\d\d:\d\d)$/.exec(h); if (!m) continue;
      const a = DOW.indexOf(m[1]), b = m[2] ? DOW.indexOf(m[2]) : a;
      if (a <= b ? dow >= a && dow <= b : dow >= a || dow <= b) return { open: m[3], close: m[4] };
    }
    return null;
  }
  // Closed dates from Business info: one per line, "2026-12-24 Christmas Eve" or "12-25 Christmas" (every year).
  // A line with hours is a short day instead of a closed one: "12-24 7 am to 2 pm Christmas Eve".
  const t24 = (h, m, ap) => { h = Number(h) % 12 + (/p/i.test(ap) ? 12 : 0); return `${String(h).padStart(2, "0")}:${m ? m.slice(1) : "00"}`; };
  const closedDatesOf = st => String(st.closedDates || "").split("\n").map(l => l.trim()).filter(Boolean)
    .map(l => {
      const m = /^(\d{4}-)?(\d{2}-\d{2})\b\s*(.*)$/.exec(l); if (!m) return null;
      const tm = /^(\d{1,2})(:\d\d)?\s*(am|pm)\s*(?:to|-|–)\s*(\d{1,2})(:\d\d)?\s*(am|pm)\s*[,:–-]?\s*/i.exec(m[3]);
      return { date: (m[1] || "") + m[2], yearly: !m[1], name: (tm ? m[3].slice(tm[0].length) : m[3]).trim(), hours: tm ? { open: t24(tm[1], tm[2], tm[3]), close: t24(tm[4], tm[5], tm[6]) } : null };
    }).filter(Boolean);
  const specialOn = (st, iso) => closedDatesOf(st).find(x => x.yearly ? iso.slice(5) === x.date : iso === x.date);
  // Hours on a date (YYYY-MM-DD): a short day from Closed dates, else the regular hours; null when closed.
  function dateHours(st, iso) {
    const c = specialOn(st, iso); if (c) return c.hours;
    return closedOn(st, iso) ? null : dayHours(st, parseDate(iso).getUTCDay());
  }
  // Is the store closed all day on this date (YYYY-MM-DD)? Returns why ("Sundays", "Christmas"), or "".
  function closedOn(st, iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return "";
    const c = specialOn(st, iso);
    if (c) return c.hours ? "" : c.name || niceDate(iso);
    if (!hoursSpec(st).length) return ""; // no hours set: don't guess
    const dow = parseDate(iso).getUTCDay();
    return dayHours(st, dow) ? "" : ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"][dow];
  }
  // The store's date and minutes right now, in its own time zone (visitors may be anywhere).
  function storeNow(d = new Date()) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: STORE_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
    return { iso: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) % 24 * 60 + Number(p.minute) };
  }
  const clock = hm => { const [h, m] = hm.split(":").map(Number); return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""} ${h < 12 ? "am" : "pm"}`; };
  // Open right now? If not, when it next opens: { open: false, when: "8 am on Saturday" }.
  function openNow(st, d = new Date()) {
    if (!hoursSpec(st).length) return { open: true };
    const now = storeNow(d);
    for (let i = 0; i < 14; i++) {
      const iso = addDaysIso(now.iso, i), h = dateHours(st, iso);
      if (!h) continue;
      const [oh, om] = h.open.split(":").map(Number), [ch, cm] = h.close.split(":").map(Number);
      if (i === 0 && now.mins >= oh * 60 + om && now.mins < ch * 60 + cm) return { open: true };
      if (i === 0 && now.mins >= ch * 60 + cm) continue;
      const dow = parseDate(iso).getUTCDay();
      const day = i === 0 ? "today" : i === 1 ? "tomorrow" : `on ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][dow]}`;
      const dayEs = i === 0 ? "hoy" : i === 1 ? "mañana" : `el ${["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][dow]}`;
      return { open: false, when: `${clock(h.open)} ${day}`, whenEs: `${dayEs} a las ${clock(h.open)}` };
    }
    return { open: false, when: "" };
  }

  /* The visitor page's Questions section, built from Business info (also given to Google as FAQ
     data, see src/seo.js). Answers are a sentence, a list of sentences, or a list of {b, t}. */
  function faqItems(st) {
    const qa = [], rules = termLines(st), rule = re => rules.find(x => re.test(x));
    const needs = needCards(st);
    if (needs.length) qa.push(["What do I need to rent?", needs.map(n => ({ b: n.title, t: n.text }))]);
    const age = rule(/\b\d{2} or older\b/i); if (age) qa.push(["How old do I have to be?", age]);
    const dep = rule(/deposit|\bhold\b/i); if (dep) qa.push(["Is there a deposit or hold?", dep]);
    const usa = rule(/United States/i); if (usa) qa.push(["Where can I drive it?", usa]);
    const tel = st.phone || st.directPhone;
    if (tel) qa.push(["How do I book?", `Price a vehicle on this page and send a request, or call us at ${tel}. We'll call you to confirm the vehicle and dates.`]);
    if (hasFees(st)) {
      // Only list the fees that are switched on (a fee set to 0 in Business info isn't mentioned).
      const inc = [Number(st.dailyRentalFee) ? `the Colorado daily rental fee (${fmt(Number(st.dailyRentalFee))} a day)` : "", Number(st.dealerFeeRate) ? `a ${Number(st.dealerFeeRate)}% rental service fee` : "", Number(st.taxRate) ? `${Number(st.taxRate)}% tax` : "", Number(st.servicesFeeRate) ? `the ${Number(st.servicesFeeRate)}% connected services fee` : "", ...customFeesOf(st).filter(f => f.auto).map(f => `the ${f.name.toLowerCase()}`)].filter(Boolean);
      const list = inc.length > 1 ? `${inc.slice(0, -1).join(", ")} and ${inc[inc.length - 1]}` : inc[0];
      qa.push(["What's included in the price?", `Every estimate includes ${list}. Fuel, tolls, tickets and cleaning are extra only if they apply.`]);
    }
    const disc = Number(st.weeklyDiscount) || 0;
    qa.push(["How do weekly and longer rentals work?", `A 7-day rental gets the weekly rate${disc ? ` (${disc}% off seven daily charges unless a special weekly price is listed)` : ""}. Longer rentals pay the weekly rate for each full week and the daily rate for extra days, never more than one more week. Rentals are shorter than 30 days.`]);
    const fuel = Number(st.fuelPerGallon);
    if (fuel) qa.push(["Is there a fuel charge?", `Only if the vehicle comes back with less fuel than it left with. We refill it at ${fmt(fuel)} per gallon.`]);
    if (st.shuttleOn !== false && /^https:\/\//.test(st.shuttleUrl || "")) qa.push(["Can you pick me up?", `Yes. Our free courtesy shuttle can bring you to pick up your rental${Number(st.shuttleMiles) ? ` if you're within ${Number(st.shuttleMiles)} miles` : ""}. Because it's a courtesy, pickup depends on driver availability and can take a while, so plan extra time.`, { href: st.shuttleUrl, label: "Request a free shuttle" }]);
    if (st.roadsidePhone) qa.push(["What if I break down?", `Call Toyota 24-hour roadside assistance at ${st.roadsidePhone}. Towing is covered up to 25 miles.`]);
    if (rules.length) qa.push(["All rental rules", rules]);
    return qa;
  }
  /* Visit steps for the "where do people drop off?" report: each step is sent once per visit. */
  function trackStep(page, name) {
    if (typeof document === "undefined" || /[?&]preview=1/.test(location.search)) return;
    try { const k = `rt_step_${page}_${name}`; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { return; }
    try {
      const body = new Blob([JSON.stringify({ page, step: name, v: visitId(page) || undefined })], { type: "application/json" });
      if (!(navigator.sendBeacon && navigator.sendBeacon("/api/usage/step", body))) fetch("/api/usage/step", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    } catch {}
  }
  const api = { shuttleNote, reserveOnly, MODEL_SPECS, modelKey, modelsOf, modelLeft, modelFree, timeName, timeSlots, whenOf, HEARD, heardLabel, surgeOf, surgePct, busyShare, promoForAll, daysStart, seasonOn, priceNoticeOf, dealerUrlOf, DEALER_URL, groupsOf, groupDisc, promosFit, promoApplies, promosOf, promoState, promoDaily, promoDeal, promoEnds, promosOn, promoFor, freeToday, stampOf, bannerLinkOf, bannerHtml, eventOf, dateHours, marksOf, webDay, ratesTitle, fleetOf, availability, dayStatus, fleetKey, resItemOf, resDays, fleetUse, fullDates, fullFor, hoursSpec, dayHours, closedDatesOf, closedOn, storeNow, openNow, STORE_TZ, bgUrl, faqItems, trackStep, trackVisit, arrivalTags, marketingTag, bookedUntil, seasonsOf, upcomingSeasons, localToday, addDaysIso, LOST_REASONS, reviewsOf, earlierRequests, isBookedUp, bannerOf, buildText, SMS_MAX, DEPOSIT, payNote, fasterPickup, trackTaps, FEE_KINDS, customFeesOf, feeAmount, feeLabel, DESK_WORDS, DESK_GROUPS, DEFAULT_KIOSK, kioskOf, servicePageOf, STAGES, STAGE_NAMES, groupOf, refOf, stageOf, reached, requestRef, partnerReport, RIVALS, round2, fmt, plural, lenName, esc, settingsOf, rates, priceFor, allItems, findItem, partnerOf, sourceLabel, pageContent, categoryContent, photoUrl, itemPhoto, PHOTO_LIBRARY, DEFAULT_DESIGN, ACCENTS, designOf, PAGE_CONTENT, pageSections, allSections, pageView, staffView,parseDate, isoDate, niceDate, daysBetween, cleanDays, COMPARE, optionLabel, howItWorks, buildEmail, hoursLines, needCards, termLines, totalNote, hasFees, feesFor, MAX_DAYS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Rates = api;
})(typeof window !== "undefined" ? window : globalThis);
