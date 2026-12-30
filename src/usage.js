// Anonymous usage counts for the weekly website review.
// Counts page views per day, per page and per device type, and what each visit looked at and pressed
// (under a random number the browser forgets when the tab closes, kept 90 days in visits.json).
// Nothing says who the visitor is: no IP address, no cookie, no name, no link to a request. Bots, link previews and automated browsers are not counted.
// The summary (with request totals, also without customer details) is only given out with the
// report key, which the server makes on first start and admins can see in staff → Server.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const KEEP_DAYS = 400;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|node-fetch|axios|go-http|java\/|facebookexternalhit|whatsapp|embedly|skype|discord|telegram/i;

module.exports = function usage(dataDir, Rates) {
  const file = path.join(dataDir, "usage.json");
  const keyFile = path.join(dataDir, "report-key.txt");
  let data = { days: {} };
  try { data = JSON.parse(fs.readFileSync(file, "utf8")); if (!data.days) data = { days: {} }; } catch {}
  let dirty = false;
  const visitFile = path.join(dataDir, "visits.json"), VISIT_DAYS = 90, VISITS_A_DAY = 3000, STEPS_EACH = 80;
  let visits = new Map(), visitsDirty = false;
  try { for (const v of JSON.parse(fs.readFileSync(visitFile, "utf8")).visits || []) if (v && v.id) visits.set(v.id, v); } catch {}

  // Day in the server's own time zone (the dealership's PC), as YYYY-MM-DD.
  const dayOf = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

  function saveVisits() {
    if (!visitsDirty) return;
    visitsDirty = false;
    const cut = new Date(Date.now() - VISIT_DAYS * 86400e3).toISOString();
    for (const [id, v] of visits) if (v.at < cut) visits.delete(id);
    try { const tmp = visitFile + ".tmp"; fs.writeFileSync(tmp, JSON.stringify({ visits: [...visits.values()] })); fs.renameSync(tmp, visitFile); }
    catch (e) { visitsDirty = true; console.error("Could not save visits:", e.message); }
  }
  function save() {
    saveVisits();
    if (!dirty) return;
    dirty = false;
    const keys = Object.keys(data.days).sort();
    while (keys.length > KEEP_DAYS) delete data.days[keys.shift()];
    try { const tmp = file + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(data)); fs.renameSync(tmp, file); }
    catch (e) { dirty = true; console.error("Could not save usage counts:", e.message); }
  }
  setInterval(save, 60 * 1000).unref();
  process.on("exit", save);
  // Save before a normal stop too (Ctrl+C, closing the window, or a stop signal).
  for (const sig of ["SIGTERM", "SIGINT", "SIGBREAK", "SIGHUP"]) {
    try { process.once(sig, () => { save(); process.exit(0); }); } catch {}
  }

  // Where a visit came from, from the link tag (?src=) or the address of the site that sent them.
  // Only a label is kept (like "Google search"), never the full address. Moving between pages of
  // this site isn't a new arrival, so it returns null.
  const TAGS = { qr: "QR code (brochure or sign)", gbp: "Google Business Profile", email: "Email link", text: "Text message link", facebook: "Facebook", instagram: "Instagram", flyer: "Flyer" };
  function sourceOf(req, src, ownHost) {
    const tag = String(src || "").toLowerCase();
    if (tag) return TAGS[tag] || "Other tagged link";
    let host = "";
    try { host = new URL(String(req.headers.referer || "")).hostname.toLowerCase().replace(/^www\./, ""); } catch {}
    const ref = String(req.headers.referer || "").toLowerCase();
    if (!host) return ref.startsWith("android-app://") ? (/googlequicksearchbox/.test(ref) ? "Google search" : /facebook|instagram/.test(ref) ? "Facebook or Instagram" : "An app") : "Direct (typed, bookmark or app)";
    if (ownHost && host === String(ownHost).toLowerCase().replace(/^www\./, "").replace(/:\d+$/, "")) return null;
    if (/(^|\.)google\.[a-z.]+$/.test(host)) return /^maps\.google\./.test(host) || /\/maps/.test(ref) ? "Google Maps" : "Google search";
    if (/(^|\.)(bing\.com|duckduckgo\.com|yahoo\.com|search\.brave\.com|ecosia\.org)$/.test(host)) return "Other search engines";
    if (/(^|\.)(facebook\.com|fb\.com|instagram\.com)$/.test(host)) return "Facebook or Instagram";
    if (/(^|\.)(yelp\.com|tripadvisor\.com)$/.test(host)) return "Yelp or TripAdvisor";
    if (/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|copilot\.microsoft\.com|gemini\.google\.com)$/.test(host)) return "AI assistants";
    return "Other website: " + host.slice(0, 60);
  }

  // kind: "page" (visitor page), "kiosk" or "brochure"; slug: partner link or "" for main.
  // opt.staff: a browser that has logged into the staff side (not counted, except on the kiosk).
  function view(req, kind, slug, opt = {}) {
    const ua = String(req.headers["user-agent"] || "");
    if (!ua || BOT.test(ua)) return;
    if (req.headers.purpose === "prefetch" || req.headers["sec-purpose"]) return;
    if (opt.staff && kind !== "kiosk") return;
    const day = dayOf(Date.now());
    const d = data.days[day] || (data.days[day] = { pages: {}, devices: {} });
    const page = `${kind}:${slug || "main"}`;
    d.pages[page] = (d.pages[page] || 0) + 1;
    if (kind === "page") {
      const src = sourceOf(req, opt.src, opt.host);
      if (src) {
        d.sources = d.sources || {};
        // At most 40 different labels a day, so odd websites can't fill the file.
        if (d.sources[src] || Object.keys(d.sources).length < 40) d.sources[src] = (d.sources[src] || 0) + 1;
      }
    }
    const device = /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "phone" : "computer";
    d.devices[device] = (d.devices[device] || 0) + 1;
    dirty = true;
  }

  // One visit from start to finish: { v: its random number, what: "view" | "tap" | "step" | "left", ... }.
  // The website only (a kiosk is one tablet for everybody). Starts with a page view.
  function visit(req, b, what, name, page, opt = {}) {
    const ua = String(req.headers["user-agent"] || "");
    if (!ua || BOT.test(ua) || opt.staff || !/^[a-f0-9]{16}$/.test(String(b.v || "")) || !/^page:[a-z0-9-]{1,40}$/.test(page)) return false;
    const now = new Date().toISOString(); let v = visits.get(b.v);
    if (!v) {
      if (what !== "view") return false;
      const day = dayOf(now); let n = 0; for (const x of visits.values()) if (dayOf(x.at) === day) n++;
      if (n >= VISITS_A_DAY) return false;
      const ref = /^[a-z0-9.-]{1,100}$/i.test(String(b.ref || "")) ? `https://${b.ref}/` : "";
      v = { id: b.v, at: now, last: now, source: sourceOf({ headers: { referer: ref } }, b.src, opt.host) || "Direct (typed, bookmark or app)", device: /iPad|Tablet/i.test(ua) ? "tablet" : /Mobi|Android|iPhone/i.test(ua) ? "phone" : "computer", lang: b.lang === "es" ? "es" : "en", steps: [] };
      // Store only public creative labels, never a visitor/customer identifier from a link.
      const campaign = Rates.marketingTag(b.campaign), post = Rates.marketingTag(b.post);
      if (campaign) v.campaign = campaign;
      if (post) v.post = post;
      visits.set(b.v, v);
    }
    v.last = now;
    // [seconds since the visit began, what, name, page]
    if (what !== "left" && v.steps.length < STEPS_EACH) v.steps.push([Math.round((new Date(now) - new Date(v.at)) / 1000), what, name, page]);
    visitsDirty = true;
    return true;
  }

  // Taps on buttons that matter (Call, Start your rental, compare...), per page. Same privacy rules.
  const TAP_KEYS = new Set(["call", "start", "email", "callback", "vehicles", "compare", "directions", "brochure", "price", "question", "brochure-qr", "spanish", "print", "share", "text", "qr", "lookup", "all-prices", "starter", "text-us"]);
  function tap(req, page, key, opt = {}) {
    const ua = String(req.headers["user-agent"] || "");
    if (!ua || BOT.test(ua) || !TAP_KEYS.has(key) || !/^(page|kiosk|brochure):[a-z0-9-]{1,40}$/.test(page)) return false;
    if (opt.staff && !page.startsWith("kiosk:")) return true; // staff testing the site: not counted
    const day = dayOf(Date.now());
    const d = data.days[day] || (data.days[day] = { pages: {}, devices: {} });
    d.taps = d.taps || {};
    const k = `${page}|${key}`;
    d.taps[k] = (d.taps[k] || 0) + 1;
    dirty = true;
    return true;
  }

  /* Visit steps ("where do people drop off?"): each visit counts each step once at most (the browser
     remembers which steps it already sent for this visit). Counts only, same privacy rules. */
  const STEPS = ["landed", "prices", "priced", "form", "sent", "contact"];
  function step(req, page, name, opt = {}) {
    const ua = String(req.headers["user-agent"] || "");
    if (!ua || BOT.test(ua) || !STEPS.includes(name) || !/^page:[a-z0-9-]{1,40}$/.test(page)) return false;
    if (opt.staff) return true;
    const d = data.days[dayOf(Date.now())] || (data.days[dayOf(Date.now())] = { pages: {}, devices: {} });
    d.steps = d.steps || {};
    const k = `${page}|${name}`;
    d.steps[k] = (d.steps[k] || 0) + 1;
    dirty = true;
    return true;
  }

  /* ----- report key ----- */
  function key() {
    try { const k = fs.readFileSync(keyFile, "utf8").trim(); if (k.length >= 24) return k; } catch {}
    return newKey();
  }
  function newKey() {
    const k = crypto.randomBytes(24).toString("base64url");
    fs.writeFileSync(keyFile, k + "\n", { mode: 0o600 });
    return k;
  }
  function keyOk(given) {
    // Accept the key alone or after "Token " / "Bearer " (how some key forms send it).
    const a = Buffer.from(String(given || "").trim().replace(/^(token|bearer)\s+/i, "")), b = Buffer.from(key());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  /* ----- summary for the weekly review ----- */
  function summary(site, requests, days) {
    days = Math.min(120, Math.max(1, Math.round(Number(days) || 7)));
    const end = new Date(); end.setHours(0, 0, 0, 0);
    const list = [];
    for (let i = days - 1; i >= 0; i--) list.push(dayOf(end.getTime() - i * 86400000 + 12 * 3600000));
    const from = list[0], to = list[list.length - 1];
    const nameOf = slug => slug === "main" ? "Main visitor page" : (Rates.sourceLabel(site, slug) || slug);
    const KIND = { page: "Website page", kiosk: "Kiosk", brochure: "Brochure" };

    const byPage = {}, devices = {}, byDay = [], sources = {};
    for (const day of list) {
      const d = data.days[day] || { pages: {}, devices: {} };
      for (const [k, v] of Object.entries(d.sources || {})) sources[k] = (sources[k] || 0) + v;
      let n = 0;
      for (const [k, v] of Object.entries(d.pages)) { byPage[k] = (byPage[k] || 0) + v; n += v; }
      for (const [k, v] of Object.entries(d.devices)) devices[k] = (devices[k] || 0) + v;
      byDay.push({ date: day, views: n, requests: 0 });
    }

    // Requests in the same days. Counts only: no names, phone numbers, emails or messages.
    const inRange = requests.filter(r => { const d = dayOf(r.createdAt); return d >= from && d <= to; });
    const count = (arr, fn) => arr.reduce((m, r) => { const k = fn(r); if (k != null && k !== "") m[k] = (m[k] || 0) + 1; return m; }, {});
    for (const r of inRange) { const row = byDay.find(x => x.date === dayOf(r.createdAt)); if (row) row.requests++; }
    const reqBySource = count(inRange, r => r.source || "main");

    const pages = Object.entries(byPage).map(([k, views]) => {
      const [kind, slug] = k.split(":");
      // The dealership kiosk (/desk) sends service rentals under the service price page.
      const svc = Rates.servicePageOf(site);
      const fromHere = r => kind === "kiosk" ? r.origin === "desk" && (slug === "main" ? !r.source || r.source === svc && r.reason === "service" : r.source === slug)
        : kind === "page" ? r.origin !== "desk" && r.origin !== "staff" && (r.source || "main") === slug : false;
      const requestsFromHere = inRange.filter(fromHere).length;
      return { page: `${KIND[kind] || kind}: ${kind === "kiosk" && slug === "main" ? "Dealership counter" : nameOf(slug)}`, kind, link: kind === "page" ? `/${slug === "main" ? "" : slug}` : `/${slug === "main" ? "" : slug + "/"}${kind === "kiosk" ? "desk" : "brochure"}`, views, requests: requestsFromHere };
    }).sort((a, b) => b.views - a.views);

    const desk = inRange.filter(r => r.origin === "desk");
    // Button taps, per page and button.
    const tapCount = {};
    for (const day of list) for (const [k, n] of Object.entries((data.days[day] || {}).taps || {})) tapCount[k] = (tapCount[k] || 0) + n;
    const taps = Object.entries(tapCount).map(([k, n]) => {
      const [pg, key] = k.split("|"), [kind, slug] = pg.split(":");
      return { page: `${KIND[kind] || kind}: ${kind === "kiosk" && slug === "main" ? "Dealership counter" : nameOf(slug)}`, button: key, taps: n };
    }).sort((a, b) => b.taps - a.taps);
    const stepCount = Object.fromEntries(STEPS.map(s => [s, 0])); let stepDays = 0;
    for (const day of list) { const st = (data.days[day] || {}).steps; if (st) stepDays++; for (const [k, n] of Object.entries(st || {})) { const s = k.split("|")[1]; if (s in stepCount) stepCount[s] += n; } }
    // Campaign results use the first page of each anonymous visit. A sent step means the
    // request form reported success, not a confirmed rental. Never join visits to customer records.
    const marketing = new Map();
    const visitCutoff = new Date(Date.now() - VISIT_DAYS * 86400e3).toISOString();
    for (const visit of visits.values()) {
      if (visit.at < visitCutoff || dayOf(visit.at) < from || dayOf(visit.at) > to) continue;
      const campaign = Rates.marketingTag(visit.campaign), post = Rates.marketingTag(visit.post);
      if (!campaign && !post) continue;
      const source = visit.source || "Unknown", key = JSON.stringify([source, campaign, post]);
      if (!marketing.has(key)) marketing.set(key, { source, campaign, post, visits: 0, formsOpened: 0, requestsSent: 0, contactVisits: 0 });
      const row = marketing.get(key), steps = Array.isArray(visit.steps) ? visit.steps : [];
      const saw = name => steps.some(s => s[1] === "step" && s[2] === name);
      row.visits++;
      if (saw("form")) row.formsOpened++;
      if (saw("sent")) row.requestsSent++;
      if (saw("contact") || steps.some(s => s[1] === "tap" && s[2] === "call")) row.contactVisits++;
    }
    const marketingRows = [...marketing.values()].sort((a, b) => b.visits - a.visits || b.requestsSent - a.requestsSent || a.post.localeCompare(b.post));
    return {
      marketing: { note: "Anonymous first-arrival attribution, up to 90 days. Requests sent and contact taps are recorded visit actions, not confirmed rentals.", rows: marketingRows },
      funnel: { note: "Each visit counts once per step (counted from Dec 23, 2026).", days: stepDays, steps: stepCount },
      about: "Anonymous counts only. Page views skip bots, automated browsers and staff browsers (from Dec 22, 2026). Requests carry no customer details.",
      arrivals: { note: "Where website visits came from (counted from Dec 22, 2026). Moving between pages of the site isn't counted again.", total: Object.values(sources).reduce((s, n) => s + n, 0),
        list: Object.entries(sources).map(([source, visits]) => ({ source, visits })).sort((a, b) => b.visits - a.visits) },
      period: { from, to, days },
      views: { total: pages.reduce((s, p) => s + p.views, 0), devices, byDay, pages },
      taps: { total: taps.reduce((s, t) => s + t.taps, 0), calls: taps.filter(t => t.button === "call").reduce((s, t) => s + t.taps, 0), list: taps },
      requests: {
        total: inRange.length,
        from: { website: inRange.filter(r => !r.origin || r.origin === "web").length, kiosk: desk.length, loggedByStaff: inRange.filter(r => r.origin === "staff").length },
        bySource: Object.entries(reqBySource).map(([slug, n]) => ({ source: nameOf(slug), requests: n })).sort((a, b) => b.requests - a.requests),
        readyToRent: inRange.filter(r => r.ready).length,
        callMeBack: inRange.filter(r => r.callback).length,
        questionsOnly: inRange.filter(r => r.info).length,
        priceMatch: inRange.filter(r => r.match).length,
        shuttleWanted: inRange.filter(r => r.shuttle || r.ride === "shuttle").length,
        stageNow: count(inRange, r => Rates.STAGE_NAMES[Rates.stageOf(r)] || Rates.stageOf(r)),
        kiosk: { leisure: desk.filter(r => r.reason === "leisure").length, service: desk.filter(r => r.reason === "service").length, spanish: desk.filter(r => r.lang === "es").length },
        vehiclesAskedFor: count(inRange.flatMap(r => r.options || []), o => o.itemName),
      },
    };
  }

  return { view, tap, step, visit, summary, key, newKey, keyOk, save };
};
