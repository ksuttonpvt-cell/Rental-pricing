#!/usr/bin/env node
/*
 * Rental Rates website server. No outside packages needed (Node.js 18+).
 *   node server.js                 start the website
 *   node server.js add-user NAME   create or reset a staff login (asks for a password)
 */
"use strict";
const http = require("http");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");
const Rates = require("./public/shared.js");
const { createLogbook } = require("./src/logbook");
const { createUpdater, RESTART_CODE } = require("./src/updater");
const { createBackups } = require("./src/backup");

// Settings can live in a .env file next to this one (see .env.example).
const ENV_FILE = path.join(__dirname, ".env");
// The file always wins over settings handed down by start-rentals.bat's supervisor, which reads the
// file only once when it starts. It's read again whenever Lead alerts is opened or tested, so edits
// work without a restart. envInfo (names only, never values) is shown in Staff → Server → Lead alerts.
const envInfo = { file: ENV_FILE, found: false, keys: [], note: "", readAt: null };
function loadEnv() {
  envInfo.readAt = new Date().toISOString(); envInfo.note = "";
  if (!fs.existsSync(ENV_FILE)) {
    envInfo.found = false; envInfo.keys = [];
    const near = (() => { try { return fs.readdirSync(__dirname).filter(f => /^\.env|env\.txt$|^env$/i.test(f) && f !== ".env.example"); } catch { return []; } })();
    if (near.length) envInfo.note = `No file named exactly ".env" here, but found: ${near.join(", ")}`;
    return;
  }
  try {
    const buf = fs.readFileSync(ENV_FILE);
    // Notepad's "Unicode" is UTF-16; a byte-order mark can start any of them.
    let text = buf[0] === 0xFF && buf[1] === 0xFE ? buf.toString("utf16le") : buf[0] === 0xFE && buf[1] === 0xFF ? Buffer.from(buf.subarray(2)).swap16().toString("utf16le") : buf.toString("utf8");
    text = text.replace(/^\uFEFF/, "").replace(/\u0000/g, "");
    const util = require("util");
    const parsed = typeof util.parseEnv === "function" ? util.parseEnv(text) : Object.fromEntries(text.split(/\r?\n/)
      .map(l => /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean)
      .map(m => [m[1], m[2].replace(/^(["'])(.*)\1$/, "$2").replace(/\s+#.*$/, "")]));
    envInfo.found = true; envInfo.keys = [];
    for (const [k, v] of Object.entries(parsed)) {
      if (k === "RENTALS_SUPERVISED") continue;
      process.env[k] = String(v).replace(/\r$/, "").trim();
      envInfo.keys.push(process.env[k] ? k : `${k} (blank)`);
    }
  } catch (e) { envInfo.found = true; envInfo.note = "Couldn't read it: " + e.message; console.error("Could not read .env:", e.message); }
}
loadEnv();

const PORT = Number(process.env.PORT) || 3002;
const HOST = process.env.HOST || "0.0.0.0";
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const PUBLIC_DIR = path.join(__dirname, "public");
// Set TRUST_PROXY=1 when running behind Cloudflare Tunnel or another proxy.
const TRUST_PROXY = process.env.TRUST_PROXY === "1";
const SESSION_HOURS = Number(process.env.SESSION_HOURS) || 12;

const FILES = {
  site: path.join(DATA_DIR, "site.json"),
  users: path.join(DATA_DIR, "users.json"),
  requests: path.join(DATA_DIR, "requests.json"),
  pricechecks: path.join(DATA_DIR, "pricechecks.json"),
  sessions: path.join(DATA_DIR, "sessions.json"),
  signups: path.join(DATA_DIR, "partner-signups.json"), // businesses asking to become rental partners
};

/* ---------- storage ---------- */
fs.mkdirSync(DATA_DIR, { recursive: true });
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; }
}
let writing = Promise.resolve();
function writeJson(file, value) {
  if (file === FILES.users) setTimeout(() => { try { usersMtime = fs.statSync(FILES.users).mtimeMs; } catch {} }, 200);
  // queue writes and swap files atomically so a crash never leaves half a file
  writing = writing.then(async () => {
    const tmp = `${file}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(value, null, 2));
    // Windows can briefly lock a file (antivirus, backup tools), so retry the swap a few times.
    for (let i = 0; ; i++) {
      try { await fsp.rename(tmp, file); break; }
      catch (err) {
        if (i >= 9 || !["EPERM", "EBUSY", "EACCES"].includes(err.code)) throw err;
        await new Promise(r => setTimeout(r, 100 * (i + 1)));
      }
    }
  }).catch(err => { console.error("Could not save", file, err); throw err; });
  return writing;
}
if (!fs.existsSync(FILES.site)) {
  fs.writeFileSync(FILES.site, fs.readFileSync(path.join(__dirname, "default-site.json")));
}
const SUPERVISED = process.env.RENTALS_SUPERVISED === "1";
const STARTED_AT = new Date().toISOString();
// Recent log lines for the staff Server tab (the supervisor also saves them to data/logs).
const logbook = createLogbook({ max: 2000 });
if (!["add-user", "reset-two-step"].includes(process.argv[2])) logbook.captureConsole("site");
const backups = createBackups({ dataDir: DATA_DIR, log: (m, level) => level === "error" ? console.error(m) : level === "warn" ? console.warn(m) : console.log(m) });
const updater = createUpdater({ cwd: __dirname, enabled: SUPERVISED && process.env.AUTO_UPDATE !== "0" });
if (!SUPERVISED) updater.state.reason = updater.state.reason || "Started without start-rentals.bat, so it can't restart itself after an update.";

let site = readJson(FILES.site, null);
// If the prices have never been saved (still a starting copy), switch to the newest starting prices.
// Anything a staff member saved is never replaced.
{
  const fresh = readJson(path.join(__dirname, "default-site.json"), null);
  if (site && fresh && (site.version || 1) <= 1 && site.updatedAt !== fresh.updatedAt) {
    site = fresh;
    fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
    console.log("Prices had never been saved, so the newest starting prices were loaded.");
  }
}
// One time: 303-996-1680 is the rental direct line; the dealership's main number is (720) 907-0926.
if (site && site.settings && site.settings.directPhone === undefined && String(site.settings.phone || "").replace(/\D/g, "") === "3039961680") {
  site.settings.directPhone = "(303) 996-1680";
  site.settings.phone = "(720) 907-0926";
  fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
  console.log("Phone numbers updated: main (720) 907-0926, direct line (303) 996-1680.");
}
// One time: the body shop and repair shop partner rate went from $24.99 to $34.99 a day (matches the flyer).
{
  let changed = false;
  for (const p of (site && site.partners) || []) {
    if (!["body-shop", "repair-shop"].includes(p.slug)) continue;
    for (const sec of p.sections || []) for (const it of sec.items || []) if (Number(it.daily) === 24.99) { it.daily = 34.99; changed = true; }
  }
  if (changed) { fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2)); console.log("Body shop and repair shop rate updated to $34.99 a day."); }
}
// One time: give the partner pages that haven't been designed yet the same look as the body shop
// page (their own flyer photo as a faded page background, standard color, no price-list photos).
{
  const looks = { "repair-shop": "/img/shops.jpg", "hotels": "/img/hotels.jpg", "travel-agents": "/img/travel-agents.jpg" };
  let changed = false;
  for (const p of (site && site.partners) || []) {
    if (!looks[p.slug] || p.design) continue;
    p.design = { photoSide: "right", bg: looks[p.slug], bgFade: 86, accent: "", rowPhotos: false, badge: "", headline: "", sub: "" };
    changed = true;
  }
  if (changed) { site.version = (site.version || 0) + 1; fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2)); console.log("Repair shop, hotel and travel agency pages now match the body shop page design."); }
}
// One time: the main and Service pages match the partner pages (faded photo background, no
// price-list photos). Only applied if those designs are still exactly as saved on Nov 19.
{
  let changed = false;
  const d = site && site.settings && site.settings.design;
  if (d && d.bg === "" && d.bgFade === 80 && d.accent === "#c8102e" && d.rowPhotos === true && d.photoSide === "right" && !d.headline && !d.sub && !d.badge) {
    Object.assign(d, { bg: site.settings.heroPhoto || "/img/hero-4runner.jpg", bgFade: 86, rowPhotos: false });
    changed = true;
  }
  const svc = ((site && site.partners) || []).find(p => p.slug === "service");
  if (svc && svc.design && svc.design.bg === "" && svc.design.rowPhotos === true && svc.design.accent === "" && svc.content && svc.content.photo === "") {
    svc.content.photo = "/img/shops.jpg";
    Object.assign(svc.design, { bg: "/img/shops.jpg", bgFade: 86, rowPhotos: false });
    changed = true;
  }
  if (changed) {
    site.version = (site.version || 0) + 1; // an open staff page must reload before saving over this
    fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
    console.log("Main and Service pages now match the partner page design.");
  }
}
// One time: put back the page backgrounds that a stale design-editor save removed on Nov 19
// (keeps that save's own changes: main page without price-list photos, Service headline and red).
// The repair shop, hotel and travel pages are restored by the block further up (they have no design).
{
  let changed = false;
  const d = site && site.settings && site.settings.design;
  if (d && d.bg === "" && d.bgFade === 80 && d.accent === "#c8102e" && d.rowPhotos === false && !d.headline) {
    Object.assign(d, { bg: site.settings.heroPhoto || "/img/hero-4runner.jpg", bgFade: 86 });
    changed = true;
  }
  const svc = ((site && site.partners) || []).find(p => p.slug === "service");
  if (svc && svc.design && svc.design.bg === "" && svc.content && svc.content.photo === "" && svc.content.headline === "Service Rental") {
    svc.content.photo = "/img/shops.jpg";
    svc.design.bg = "/img/shops.jpg";
    changed = true;
  }
  if (changed) {
    site.version = (site.version || 0) + 1;
    fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
    console.log("Page backgrounds restored on the main and Service pages.");
  }
}
// One time: shuttle rides are arranged by phone, so saved partner wording says so.
{
  const OLD = "Free shuttle service within 15 miles", NEW = "Free shuttle within 15 miles (call us to arrange)";
  let n = 0;
  for (const c of (site && site.partners) || []) for (const k of ["benefits", "why"]) {
    const list = c.content && c.content[k];
    if (Array.isArray(list) && list.includes(OLD)) { c.content[k] = list.map(x => x === OLD ? NEW : x); n++; }
  }
  if (n) {
    site.version = (site.version || 0) + 1;
    fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
    console.log("Partner pages: shuttle wording now says to call to arrange a ride.");
  }
}
// One time: first partner businesses (asked for by the owner). A marker file keeps this from
// running again, so a business deleted later on the Partner pages tab stays deleted.
{
  const marker = path.join(DATA_DIR, ".added-partner-businesses-1");
  if (site && Array.isArray(site.partners) && !fs.existsSync(marker)) {
    const taken = new Set(site.partners.flatMap(c => [c.slug, ...(c.locations || []).map(l => l.slug)]));
    const added = [];
    for (const [cat, name, slug] of [["hotels", "Hotel Boulderado", "hotel-boulderado"], ["body-shop", "ABC Collision", "abc-collision"]]) {
      const c = site.partners.find(x => x.slug === cat);
      if (!c || taken.has(slug) || (c.locations || []).some(l => l.name.toLowerCase() === name.toLowerCase())) continue;
      c.locations = [...(c.locations || []), { name, slug, headline: "", message: "", logo: "", useOwnPrices: false, sections: [],
        contact: "", phone: "", email: "", notes: "", active: true, addedAt: new Date().toISOString() }];
      added.push(`${name} (${c.label}, /${slug})`);
    }
    if (added.length) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Partner businesses added: ${added.join(", ")}.`);
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: vehicle names match the Dealerware programs (asked for by the owner), so staff
// pick the same name in Dealerware that the customer saw on the website. Only names still
// exactly as they were are changed, and a marker file keeps this from running again.
{
  const marker = path.join(DATA_DIR, ".dealerware-names-1");
  if (site && !fs.existsSync(marker)) {
    const renames = [
      ["main", "Compact SUVs & Crossovers", "Compacts SUVs & Crossover"],
      ["main", "Adventure Vehicles", "Adventure Vehicle"],
      ["service-rental", "Adventure Vehicle", "Adventure Vehicles"],
    ];
    const done = [];
    for (const [where, from, to] of renames) {
      const sections = where === "main" ? site.sections || [] : ((site.partners || []).find(c => c.slug === where) || {}).sections || [];
      for (const sec of sections) if (sec.kind !== "special") for (const it of sec.items || []) {
        if (it.name === from) { it.name = to; done.push(`${where === "main" ? "Regular" : where}: "${from}" → "${to}"`); }
      }
    }
    if (done.length) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Vehicle names now match Dealerware: ${done.join("; ")}.`);
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner): a Delivery fee in Business info → Custom fees. Its price is typed
// on each quote, it's only added when staff pick it, and tax is a checkbox each time.
{
  const marker = path.join(DATA_DIR, ".delivery-fee-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    const fees = Array.isArray(site.settings.customFees) ? site.settings.customFees : [];
    if (!fees.some(f => f && /^delivery$/i.test(String(f.name || "").trim()))) {
      site.settings.customFees = [...fees, { id: "delivery", name: "Delivery", amount: 0, kind: "rental", taxable: false, auto: false, ask: true }];
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Added a Delivery fee to Business info (price set on each quote).");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner): the weekly discount % didn't change anything, because each
// regular vehicle had its 7-day price typed in (the old 30% math). Weekly prices that are exactly
// that math become automatic, so they follow the % in Business info; real special weekly prices
// stay. The price-list note fills in the current %.
{
  const marker = path.join(DATA_DIR, ".weekly-follows-discount-1");
  if (site && !fs.existsSync(marker)) {
    let n = 0;
    const fix = secs => (secs || []).forEach(sec => {
      if (typeof sec.note === "string") sec.note = sec.note.replace(/Weekly rates are \d+(?:\.\d+)?% off/i, () => { n++; return "Weekly rates are {discount}% off"; });
      (sec.items || []).forEach(it => {
        const w = Number(it.weekly), d = Number(it.daily);
        if (it.weekly !== "" && it.weekly != null && w > 0 && !it.noWeekly && Math.abs(w - Math.round(d * 7 * 0.7 * 100) / 100) < 0.011) { it.weekly = ""; n++; }
      });
    });
    fix(site.sections);
    (site.partners || []).forEach(c => { fix(c.sections); (c.locations || []).forEach(l => fix(l.sections)); });
    if (n) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Weekly prices now follow the weekly discount (${n} changes).`);
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner): service rental prices are only shown at Corwin, and their
// price list is called "Service rental prices" instead of a second "Regular pricing".
{
  const marker = path.join(DATA_DIR, ".service-only-at-corwin-1");
  if (site && Array.isArray(site.partners) && !fs.existsSync(marker)) {
    const svc = site.partners.find(c => c.slug === Rates.servicePageOf(site));
    if (svc) {
      svc.dealerOnly = true;
      for (const sec of svc.sections || []) if (sec.title === "Regular pricing") sec.title = "Service rental prices";
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`${svc.label}: now only shown at Corwin (dealership kiosk and staff), prices titled "Service rental prices".`);
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: roadside number is Toyota roadside assistance, (800) 444-4195, the number printed on
// the Dealerware rental agreement (the old (800) 599-6766 was wrong). Only the old number is replaced.
{
  const marker = path.join(DATA_DIR, ".roadside-number-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    if (String(site.settings.roadsidePhone || "").replace(/\D/g, "") === "8005996766") {
      site.settings.roadsidePhone = "(800) 444-4195";
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Roadside assistance number changed to (800) 444-4195 (Toyota roadside, matches the Dealerware agreement).");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: rental terms match the fees set in Dealerware (asked for by the owner). Only text
// still exactly as it was is replaced, so wording staff changed in Business info is kept.
{
  const marker = path.join(DATA_DIR, ".dealerware-terms-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    const OLD_TERMS = "Drivers must be 21 or older, with a valid driver's license and your own auto insurance.\nVehicles may only be driven in Colorado. They have GPS and connected services.\nRentals are shorter than 30 days. Return the vehicle by the due date and time.\nReturn it with the same amount of fuel, or we refill it at the fuel price per gallon.\nNo smoking or vaping: $250 smoke removal and detailing fee.\nNo pets (service animals welcome): $250 cleaning fee.\nReturn it reasonably clean. Extra interior cleaning is $250; interior and exterior is $350.\nYou pay any tickets or violations, plus a $30 fee for each one. Tolls have a 3% processing fee.\nService loaners: $25 per day if not returned within 24 hours after we tell you your car is ready.\nYou're responsible for the vehicle until we check it in. We're not responsible for items left inside.";
    const OLD_CARD = "Credit card | In the renter's name, for the rental and any extra charges.", NEW_CARD = "Credit card | In the renter's name, for the rental and any extra charges. A $250 deposit is held when the rental starts.";
    const changed = [];
    if (String(site.settings.rentalTerms || "").trim() === OLD_TERMS) { site.settings.rentalTerms = Rates.settingsOf({}).rentalTerms; changed.push("rental terms"); }
    if (String(site.settings.needs || "").includes(OLD_CARD)) { site.settings.needs = site.settings.needs.replace(OLD_CARD, NEW_CARD); changed.push("what to bring"); }
    if (changed.length) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Updated to match the Dealerware fees: ${changed.join(" and ")}.`);
    } else console.log("Rental terms were already changed by staff, so the Dealerware fee update was skipped. Check Business info.");
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: a "Ski & mountain trips" page (/ski-trips) for winter visitors, using the main prices.
// Its wording and photo can be changed in Partner pages like the hotel and travel agent pages.
{
  const marker = path.join(DATA_DIR, ".ski-page-1");
  if (site && Array.isArray(site.partners) && !fs.existsSync(marker)) {
    if (!site.partners.some(c => c.slug === "ski-trips")) {
      site.partners.push({ label: "Ski & mountain trips", slug: "ski-trips", group: "leisure", headline: "", message: "", alsoMainSpecials: false, alsoRegular: false, sections: [], locations: [] });
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Added the Ski & mountain trips page: /ski-trips");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: closed dates for the holidays the banner already announces (Christmas and New Year's
// Day), so pick-up dates, the follow-up reminders and the closed-now message know about them.
{
  const marker = path.join(DATA_DIR, ".closed-dates-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    if (!String(site.settings.closedDates || "").trim()) {
      site.settings.closedDates = "12-25 Christmas\n01-01 New Year's Day";
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Added closed dates: Christmas and New Year's Day (Business info → Closed dates).");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner, Dec 29 2026): the "switching rental systems" price notice comes
// off on Jan 1: its last day is Dec 31 (unless a last day is already set).
{
  const marker = path.join(DATA_DIR, ".price-notice-until-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    if (!site.settings.priceNoticeUntil) {
      site.settings.priceNoticeUntil = "2026-12-31"; site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2)); console.log("Price notice: last day set to Dec 31, 2026.");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner, Dec 29 2026): repair shop rate to $37.00/day too (was $34.99).
{
  const marker = path.join(DATA_DIR, ".repairshop-37-1");
  if (site && Array.isArray(site.partners) && !fs.existsSync(marker)) {
    const cat = site.partners.find(c => c.slug === "repair-shop");
    let changed = 0;
    for (const sec of (cat && cat.sections) || []) for (const it of sec.items || []) if (Number(it.daily) === 34.99) { it.daily = 37; changed++; }
    if (changed) { site.version = (site.version || 0) + 1; fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2)); console.log("Repair shop rate set to $37.00/day."); }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner, Dec 29 2026, from the new Service Rental Pricing flyer): service
// rental day rates $35 / $38 / $42 / $46 / $49, weekly left blank so the 20% weekly discount applies.
// Matched by vehicle group name; a group the service page doesn't list yet is added from the main prices.
{
  const marker = path.join(DATA_DIR, ".service-prices-2026-12-1");
  if (site && Array.isArray(site.partners) && !fs.existsSync(marker)) {
    const slug = Rates.servicePageOf(site), cat = site.partners.find(c => c.slug === slug);
    if (cat) {
      const RATES = [[/truck/i, 49], [/family/i, 46], [/adventure/i, 42], [/suv|crossover/i, 38], [/compact|sedan/i, 35]];
      const rateOf = name => (RATES.find(([re]) => re.test(name)) || [])[1];
      if (!Array.isArray(cat.sections) || !cat.sections.length) cat.sections = [{ id: "service-prices", title: "Service rental prices", kind: "regular", note: "", items: [] }];
      const sec = cat.sections.find(s => s.kind !== "special") || cat.sections[0];
      const have = new Set(), log = [];
      for (const s of cat.sections) for (const it of s.items || []) { const r = rateOf(it.name); if (r) { it.daily = r; it.weekly = ""; it.noWeekly = false; have.add(r); log.push(`${it.name} $${r}`); } }
      for (const m of (site.sections || []).flatMap(s => s.kind === "special" ? [] : s.items || [])) {
        const r = rateOf(m.name); if (!r || have.has(r)) continue;
        sec.items.push({ id: `svc-${String(m.id).slice(0, 30)}`, name: m.name, detail: m.detail || "", daily: r, weekly: "", noWeekly: false, tag: "", ...(m.photo !== undefined ? { photo: m.photo } : {}) });
        have.add(r); log.push(`${m.name} $${r} (added)`);
      }
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Service rental prices set (${cat.label}): ${log.join(", ")}.`);
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner, Dec 29 2026): body shop rate up 5%, to an even $37.00/day
// (was $34.99). The weekly price stays blank, so the weekly discount still works it out.
{
  const marker = path.join(DATA_DIR, ".bodyshop-37-1");
  if (site && Array.isArray(site.partners) && !fs.existsSync(marker)) {
    const cat = site.partners.find(c => c.slug === "body-shop");
    let changed = 0;
    for (const sec of (cat && cat.sections) || []) for (const it of sec.items || []) if (Number(it.daily) === 34.99) { it.daily = 37; changed++; }
    if (changed) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Body shop rate set to $37.00/day.");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner, Dec 28 2026): moving from Logitrac to Dealerware, so customers are
// told prices may not be exact. Turned off by clearing Business info → Price notice.
{
  const marker = path.join(DATA_DIR, ".price-notice-dealerware-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    if (!site.settings.priceNotice) {
      Object.assign(site.settings, {
        priceNotice: "We're switching to a new rental system, so prices shown here may not be exact right now. We'll confirm your final price before you rent.",
        priceNoticeEs: "Estamos cambiando a un nuevo sistema de rentas, así que los precios que ve aquí podrían no ser exactos por ahora. Le confirmaremos el precio final antes de rentar.",
      });
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Turned on the price notice (switching rental systems).");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner): a banner link to the Sundance page, shown until the festival ends.
{
  const marker = path.join(DATA_DIR, ".sundance-banner-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    if (!site.settings.bannerLink) {
      Object.assign(site.settings, { bannerLink: "/sundance", bannerLinkText: "In town for Sundance, Jan 21–31? See festival rentals",
        bannerLinkTextEs: "¿Viene a Sundance, del 21 al 31 de enero? Vea las rentas para el festival", bannerLinkUntil: "2027-01-31" });
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Added a Sundance link to the banner.");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner): the Sundance Film Festival 2027 page, /sundance. Its wording and
// festival dates are the defaults in PAGE_CONTENT (public/shared.js); staff can edit them in Links.
{
  const marker = path.join(DATA_DIR, ".sundance-page-1");
  if (site && Array.isArray(site.partners) && !fs.existsSync(marker)) {
    if (!site.partners.some(p => p.slug === "sundance")) {
      site.partners.push({ label: "Sundance Film Festival 2027", slug: "sundance", group: "leisure", headline: "", message: "", alsoMainSpecials: false, alsoRegular: false, sections: [], locations: [] });
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Added the Sundance Film Festival 2027 page (/sundance).");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: Christmas Eve 2026 is a short day (7 am to 2 pm), as the owner's banner announces. Added to
// Closed dates so the closed-now note and reminders follow it, unless Dec 24 is already listed there.
{
  const marker = path.join(DATA_DIR, ".xmas-eve-2026");
  if (site && site.settings && !fs.existsSync(marker)) {
    const cd = String(site.settings.closedDates || "");
    if (!/^(2026-)?12-24\b/m.test(cd) && Rates.storeNow().iso <= "2026-12-24") {
      site.settings.closedDates = (cd.trim() ? cd.trim() + "\n" : "") + "2026-12-24 7 am to 2 pm Christmas Eve";
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Added Christmas Eve hours (7 am to 2 pm) to Business info → Closed dates.");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time (asked for by the owner, Dec 23): no Prius in the Compacts & Sedans models line, on every
// page that lists it. Only a "Prius" word in that line is removed; the rest of the wording is kept.
{
  const marker = path.join(DATA_DIR, ".no-prius-1");
  if (site && !fs.existsSync(marker)) {
    let n = 0;
    const fix = secs => (secs || []).forEach(sec => (sec.items || []).forEach(it => {
      if (/compact/i.test(it.name || "") && /\bprius\b/i.test(it.detail || "")) {
        it.detail = it.detail.replace(/\s*\bprius\b\s*,?/i, " ").replace(/,\s*,/g, ",").replace(/\s+,/g, ",").replace(/^[\s,]+|[\s,]+$/g, "").replace(/\s{2,}/g, " ");
        n++;
      }
    }));
    fix(site.sections); (site.partners || []).forEach(c => fix(c.sections));
    if (n) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Removed Prius from the Compacts & Sedans models (${n} place${n === 1 ? "" : "s"}).`);
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: vehicles may now be driven anywhere in the United States, not only Colorado (asked for
// by the owner). Only those exact lines are replaced, so other wording staff changed is kept.
{
  const marker = path.join(DATA_DIR, ".stay-in-usa-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    const swaps = [["rentalTerms", "Vehicles may only be driven in Colorado. They have GPS and connected services.", "Vehicles may only be driven in the United States. They have GPS and connected services.", "rental terms"],
      ["needs", "Stay in Colorado | Rentals are under 30 days and stay in Colorado.", "Stay in the USA | Rentals are under 30 days and stay in the United States.", "what to bring"]];
    const changed = [];
    for (const [k, from, to, label] of swaps) {
      if (String(site.settings[k] || "").includes(from)) { site.settings[k] = site.settings[k].replace(from, to); changed.push(label); }
    }
    if (changed.length) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Vehicles may now be driven anywhere in the USA: updated ${changed.join(" and ")}.`);
    } else console.log("The Colorado-only wording was already changed by staff, so the USA update was skipped. Check Business info.");
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: the full rental cost is paid up front, with a $250 refundable deposit (asked for by the
// owner). Only those exact lines are replaced, so other wording staff changed is kept.
{
  const marker = path.join(DATA_DIR, ".upfront-deposit-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    const swaps = [["rentalTerms", "A $250 security deposit is held on your credit card when the rental starts.", "The rental is paid in full up front, when it starts. A $250 refundable security deposit is also held on your credit card and released after the vehicle is returned.", "rental terms"],
      ["needs", "Credit card | In the renter's name, for the rental and any extra charges. A $250 deposit is held when the rental starts.", "Credit card | In the renter's name. The rental is paid in full up front, plus a $250 refundable deposit.", "what to bring"]];
    const changed = [];
    for (const [k, from, to, label] of swaps) {
      if (String(site.settings[k] || "").includes(from)) { site.settings[k] = site.settings[k].replace(from, to); changed.push(label); }
    }
    if (changed.length) {
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log(`Paid up front with a $250 refundable deposit: updated ${changed.join(" and ")}.`);
    } else console.log("The deposit wording was already changed by staff, so the up-front payment update was skipped. Check Business info.");
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: the $250 is a hold on the card, not a deposit charge (asked for by the owner). Only
// those exact lines change; other wording staff wrote is kept.
{
  const marker = path.join(DATA_DIR, ".card-hold-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    const swaps = [["rentalTerms", "The rental is paid in full up front, when it starts. A $250 refundable security deposit is also held on your credit card and released after the vehicle is returned.", "The rental is paid in full up front, when it starts. A $250 hold is also placed on your credit card (not a charge) and released after the vehicle is returned."], ["needs", "In the renter's name. The rental is paid in full up front, plus a $250 refundable deposit.", "In the renter's name. The rental is paid in full up front, plus a $250 hold on the card (not a charge)."]];
    let n = 0;
    for (const [k, from, to] of swaps) if (String(site.settings[k] || "").includes(from)) { site.settings[k] = site.settings[k].replace(from, to); n++; }
    if (n) { site.version = (site.version || 0) + 1; fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2)); console.log("The $250 now reads as a card hold, not a deposit."); }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: the service loaner late fee line is removed from the rental terms (asked for by the
// owner). Only that line goes; the rest of the terms stay as staff saved them.
{
  const marker = path.join(DATA_DIR, ".no-service-loaner-line-1");
  if (site && site.settings && !fs.existsSync(marker)) {
    const before = String(site.settings.rentalTerms || "");
    const after = before.split("\n").filter(l => !/^\s*Service loaners: .*per day if not returned within 24 hours/i.test(l)).join("\n");
    if (after !== before) {
      site.settings.rentalTerms = after;
      site.version = (site.version || 0) + 1;
      fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
      console.log("Rental terms: removed the service loaner $25/day line.");
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }
}
// One time: moved from HyperDrive to Dealerware, so "Start your rental" opens our own
// "I'm ready to rent" form instead of the old HyperDrive link.
if (site && site.settings && /^https:\/\/hyperdrivepro\.com\//.test(site.settings.startUrl || "")) {
  site.settings.startUrl = "";
  site.version = (site.version || 0) + 1;
  fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
  console.log("Start your rental: HyperDrive link removed (now on Dealerware); the button opens the ready-to-rent form.");
}
// One time: the old starting fine print said taxes were extra; estimates now include them.
if (site && site.settings && site.settings.terms === "Taxes and applicable fees are extra. The final quote depends on the vehicle and rental dates.") {
  site.settings.terms = "Estimates include taxes and fees. The final amount depends on the vehicle, rental dates and any extra charges.";
  fs.writeFileSync(FILES.site, JSON.stringify(site, null, 2));
  console.log("Fine print updated: estimates now include taxes and fees.");
}
let users = readJson(FILES.users, []);
let requests = readJson(FILES.requests, []);
// Anonymous page-view counts and the weekly-review summary (see src/usage.js).
const usage = require("./src/usage")(DATA_DIR, Rates);
// The "back soon" page Cloudflare shows when this PC can't be reached (see src/offline.js).
const offline = require("./src/offline")(Rates);
// Lead alerts to staff by email or text (see src/alerts.js; settings in .env).
const leadAlerts = require("./src/alerts")(Rates, console);

/* Partner sign-ups: a business (body shop, hotel...) asks to become a rental partner on /partner.
   Staff approve it in Links, which creates the business's page (a location in its category, using
   the category's prices), with its link, brochure, QR code and kiosk page. The website never
   replies to them; staff do. */
let signups = readJson(FILES.signups, []);
const SIGNUP_PIC_DIR = path.join(DATA_DIR, "signup-pictures"); // private: only staff see these
if (!Array.isArray(signups)) signups = [];
// Business types a sign-up can pick: the partner categories that aren't event or trip pages.
const signupKinds = () => (site.partners || []).filter(c => !c.dealerOnly && !Rates.eventOf(Rates.categoryContent(c)) && c.slug !== "ski-trips")
  .map(c => ({ slug: c.slug, label: c.label }));
function locationSlugFor(name) {
  const base = String(name || "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "partner";
  const taken = new Set(["staff", "api", "vendor", "logos", "healthz", "desk", "brochure", "es", "offline", "partner",
    ...(site.partners || []).flatMap(c => [c.slug, ...(c.locations || []).map(l => l.slug)])]);
  let slug = base, n = 2; while (taken.has(slug)) slug = `${base}-${n++}`;
  return slug;
}
// Weekly health check email (Mondays): backups, disk space, time the site was off, errors.
const health = require("./src/health")({ dataDir: DATA_DIR, backups, alerts: leadAlerts, log: console });
// The Monday business report email (requests, bookings, revenue, sources, drop-off). See src/weekly.js.
const weekly = require("./src/weekly")({ Rates, alerts: leadAlerts, usage, log: console });
// Passcode for the dealership kiosk (see src/kioskpass.js).
const kioskPass = require("./src/kioskpass")(DATA_DIR);
// Dealerware webhooks (see src/dealerware.js): learns the message format; keeps no customer details.
// Which of the site's vehicle groups a Dealerware vehicle belongs to (by the models listed under each
// group, like "Tacoma, 4Runner"; longest name first, so "Corolla Cross" isn't taken for "Corolla").
const MODEL_HINTS = [["corolla cross", /suv|crossover/i], ["grand highlander", /family/i], ["land cruiser", /adventure/i], ["sequoia", /adventure|family/i], ["venza", /suv|crossover/i],
  ["prius", /compact|sedan/i], ["crown", /compact|sedan/i], ["camry", /compact|sedan/i], ["corolla", /compact|sedan/i], ["rav4", /suv|crossover/i], ["c-hr", /suv|crossover/i], ["bz4x", /suv|crossover/i],
  ["tacoma", /adventure/i], ["4runner", /adventure/i], ["highlander", /family/i], ["sienna", /family/i], ["tundra", /truck/i]];
function vehicleGroupOf(text) {
  const t = String(text || "").toLowerCase(); if (!t) return "";
  const items = Rates.allItems({ sections: site.sections || [] }).filter(x => x.section.kind !== "special").map(x => x.item);
  // 1. A known Toyota model (most specific first): the group that lists it, else the group of its kind.
  const h = MODEL_HINTS.find(x => t.includes(x[0]));
  if (h) {
    const lists = items.find(it => String(it.detail || "").toLowerCase().split(/,|\/|&/).map(w => w.trim()).includes(h[0]));
    const kind = items.find(it => h[1].test(it.name));
    return (lists || kind || {}).name || "";
  }
  // 2. Any model the owner listed under a group ("Tacoma, 4Runner"), longest first.
  const listed = items.flatMap(it => String(it.detail || "").split(/,|\/|&/).map(w => [w.trim().toLowerCase(), it.name])).filter(([w]) => w.length > 2).sort((x, y) => y[0].length - x[0].length);
  const hit = listed.find(([w]) => t.includes(w)); return hit ? hit[1] : "";
}
const dealerware = require("./src/dealerware").createDealerware({ dataDir: DATA_DIR, groupOf: vehicleGroupOf });
// Search engine tags, sitemap and robots.txt (see src/seo.js).
const seo = require("./src/seo")(Rates);
// Staff price checks: competitor quotes typed in by staff, compared with our own total.
let pricechecks = readJson(FILES.pricechecks, { competitors: ["Enterprise", "Hertz", "Budget"], checks: [] });

// Logins made with add-staff-login.bat while the site is running are picked up on the next sign-in.
let usersMtime = 0;
try { usersMtime = fs.statSync(FILES.users).mtimeMs; } catch {}
function syncUsers() {
  try {
    const t = fs.statSync(FILES.users).mtimeMs;
    if (t !== usersMtime) { usersMtime = t; users = readJson(FILES.users, users); console.log("Staff logins file changed on disk, reloaded it."); }
  } catch { /* no file yet */ }
}

/* ---------- passwords ---------- */
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return { salt, hash };
}
function checkPassword(user, password) {
  const { hash } = hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.hash, "hex"));
}
const DUMMY = hashPassword("not-a-real-password");
const totp = require("./src/totp");
const twoStepOn = u => !!(u && u.totp && u.totp.on && u.totp.secret);

/* ---------- CLI: add-user ---------- */
if (process.argv[2] === "add-user") {
  const username = (process.argv[3] || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,40}$/.test(username)) {
    console.error("Usage: node server.js add-user NAME   (letters, numbers, . _ - only)");
    process.exit(1);
  }
  const readline = require("readline");
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = s => { if (s.includes("Password")) process.stdout.write(s); };
  rl.question("Password (10+ characters): ", pw => {
    rl.close(); process.stdout.write("\n");
    if (pw.length < 10) { console.error("Password must be at least 10 characters."); process.exit(1); }
    const existing = users.find(u => u.username === username);
    const h = hashPassword(pw);
    if (existing) Object.assign(existing, h);
    else users.push({ username, ...h, admin: true, createdAt: new Date().toISOString() });
    writeJson(FILES.users, users).then(() => { console.log(`${existing ? "Updated" : "Created"} staff login "${username}".`); process.exit(0); });
  });
  return;
}
/* ---------- CLI: reset-two-step (a staff member lost their phone) ---------- */
if (process.argv[2] === "reset-two-step") {
  const username = (process.argv[3] || "").trim().toLowerCase(), u = users.find(x => x.username === username);
  if (!u) { console.error(`No staff login "${username}". Usage: node server.js reset-two-step NAME`); process.exit(1); }
  delete u.totp; delete u.totpPending;
  writeJson(FILES.users, users).then(() => { console.log(`Two-step login turned off for "${username}". They can log in with just their password and turn it on again.`); process.exit(0); });
  return;
}

/* ---------- sessions & rate limits ---------- */
// Staff logins. Saved to data/sessions.json so a restart or update doesn't log everyone out.
// Only a hash of each login cookie is stored, so the file can't be used to sign in.
const tokenHash = t => crypto.createHash("sha256").update(String(t)).digest("hex");
const sessions = new Map(readJson(FILES.sessions, []).filter(e => Array.isArray(e) && e[1] && e[1].expires > Date.now())); // hash -> { username, expires }
let sessionsTimer = null;
function saveSessions() {
  clearTimeout(sessionsTimer);
  sessionsTimer = setTimeout(() => writeJson(FILES.sessions, [...sessions]).catch(() => {}), 200);
}
function newSession(username) {
  const token = crypto.randomBytes(32).toString("base64url");
  sessions.set(tokenHash(token), { username, expires: Date.now() + SESSION_HOURS * 3600e3 });
  saveSessions();
  return token;
}
function getCookie(req, name) {
  const m = (req.headers.cookie || "").split(/;\s*/).find(c => c.startsWith(name + "="));
  return m ? decodeURIComponent(m.slice(name.length + 1)) : null;
}
function currentUser(req) {
  const t = getCookie(req, "sid");
  const s = t && sessions.get(tokenHash(t));
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(tokenHash(t)); saveSessions(); return null; }
  if (!users.some(u => u.username === s.username)) { sessions.delete(tokenHash(t)); saveSessions(); return null; }
  return s.username;
}
// Older logins (made before staff roles existed) count as admins.
const isAdmin = username => { const u = users.find(x => x.username === username); return !!u && u.admin !== false; };

/* ---------- live numbers for the Server tab ---------- */
const perMinute = new Map(); // minute -> { n, ms, errors }
function track(status, ms) {
  const k = Math.floor(Date.now() / 60000);
  const b = perMinute.get(k) || { n: 0, ms: 0, errors: 0 };
  b.n++; b.ms += ms; if (status >= 500) { b.errors++; health.error(); }
  perMinute.set(k, b);
  if (perMinute.size > 70) for (const key of perMinute.keys()) if (key < k - 60) perMinute.delete(key);
}
function traffic() {
  const now = Math.floor(Date.now() / 60000), out = [];
  for (let k = now - 59; k <= now; k++) { const b = perMinute.get(k) || { n: 0, ms: 0, errors: 0 }; out.push({ at: new Date(k * 60000).toISOString(), n: b.n, ms: b.n ? Math.round(b.ms / b.n) : 0, errors: b.errors }); }
  return out;
}

// Cloudflare says how the visitor connected (CF-Visitor): their login cookie is marked secure even
// if TRUST_PROXY was left out of .env. A faked header only changes the faker's own cookie.
const cfScheme = (req) => (String(req.headers["cf-visitor"] || "").match(/"scheme"\s*:\s*"(https?)"/) || [])[1] || "";
function isHttps(req) { return cfScheme(req) === "https" || (TRUST_PROXY ? (req.headers["x-forwarded-proto"] || "").includes("https") : !!req.socket.encrypted); }
// Browsers that have logged into the staff side are left out of the visit counts (staff checking
// the site aren't customers). The mark stays after logging out.
/* New-device alert: each browser that logs in gets its own random id (a cookie). A login from a
   browser that user hasn't logged in from before sends an email to the alert addresses, so a
   stolen password gets noticed. A user's very first login after this was added is just noted. */
function deviceName(ua) {
  ua = String(ua || "");
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android phone" : /Windows/.test(ua) ? "Windows computer" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux computer" : "device";
  const br = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return br ? `${os} (${br})` : os;
}
async function noteDevice(req, u) {
  let dev = getCookie(req, "rt_dev");
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(dev || "")) dev = crypto.randomBytes(24).toString("base64url");
  const h = tokenHash(dev), now = new Date().toISOString(), name = deviceName(req.headers["user-agent"]);
  u.devices = Array.isArray(u.devices) ? u.devices : [];
  const known = u.devices.find(d => d.h === h);
  if (known) known.last = now;
  else {
    const first = !u.devices.length;
    u.devices.push({ h, name, first: now, last: now });
    u.devices = u.devices.sort((a, b) => String(b.last).localeCompare(String(a.last))).slice(0, 20);
    if (!first && !/^(off|no|0|false)$/i.test(String(process.env.NEW_DEVICE_ALERTS || ""))) {
      const where = [req.headers["cf-ipcity"], req.headers["cf-region"], req.headers["cf-ipcountry"]].filter(Boolean).map(x => String(x).slice(0, 40)).join(", ");
      const when = new Date().toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      leadAlerts.send(`New staff login: ${u.username} on a new ${name}`,
        [`${u.username} just logged in to the rentals staff site from a phone or computer it hasn't been used on before:`, "",
          `• Device: ${name}`, `• When: ${when}`, where ? `• Where (roughly): ${where}` : null, "",
          "If this was you or someone you know, there's nothing to do.",
          `If not: change ${u.username}'s password right away (Staff → Accounts), and turn on two-step login.`].filter(x => x !== null).join("\n"),
        `New staff login: ${u.username} on a new ${name} at ${when}. Not you? Change the password.`).catch(() => {});
    }
  }
  await writeJson(FILES.users, users);
  return `rt_dev=${dev}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${400 * 86400}${isHttps(req) ? "; Secure" : ""}`;
}
function staffMarkCookie(req) { return `rt_staff=1; Path=/; SameSite=Lax; Max-Age=${400 * 86400}${isHttps(req) ? "; Secure" : ""}`; }
const staffBrowser = req => getCookie(req, "rt_staff") === "1" || !!(getCookie(req, "sid") && currentUser(req));
function sessionCookie(req, token, maxAge) {
  return `sid=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${isHttps(req) ? "; Secure" : ""}`;
}
function clientIp(req) {
  if (TRUST_PROXY) return String(req.headers["cf-connecting-ip"] || (req.headers["x-forwarded-for"] || "").split(",")[0] || req.socket.remoteAddress).trim();
  return req.socket.remoteAddress;
}
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const b = (buckets.get(key) || []).filter(t => now - t < windowMs);
  b.push(now); buckets.set(key, b);
  return b.length > max;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, s] of sessions) if (s.expires < now) { sessions.delete(k); saveSessions(); }
  for (const [k, b] of buckets) if (!b.some(t => now - t < 3600e3)) buckets.delete(k);
}, 600e3).unref();

/* ---------- helpers ---------- */
const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN", // the staff design editor shows the page in a preview frame
  "Referrer-Policy": "same-origin",
  // Cloudflare Web Analytics adds its visit counter to every page: allow just its script and where it reports.
  "Content-Security-Policy": "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
};
function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}
function json(res, status, obj, headers = {}) {
  send(res, status, JSON.stringify(obj), { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers });
}
function readBody(req, limit = 200_000) {
  return new Promise((resolve, reject) => {
    if (!(req.headers["content-type"] || "").includes("application/json")) return reject(Object.assign(new Error("Expected JSON"), { status: 415 }));
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > limit) { reject(Object.assign(new Error("Too large"), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on("end", () => { try { const v = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); resolve(v && typeof v === "object" && !Array.isArray(v) ? v : {}); } catch { reject(Object.assign(new Error("Bad JSON"), { status: 400 })); } });
    req.on("error", reject);
  });
}
const str = (v, max) => String(v ?? "").trim().slice(0, max);
const num = (v, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : 0; };
const rate = v => { const n = Number(v); return Number.isFinite(n) ? Math.min(50, Math.max(0, Math.round(n * 10000) / 10000)) : 0; };
const id = v => String(v ?? "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || crypto.randomBytes(5).toString("hex");

// Banner link: "/sundance", "sundance" or "https://rentalsaroundtown.com/sundance" -> "/sundance";
// another site must be a full https:// address. Anything else -> "" (no link).
function bannerLinkOf(v) {
  v = str(v, 300); if (!v) return "";
  if (/^https:\/\//i.test(v) && !/^https:\/\/(www\.)?rentalsaroundtown\.com(\/|$)/i.test(v)) return /^https:\/\/[^\s"<>]+$/.test(v) ? v : "";
  const path = "/" + v.toLowerCase().replace(/^https?:\/\/(www\.)?rentalsaroundtown\.com/, "").replace(/^\/+|\/+$/g, "");
  return /^\/[a-z0-9-]*$/.test(path) ? path : "";
}
// Google Search Console code: the whole <meta> tag (any quote marks, as pasted) or just the code.
function googleCodeOf(v) {
  v = String(v || "").trim().slice(0, 400).replace(/[\u201C\u201D\u2018\u2019\u00AB\u00BB]/g, '"');
  const m = /content\s*=\s*["']?\s*([A-Za-z0-9_\-+/=.]{10,200})/i.exec(v);
  if (m) return m[1];
  const bare = v.replace(/^["'\s]+|["'\s>/]+$/g, "");
  return /^[A-Za-z0-9_\-+/=.]{10,200}$/.test(bare) ? bare : "";
}
// One group discount (Staff → Specials → Group discounts): military, students, first responders...
function cleanGroup(g) {
  if (!g || typeof g !== "object") return null;
  const name = str(g.name, 60), pct = Math.min(90, num(g.pct, 0, 90));
  if (!name || !(pct > 0)) return null;
  return { id: str(g.id, 24).replace(/[^A-Za-z0-9_-]/g, "") || crypto.randomBytes(5).toString("hex"), name, nameEs: str(g.nameEs, 80), pct,
    idNote: str(g.idNote, 140), idNoteEs: str(g.idNoteEs, 160), ...(g.off === true ? { off: true } : {}) };
}
// One special (Staff → Specials).
function cleanPromo(p) {
  if (!p || typeof p !== "object") return null;
  const name = str(p.name, 80), amount = num(p.amount, 0, 100000), kind = ["package", "pct", "off", "price"].includes(p.kind) ? p.kind : "pct";
  const days = Rates.cleanDays(p.days);
  if (!name || !(amount > 0)) return null;
  const stamp = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(str(v, 16)) ? str(v, 16) : "";
  const start = stamp(p.start), end = stamp(p.end);
  return {
    id: str(p.id, 24).replace(/[^A-Za-z0-9_-]/g, "") || crypto.randomBytes(5).toString("hex"),
    name, nameEs: str(p.nameEs, 100), text: str(p.text, 200), textEs: str(p.textEs, 240),
    items: (Array.isArray(p.items) ? p.items : []).slice(0, 100).map(x => str(x, 40)).filter(Boolean),
    kind, amount: kind === "pct" ? Math.min(amount, 90) : amount, ...(kind === "package" ? { days } : {}), start, end: end && start && end <= start ? "" : end,
    weekdays: [...new Set((Array.isArray(p.weekdays) ? p.weekdays : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort(),
    minFree: Math.max(0, Math.min(999, Math.round(Number(p.minFree) || 0))),
    page: str(p.page, 40).toLowerCase().replace(/[^a-z0-9-]/g, ""), paused: p.paused === true,
  };
}
/* Keep only known fields so the stored file stays clean. */
// A photo setting: a built-in /img/ photo, an uploaded file, or "" for none.
const photoOf = v => { v = String(v || ""); return /^\/img\/[a-z0-9-]+\.jpg$/.test(v) || LOGO_NAME.test(v) ? v : ""; };
// Page look from the design editor (see DEFAULT_DESIGN in public/shared.js).
function cleanDesign(d) {
  if (!d || typeof d !== "object") return undefined;
  const fade = Math.round(Number(d.bgFade));
  return {
    photoSide: d.photoSide === "left" ? "left" : "right", bg: photoOf(d.bg),
    bgFade: Number.isFinite(fade) ? Math.min(100, Math.max(0, fade)) : 86,
    accent: /^#[0-9a-f]{6}$/i.test(String(d.accent || "")) ? String(d.accent).toLowerCase() : "",
    rowPhotos: d.rowPhotos !== false,
    badge: str(d.badge, 60), headline: str(d.headline, 120), sub: str(d.sub, 200),
  };
}
// Partner page wording and photo (see PAGE_CONTENT in public/shared.js).
function cleanContent(c) {
  const list = v => (Array.isArray(v) ? v : String(v || "").split("\n")).map(x => str(x, 200)).filter(Boolean).slice(0, 12);
  const photo = String(c.photo || "");
  return {
    badge: str(c.badge, 60), headline: str(c.headline, 120), sub: str(c.sub, 200),
    photo: /^\/img\/[a-z0-9-]+\.jpg$/.test(photo) || LOGO_NAME.test(photo) ? photo : "",
    // Event dates (optional): the page opens priced for them and shows their availability.
    ...(/^\d{4}-\d{2}-\d{2}$/.test(String(c.from || "")) && /^\d{4}-\d{2}-\d{2}$/.test(String(c.to || "")) && c.to > c.from ? { from: c.from, to: c.to } : { from: "", to: "" }),
    benefits: list(c.benefits), stepsTitle: str(c.stepsTitle, 80), steps: list(c.steps),
    whyTitle: str(c.whyTitle, 80), why: list(c.why), pricingTitle: str(c.pricingTitle, 80),
  };
}
// A custom fee (Business info → Custom fees, or a one-off fee on a staff quote).
function cleanFee(f, i) {
  if (!f || typeof f !== "object") return null;
  const name = str(f.name, 60), amount = num(f.amount, 0, 100000);
  // "ask": no set price, typed on each quote (only for fees picked per quote, never "every quote").
  const ask = f.ask === true && !(amount > 0);
  if (!name || (!(amount > 0) && !ask)) return null;
  const kind = ["day", "rental", "percent"].includes(f.kind) ? f.kind : "rental";
  return { id: str(f.id, 24).toLowerCase().replace(/[^a-z0-9-]/g, "") || `fee${i + 1}`, name, amount: ask ? 0 : kind === "percent" ? Math.min(amount, 100) : amount, kind, taxable: f.taxable === true, auto: f.auto === true && !ask, ...(ask ? { ask: true } : {}) };
}
// Kiosk (desk view) settings from Website → Kiosk (see DEFAULT_KIOSK in public/shared.js).
function cleanKiosk(k) {
  if (!k || typeof k !== "object") return undefined;
  const D = Rates.DEFAULT_KIOSK, pick = (v, list) => list.includes(v) ? v : list[0];
  const out = {
    layout: pick(k.layout, ["top", "side", "none"]), photo: photoOf(k.photo),
    photos: [...new Set((Array.isArray(k.photos) ? k.photos : []).map(p => p === "page" ? "page" : photoOf(p)).filter(Boolean))].slice(0, 12),
    rotateSecs: Math.round(num(k.rotateSecs, 3, 60)) || D.rotateSecs,
    accent: /^#[0-9a-f]{6}$/i.test(String(k.accent || "")) ? String(k.accent).toLowerCase() : "",
    theme: pick(k.theme, ["light", "dark"]), size: pick(k.size, ["normal", "large"]),
    servicePage: str(k.servicePage, 40).toLowerCase().replace(/[^a-z0-9-]/g, ""),
    resetDone: Math.round(num(k.resetDone, 10, 300)) || D.resetDone, resetIdle: Math.round(num(k.resetIdle, 30, 900)) || D.resetIdle,
    words: { en: {}, es: {} },
  };
  for (const key of Object.keys(D)) if (typeof D[key] === "boolean") out[key] = k[key] !== false;
  for (const l of ["en", "es"]) for (const key of Object.keys(Rates.DESK_WORDS.en)) {
    const v = str(k.words && k.words[l] && k.words[l][key], 300);
    if (v) out.words[l][key] = v;
  }
  return out;
}
function cleanSite(input, version) {
  // Start from the defaults, so a setting that isn't in the saved file yet (for example a link
  // added in an update) keeps its default instead of being saved blank.
  const s = Rates.settingsOf(input);
  const settings = {
    businessName: str(s.businessName, 100), tagline: str(s.tagline, 120), phone: str(s.phone, 40),
    email: str(s.email, 120), address: str(s.address, 300), hours: str(s.hours, 400), closedDates: str(s.closedDates, 1000),
    // Fleet calendar: how many of each vehicle the store owns (by name), and whether the website says when one is fully reserved.
    // Models in each vehicle group, with how many and what you get (Staff → Fleet → How many you own).
    models: Object.fromEntries(Object.entries(s.models && typeof s.models === "object" ? s.models : {}).slice(0, 60).map(([k, list]) => [Rates.fleetKey(str(k, 80)),
      (Array.isArray(list) ? list : []).slice(0, 12).map(m => ({ name: str(m && m.name, 40), n: Math.max(0, Math.min(99, Math.round(Number(m && m.n) || 0))),
        seats: Math.max(0, Math.min(15, Math.round(Number(m && m.seats) || 0))), drive: str(m && m.drive, 24), fuel: str(m && m.fuel, 24), note: str(m && m.note, 100) })).filter(m => m.name)]).filter(([k, l]) => k && l.length)),
    fleet: Object.fromEntries(Object.entries(s.fleet && typeof s.fleet === "object" ? s.fleet : {}).slice(0, 60).map(([k, v]) => [Rates.fleetKey(str(k, 80)), Math.round(Number(v))]).filter(([k, v]) => k && v > 0 && v < 1000)),
    autoFull: s.autoFull !== false && s.autoFull !== "false",
    look: s.look === "classic" ? "classic" : "toyota",
    // Vehicles blocked out by hand in the Calendar (booked elsewhere, in the shop). Notes are staff-only.
    // Entries that ended over 30 days ago are dropped.
    // Days set by hand in the Calendar (what the website shows), kept from a week ago to a year ahead.
    dayMarks: (() => {
      const out = {}, lo = Rates.addDaysIso(Rates.storeNow().iso, -7), hi = Rates.addDaysIso(Rates.storeNow().iso, 400); let n = 0;
      for (const [k, byDay] of Object.entries(s.dayMarks && typeof s.dayMarks === "object" ? s.dayMarks : {}).slice(0, 60)) {
        const key = Rates.fleetKey(str(k, 80)); if (!key || !byDay || typeof byDay !== "object") continue;
        for (const [d, v] of Object.entries(byDay)) if (n < 3000 && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= lo && d <= hi && ["open", "last", "full"].includes(v)) { (out[key] = out[key] || {})[d] = v; n++; }
      }
      return out;
    })(),
    fleetHolds: (Array.isArray(s.fleetHolds) ? s.fleetHolds : []).slice(0, 800).map(h => {
      const from = /^\d{4}-\d{2}-\d{2}$/.test(String(h && h.from)) ? h.from : "", to0 = /^\d{4}-\d{2}-\d{2}$/.test(String(h && h.to)) ? h.to : "";
      return { id: /^[a-z0-9]{4,16}$/.test(String(h && h.id)) ? h.id : crypto.randomBytes(5).toString("hex"), name: str(h && h.name, 80), n: Math.max(1, Math.min(999, Math.round(Number(h && h.n) || 1))),
        from, to: to0 && to0 > from ? to0 : (from ? Rates.addDaysIso(from, 1) : ""), note: str(h && h.note, 100), ...(h && h.imp === true ? { imp: true } : {}), ...(h && str(h.model, 40) ? { model: str(h.model, 40) } : {}) };
    }).filter(h => h.name && h.from && h.to >= Rates.addDaysIso(Rates.storeNow().iso, -30)),
    mapUrl: /^https:\/\//.test(str(s.mapUrl, 500)) ? str(s.mapUrl, 500) : "",
    weeklyDiscount: num(s.weeklyDiscount, 0, 100), fuelPerGallon: num(s.fuelPerGallon, 0, 1000),
    terms: str(s.terms, 600), contact: str(s.contact, 300),
    directPhone: str(s.directPhone, 40), roadsidePhone: str(s.roadsidePhone, 40),
    replyPromise: str(s.replyPromise, 160),
    followUpHours: [0, 1, 2, 3, 4].includes(Number(s.followUpHours)) && String(s.followUpHours ?? "") !== "" ? Number(s.followUpHours) : 2,
    quoteFollowUpDays: [0, 1, 2, 3, 5].includes(Number(s.quoteFollowUpDays)) && String(s.quoteFollowUpDays ?? "") !== "" ? Number(s.quoteFollowUpDays) : 2, // "What happens next" after a request; empty = the standard wording
    textPhone: str(s.textPhone, 40), // a cell number that gets texts: turns on the "Text us" buttons
    startUrl: /^https:\/\//.test(str(s.startUrl, 500)) ? str(s.startUrl, 500) : "", startLabel: str(s.startLabel, 40),
    priceMatchNote: str(s.priceMatchNote, 300),
    // Google review link for asking happy customers (Business info); https only.
    reviewUrl: /^https:\/\//.test(str(s.reviewUrl, 500)) ? str(s.reviewUrl, 500) : "",
    // Google Search Console: the code from its "HTML tag" option (the content="..." part, or the whole tag).
    googleVerify: googleCodeOf(s.googleVerify),
    shuttleUrl: /^https:\/\//.test(str(s.shuttleUrl, 500)) ? str(s.shuttleUrl, 500) : "", shuttleMiles: num(s.shuttleMiles, 0, 500),
    dailyRentalFee: num(s.dailyRentalFee, 0, 1000), taxRate: rate(s.taxRate), servicesFeeRate: rate(s.servicesFeeRate), dealerFeeRate: rate(s.dealerFeeRate),
    rentalTerms: str(s.rentalTerms, 3000), needs: str(s.needs, 1500), reviews: str(s.reviews, 3000), heroPhoto: photoOf(s.heroPhoto),
    ...(s.design ? { design: cleanDesign(s.design) } : {}),
    ...(s.kiosk ? { kiosk: cleanKiosk(s.kiosk) } : {}),
    // As many fees as you need (200 is a safety ceiling, not a working limit).
    customFees: (Array.isArray(s.customFees) ? s.customFees : []).slice(0, 200).map(cleanFee).filter(Boolean),
    visitorSiteOn: s.visitorSiteOn !== false, requestsOn: s.requestsOn !== false, shuttleOn: s.shuttleOn !== false,
    offlineMessage: str(s.offlineMessage, 300),
    // Announcement banner across the top of the website and kiosk; hides itself after the last day.
    bannerText: str(s.bannerText, 160), bannerTextEs: str(s.bannerTextEs, 200),
    bannerUntil: /^\d{4}-\d{2}-\d{2}$/.test(str(s.bannerUntil, 10)) ? str(s.bannerUntil, 10) : "",
    // A link in the banner (a page of this site like /sundance, or an https:// address), with its own last day.
    bannerLinkText: str(s.bannerLinkText, 120), bannerLinkTextEs: str(s.bannerLinkTextEs, 150),
    // Specials (Staff → Specials): timed deals on vehicles. See promosOf in public/shared.js.
    // Link to the dealership's Rent A Toyota page at the top of the website ("" hides it).
    ...(s.dealerUrl === undefined ? {} : { dealerUrl: /^https:\/\/[^\s"<>]+$/.test(str(s.dealerUrl, 300)) ? str(s.dealerUrl, 300) : "" }),
    // Busy-day pricing (Staff → Prices): off by default.
    surge: (x => ({ on: !!(x && x.on === true), steps: (x && Array.isArray(x.steps) ? x.steps : [{ at: 75, pct: 10 }, { at: 90, pct: 20 }]).slice(0, 3)
      .map(st => ({ at: Math.max(1, Math.min(100, Math.round(Number(st && st.at) || 0))), pct: Math.max(0, Math.min(100, Math.round(Number(st && st.pct) || 0))) })).filter(st => st.pct > 0) }))(s.surge),
    // Price notice on the website and kiosk (e.g. "prices may not be exact while we switch systems").
    priceNotice: str(s.priceNotice, 300), priceNoticeEs: str(s.priceNoticeEs, 360), priceNoticeOff: s.priceNoticeOff === true,
    decor: s.decor === "off" ? "off" : "auto", liveWeather: s.liveWeather !== false, snowDay: /^\d{4}-\d{2}-\d{2}$/.test(String(s.snowDay || "")) ? s.snowDay : "",
    priceNoticeUntil: /^\d{4}-\d{2}-\d{2}$/.test(str(s.priceNoticeUntil, 10)) ? str(s.priceNoticeUntil, 10) : "",
    promos: (Array.isArray(s.promos) ? s.promos : []).slice(0, 200).map(cleanPromo).filter(Boolean),
    groups: (Array.isArray(s.groups) ? s.groups : []).slice(0, 30).map(cleanGroup).filter(Boolean),
    discountStack: s.discountStack === true, // a group discount on top of a special (owner's default: one per rental)
    bannerLink: bannerLinkOf(s.bannerLink),
    bannerLinkUntil: /^\d{4}-\d{2}-\d{2}$/.test(str(s.bannerLinkUntil, 10)) ? str(s.bannerLinkUntil, 10) : "",
    // Vehicles booked up right now, by name (matches that name on every page and the kiosk).
    // Booked-up vehicle name -> "available again" date (YYYY-MM-DD).
    bookedUntil: Object.fromEntries(Object.entries(s.bookedUntil && typeof s.bookedUntil === "object" ? s.bookedUntil : {}).slice(0, 100)
      .map(([k, v]) => [str(k, 100).toLowerCase(), String(v)]).filter(([k, v]) => k && /^\d{4}-\d{2}-\d{2}$/.test(v))),
    // Date pricing: holidays and busy weeks (+) or quiet weeks (-).
    seasons: (Array.isArray(s.seasons) ? s.seasons : []).slice(0, 20).map(x => x && typeof x === "object" ? {
      name: str(x.name, 60), from: /^\d{4}-\d{2}-\d{2}$/.test(x.from) ? x.from : "", to: /^\d{4}-\d{2}-\d{2}$/.test(x.to) ? x.to : "",
      pct: Math.max(-50, Math.min(100, Math.round(Number(x.pct) || 0))) } : null).filter(x => x && x.from && x.to && x.pct).map(x => x.to < x.from ? Object.assign(x, { from: x.to, to: x.from }) : x),
    bookedUp: [...new Set((Array.isArray(s.bookedUp) ? s.bookedUp : []).slice(0, 100).map(x => str(x, 100).toLowerCase()).filter(Boolean))],
  };
  // every price id must be unique across the main page and all partner pages
  const seen = new Set();
  const uniq = v => { let x = id(v); while (seen.has(x)) x = crypto.randomBytes(5).toString("hex"); seen.add(x); return x; };
  const cleanSections = list => (Array.isArray(list) ? list : []).slice(0, 30).map(sec => ({
    id: uniq(sec.id), title: str(sec.title, 100), kind: sec.kind === "special" ? "special" : "regular", note: str(sec.note, 300),
    items: (Array.isArray(sec.items) ? sec.items : []).slice(0, 100).map(it => ({
      id: uniq(it.id), name: str(it.name, 100), detail: str(it.detail, 200),
      daily: num(it.daily, 0, 100000),
      // A weekly price must be above $0; blank, 0 or junk means "automatic" (the weekly discount).
      weekly: Number(it.weekly) > 0 && it.weekly !== "" && it.weekly != null ? num(it.weekly, 0, 1000000) : "",
      noWeekly: !!it.noWeekly, tag: str(it.tag, 40),
      ...(it.photo === undefined || it.photo === null ? {} : { photo: photoOf(it.photo) }),
    })).filter(it => it.name),
  }));
  const sections = cleanSections(input.sections);
  const reserved = new Set(["staff", "api", "vendor", "logos", "healthz", "desk", "brochure", "es", "offline", "partner", "ride"]);
  const slugs = new Set();
  const slugOf = v => str(v, 40).toLowerCase().replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "");
  const free = sl => sl && !reserved.has(sl) && !slugs.has(sl) && !!slugs.add(sl);
  const logoOf = v => LOGO_NAME.test(String(v || "")) ? String(v) : "";
  // Categories first, so a location can never take a category's link.
  const cats = (Array.isArray(input.partners) ? input.partners : []).slice(0, 50).map(p => ({
    label: str(p.label, 60), slug: slugOf(p.slug),
    ...(p.group === "leisure" || p.group === "repair" ? { group: p.group } : {}),
    headline: str(p.headline, 100), message: str(p.message, 300),
    alsoMainSpecials: !!p.alsoMainSpecials, alsoRegular: !!p.alsoRegular,
    // Only at Corwin: kept off the public website; shown on the dealership kiosk and to staff.
    ...(p.dealerOnly ? { dealerOnly: true } : {}),
    // Reservation only: the page shows vehicles and availability but no prices; customers just reserve.
    ...(p.reserveOnly ? { reserveOnly: true } : {}),
    sections: cleanSections(p.sections), _locations: Array.isArray(p.locations) ? p.locations : [],
    content: p.content ? cleanContent(p.content) : undefined,
    design: cleanDesign(p.design),
  })).filter(p => p.label && free(p.slug));
  const partners = cats.map(({ _locations, ...p }) => Object.assign(p, {
    locations: _locations.slice(0, 200).map(l => ({
      name: str(l.name, 80), slug: slugOf(l.slug), headline: str(l.headline, 100), message: str(l.message, 300),
      logo: logoOf(l.logo), useOwnPrices: !!l.useOwnPrices, sections: l.useOwnPrices ? cleanSections(l.sections) : [],
      // Staff-only details for managing the partner business (removed from the public site data).
      contact: str(l.contact, 80), phone: str(l.phone, 40), email: str(l.email, 120), notes: str(l.notes, 1000),
      active: l.active !== false, addedAt: /^\d{4}-\d{2}-\d{2}T/.test(String(l.addedAt || "")) ? String(l.addedAt) : new Date().toISOString(),
    })).filter(l => l.name && free(l.slug)),
  }));
  return { version, updatedAt: new Date().toISOString(), settings, sections, partners };
}

// What visitors may see: partner businesses without the staff-only contact details and notes.
const PRIVATE_LOCATION = ["contact", "phone", "email", "notes", "active", "addedAt"];
// What logged-out visitors get. "Only at Corwin" pages (like service rental prices) are left out,
// except for the kiosk (?for=desk), which runs at the dealership.
// After a reservation changes: more of that vehicle reserved on some day than the store owns?
function fleetWarning(r) {
  if (!r || Rates.stageOf(r) !== "reserved" || !r.pickUpDate) return {};
  const name = Rates.resItemOf(r), n = Number(Rates.fleetOf(Rates.settingsOf(site))[Rates.fleetKey(name)]) || 0;
  if (!n) return {};
  const days = Rates.resDays(r), byDay = Rates.fleetUse(requests, days[0], days.length, undefined, Rates.settingsOf(site).fleetHolds)[Rates.fleetKey(name)] || {};
  const over = days.filter(d => (byDay[d] || []).length > n);
  if (!over.length) return {};
  const most = Math.max(...over.map(d => byDay[d].length));
  return { warning: `Heads up: you have ${n} ${name} and ${most} are now reserved on ${Rates.niceDate(over[0])}${over.length > 1 ? ` (and ${over.length - 1} more day${over.length > 2 ? "s" : ""})` : ""}. It's saved, but check the Calendar.` };
}
// Days each counted vehicle is fully reserved (dates only, no customer details), for the visitor estimate.
function availNow() {
  const st = Rates.settingsOf(site);
  return st.autoFull === false ? { full: {}, last: {}, tracked: [] } : Rates.availability(requests, st, Rates.storeNow().iso, 180);
}
// Busy-day pricing: each counted vehicle's booked share per day for the next 180 days, only when it's on,
// and only the days at or above the lowest step (no booking details, just the share).
function busyNow() {
  const st = Rates.settingsOf(site), sg = Rates.surgeOf(st); if (!sg) return undefined;
  const all = Rates.busyShare(requests, st, Rates.storeNow().iso, 180), min = sg.steps[0].at / 100, out = {};
  for (const [k, row] of Object.entries(all)) { const r = {}; for (const [d, v] of Object.entries(row)) if (v >= min) r[d] = v; if (Object.keys(r).length) out[k] = r; }
  return out;
}
// Free cars today per counted vehicle, for specials that show "only while at least N are free".
const freeNow = () => Rates.freeToday(requests, Rates.settingsOf(site));
// Live Boulder weather for the website's decorations (Staff → Business info → Page decorations).
const weather = require("./src/weather").createWeather();
if (process.env.WEATHER !== "0") weather.start();
function publicSite(s, forDesk) {
  const a = availNow(), settings = Object.assign({}, s.settings, { fullDates: a.full, lastDates: a.last, trackedFleet: a.tracked, freeNow: freeNow(), busyDays: busyNow(),
    ...(s.settings && s.settings.models && Object.keys(s.settings.models).length ? { modelLeft: Rates.modelLeft(requests, Rates.settingsOf(s), Rates.storeNow().iso, 180) } : {}) });
  { const w = weather.current(); if (w && settings.decor !== "off" && settings.liveWeather !== false) settings.weatherNow = { kind: w.kind, windy: w.windy, mph: w.mph }; }
  settings.promos = Rates.promosOf(settings).filter(p => !["paused", "ended"].includes(Rates.promoState(p)));
  delete settings.fleetHolds; delete settings.dayMarks; // staff notes stay off the website; the result is in fullDates/lastDates
  return Object.assign({}, s, { settings, partners: (s.partners || []).filter(c => forDesk || !c.dealerOnly).map(c => Object.assign({}, c, {
    locations: (c.locations || []).map(l => Object.fromEntries(Object.entries(l).filter(([k]) => !PRIVATE_LOCATION.includes(k)))),
  })) });
}
// Is this page (or the category of this business) set to "Only at Corwin"?
function dealerOnly(slug) {
  const p = Rates.partnerOf(site, slug);
  const c = p && (p.kind === "location" ? p.category : p);
  return !!(c && c.dealerOnly);
}
// The referral snapshot kept on a request (see docs/partner-report.md).
function refSnapshot(slug) {
  const r = Rates.refOf(site, slug);
  return r.slug ? { slug: r.slug, name: r.name, category: r.category, categoryName: r.categoryName, group: r.group } : null;
}
// Vehicle options from a request form or the quote builder, priced with today's prices (estimates).
// Staff quotes can use any price (main, category or location); visitors only their page's.
function cleanOptions(list, source, staff = false) {
  const view = staff ? Rates.staffView(site) : Rates.pageView(site, source);
  const st = staff ? Rates.settingsOf(view) : Object.assign({}, Rates.settingsOf(view), { busyDays: busyNow() }); // busy days, as the website showed
  return (Array.isArray(list) ? list : []).slice(0, 10).map(o => {
    // Staff quotes can use a custom price and choose which fees apply.
    const custom = staff && o.custom && typeof o.custom === "object" && Number(o.custom.daily) > 0 ? {
      id: "custom", name: str(o.custom.name, 60) || "Custom price", detail: "", daily: num(o.custom.daily, 0, 100000),
      weekly: Number(o.custom.weekly) > 0 ? num(o.custom.weekly, 0, 1000000) : "", noWeekly: o.custom.noWeekly === true, tag: "",
    } : null;
    const f = custom ? { item: custom, section: { title: "Custom price", kind: "custom" } } : Rates.findItem(view, String(o.itemId));
    if (!f) return null;
    const asksFrom = o.mode === "dates" && /^\d{4}-\d{2}-\d{2}$/.test(o.start) ? (o.end && o.end < o.start ? o.end : o.start) : "";
    if (!staff && Rates.isBookedUp(st, f.item, asksFrom)) return null; // booked up: customers can't ask for it (until its "available again" date)
    const fees = staff && o.fees && typeof o.fees === "object" ? {
      off: (Array.isArray(o.fees.off) ? o.fees.off : []).slice(0, 250).map(x => str(x, 24)),
      extra: (Array.isArray(o.fees.extra) ? o.fees.extra : []).slice(0, 200).map(cleanFee).filter(Boolean),
    } : null;
    let dates = o.mode === "dates" && /^\d{4}-\d{2}-\d{2}$/.test(o.start) && /^\d{4}-\d{2}-\d{2}$/.test(o.end) && !isNaN(Rates.parseDate(o.start)) && !isNaN(Rates.parseDate(o.end));
    // Return before pick-up: swap them, so staff see the dates the right way round.
    if (dates && o.end < o.start) o = Object.assign({}, o, { start: o.end, end: o.start });
    const days = dates ? Rates.daysBetween(o.start, o.end) : Rates.cleanDays(o.days);
    // The special the customer picked, if it's showing right now and fits (owner's rule: sent while it's
    // on = its price, any dates; a package only for exactly its length). No pick sent (the kiosk): the best one.
    let promo = null, group = null;
    if (!staff) {
      const live = Object.assign({}, site, { settings: Object.assign({}, site.settings, { freeNow: freeNow() }) });
      promo = o.promoId === undefined ? Rates.promoFor(live, source, f.item, new Date(), days)
        : Rates.promosFit(live, source, f.item).find(p => p.id === String(o.promoId) && Rates.promoApplies(p, days)) || null;
      group = Rates.groupsOf(site.settings).find(g => g.id === String(o.groupId || "")) || null;
      if (promo && group && !site.settings.discountStack) promo = null; // one per rental: their group discount (they picked it last)
    }
    // By days (no dates picked): date pricing counts from tomorrow's pick-up, as the estimate shows.
    const priced = Rates.priceFor(f.item, days, st, fees || undefined, dates ? o.start : (staff ? "" : Rates.daysStart()), [promo, Rates.groupDisc(group)].filter(Boolean));
    return {
      itemId: f.item.id, itemName: f.item.name, section: f.section.title, model: str(o.model, 60),
      mode: dates ? "dates" : "days", start: dates ? o.start : "", end: dates ? o.end : "", days,
      ...(dates && /^\d{2}:\d{2}$/.test(o.startTime || "") ? { startTime: o.startTime } : {}), ...(dates && /^\d{2}:\d{2}$/.test(o.endTime || "") ? { endTime: o.endTime } : {}),
      total: priced.total,
      ...(priced.promo ? { promo: { id: promo.id, name: promo.name, deal: Rates.promoDeal(promo) } } : {}),
      ...(priced.group ? { group: { id: group.id, name: group.name, pct: group.pct, idNote: group.idNote } } : {}),
      ...(priced.saved ? { saved: priced.saved } : {}),
      ...(custom ? { custom: { name: custom.name, daily: custom.daily, weekly: custom.weekly, noWeekly: custom.noWeekly } } : {}),
      ...(fees && (fees.off.length || fees.extra.length) ? { fees } : {}),
    };
  }).filter(Boolean);
}

/* ---------- static files ---------- */
const LOGO_NAME = /^[a-f0-9]{16}\.(png|jpg|webp)$/;
const LOGO_DIR = path.join(DATA_DIR, "logos");
// Screenshots customers send with a price-match request. Staff-only; removed with the request.
const PROOF_DIR = path.join(DATA_DIR, "proofs");
const PROOF_NAME = /^[a-f0-9]{16}\.(png|jpg|webp)$/;
function imageFromDataUrl(dataUrl, maxBytes) {
  const mt = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!mt) return { error: "bad_image" };
  const buf = Buffer.from(mt[2], "base64");
  if (buf.length > maxBytes) return { error: "too_big" };
  const ok = mt[1] === "png" ? buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    : mt[1] === "jpeg" ? buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))
    : buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP";
  if (!ok) return { error: "bad_image" };
  return { buf, ext: mt[1] === "jpeg" ? "jpg" : mt[1] };
}
const removeProof = file => { if (PROOF_NAME.test(String(file || ""))) fs.rm(path.join(PROOF_DIR, file), { force: true }, () => {}); };
const TYPES = { ".webmanifest": "application/manifest+json", ".jpg": "image/jpeg", ".webp": "image/webp", ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8" };
// Cloudflare keeps scripts and styles for hours. Each version of the site links them as
// /file.js?v=<fingerprint of all of them>, so an update always loads the new files.
const ASSET_VERSION = (() => {
  const h = crypto.createHash("sha1");
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).forEach(e => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full); else if (/\.(js|css)$/.test(e.name)) h.update(e.name).update(fs.readFileSync(full));
  });
  walk(PUBLIC_DIR);
  return h.digest("hex").slice(0, 10);
})();
// Swap the visitor page's placeholder title and description for this page's search tags.
function withSeo(html, slug, found, lang = "en") {
  try {
    if (lang === "es") html = html.replace('<html lang="en">', '<html lang="es">');
    return html.replace(/<title>[\s\S]*?<\/title>\s*<meta name="description"[^>]*>/, () => seo.head(site, slug, found, lang));
  } catch (e) { console.error("Search tags failed:", e.message); return html; }
}
// cache: "forever" for files whose address changes when they do (?v= assets, uploaded photos).
async function serveFile(res, file, status = 200, transform, cache) {
  try {
    let body = await fsp.readFile(file);
    const ext = path.extname(file);
    if (ext === ".html") body = body.toString("utf8").replace(/(src|href)="(\/[^"?#:]+\.(?:js|css))"/g, `$1="$2?v=${ASSET_VERSION}"`);
    if (transform) body = transform(body);
    const cc = ext === ".html" ? "no-cache" : cache === "forever" ? "public, max-age=31536000, immutable" : cache === "week" ? "public, max-age=604800" : "public, max-age=300";
    send(res, status, body, { "Content-Type": TYPES[ext] || "application/octet-stream", "Cache-Control": cc });
  } catch { send(res, 404, "Not found", { "Content-Type": "text/plain" }); }
}

/* ---------- routes ---------- */
async function handle(req, res) {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const m = req.method;

  // A business asking to become a rental partner (the /partner page).
  if (p === "/api/partner-kinds" && m === "GET") return json(res, 200, { kinds: signupKinds() });
  if (p === "/api/partner-signup" && m === "POST") {
    if (site.settings.visitorSiteOn === false) return json(res, 403, { error: "site_off" });
    if (limited("signup:" + clientIp(req), 5, 3600e3)) return json(res, 429, { error: "rate_limited" });
    const b = await readBody(req, 2_300_000); // room for one picture (logo or photo)
    if (b.website) return json(res, 200, { ok: true }); // spam trap field
    const business = str(b.business, 100), contact = str(b.contact, 80), phone = str(b.phone, 40), email = str(b.email, 120);
    if (!business || !contact) return json(res, 400, { error: "missing", message: "Please give your business name and your name." });
    const phoneOk = phone.replace(/\D/g, "").length >= 7, emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    if (!phoneOk && !emailOk) return json(res, 400, { error: "bad_contact", message: "Please give a phone number or email we can reach you at." });
    const kinds = signupKinds(), kind = kinds.some(k => k.slug === str(b.kind, 40)) ? str(b.kind, 40) : "other";
    const s = { id: crypto.randomBytes(6).toString("hex"), createdAt: new Date().toISOString(), status: "new",
      business, kind, kindOther: kind === "other" ? str(b.kindOther, 60) : "", contact, role: str(b.role, 60), phone, email,
      address: str(b.address, 200), volume: str(b.volume, 40), message: str(b.message, 1000) };
    // Their logo or a photo (optional). Kept private (staff only) until staff approve the sign-up.
    if (b.picture) {
      const img = imageFromDataUrl(b.picture, 1_500_000);
      if (img.error === "too_big") return json(res, 400, { error: "too_big", message: "That picture is too big (over 1.5 MB). Please use a smaller one." });
      if (img.error) return json(res, 400, { error: "bad_image", message: "That picture isn't a PNG, JPG or WebP image." });
      fs.mkdirSync(SIGNUP_PIC_DIR, { recursive: true });
      s.picture = `${s.id}.${img.ext}`;
      await fsp.writeFile(path.join(SIGNUP_PIC_DIR, s.picture), img.buf);
    }
    signups.unshift(s);
    for (const old of signups.slice(500)) if (old.picture) fs.rm(path.join(SIGNUP_PIC_DIR, old.picture), { force: true }, () => {});
    signups = signups.slice(0, 500);
    await writeJson(FILES.signups, signups);
    const kindName = kind === "other" ? (s.kindOther || "Other business") : (kinds.find(k => k.slug === kind) || {}).label;
    leadAlerts.send(`New partner sign-up: ${business} (${kindName})`,
      [`A business wants to become a rental partner.`, ``, `Business: ${business}`, `Type: ${kindName}`, `Contact: ${contact}${s.role ? ` (${s.role})` : ""}`,
        phone ? `Phone: ${phone}` : "", email ? `Email: ${email}` : "", s.address ? `Address: ${s.address}` : "", s.volume ? `Rentals a month: ${s.volume}` : "",
        s.message ? `\nMessage:\n${s.message}` : "", ``, `Approve it in Staff → Links to create their page and brochure.`].filter(x => x !== "").join("\n"),
      `New partner sign-up: ${business}, ${contact}${phone ? ", " + phone : ""}`).catch(() => {});
    return json(res, 200, { ok: true });
  }
  // Dealerware's servers send contract messages here (checked by the password in its header).
  if (p === "/api/dealerware") {
    if (limited("dw:" + clientIp(req), 600, 3600e3)) return json(res, 429, { ok: false, error: "too_many" });
    if (m !== "GET" && m !== "POST" && m !== "PUT") return json(res, 405, { ok: false });
    const [status, body] = await dealerware.handle(req, url);
    return json(res, status, body);
  }
  if (p.startsWith("/api/")) {
    // Writes must come from our own pages (blocks cross-site form posts).
    if (m !== "GET") {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return json(res, 403, { error: "bad_origin" });
    }
    const user = currentUser(req);
    const needUser = () => { if (!user) { json(res, 401, { error: "login_required" }); return true; } return false; };

    if (p === "/api/site" && m === "GET") {
      if (user) return json(res, 200, site);
      // The dealership kiosk gets "Only at Corwin" prices once the tablet is unlocked with the passcode.
      const forDesk = url.searchParams.get("for") === "desk", open = forDesk && kioskPass.unlocked(getCookie(req, kioskPass.COOKIE));
      return json(res, 200, Object.assign(publicSite(site, open), forDesk && !open ? { kioskLocked: true } : {}));
    }
    // Anonymous button-tap counts (Call, Start your rental...) for the weekly review.
    if (p === "/api/usage/step" && m === "POST") {
      if (limited("step:" + clientIp(req), 120, 3600e3)) return json(res, 200, { ok: false });
      const b = await readBody(req, 500);
      const page = str(b.page, 60), slug = page.split(":")[1];
      if (slug !== "main" && !Rates.partnerOf(site, slug)) return json(res, 200, { ok: false });
      const ok = usage.step(req, page, str(b.step, 20), { staff: staffBrowser(req) });
      if (ok && b.step !== "landed") usage.visit(req, b, "step", str(b.step, 20), page, { staff: staffBrowser(req) });
      return json(res, 200, { ok });
    }
    if (p === "/api/usage/tap" && m === "POST") {
      if (limited("tap:" + clientIp(req), 200, 3600e3)) return json(res, 200, { ok: false });
      const b = await readBody(req, 500);
      const page = str(b.page, 60), [kind, slug] = page.split(":");
      if (slug !== "main" && !Rates.partnerOf(site, slug)) return json(res, 200, { ok: false });
      const ok = usage.tap(req, page, str(b.key, 20), { staff: staffBrowser(req) });
      if (ok) usage.visit(req, b, "tap", str(b.key, 20), page, { staff: staffBrowser(req) });
      return json(res, 200, { ok });
    }
    // A page opened, or the visitor leaving it: keeps one visit in order (see src/usage.js).
    if (p === "/api/usage/visit" && m === "POST") {
      if (limited("visit:" + clientIp(req), 200, 3600e3)) return json(res, 200, { ok: false });
      const b = await readBody(req, 500);
      const page = str(b.page, 60), slug = page.split(":")[1];
      if (slug !== "main" && !Rates.partnerOf(site, slug)) return json(res, 200, { ok: false });
      return json(res, 200, { ok: usage.visit(req, b, b.left ? "left" : "view", "", page, { staff: staffBrowser(req), host: req.headers.host }) });
    }
    // Unlock this tablet as the dealership kiosk.
    if (p === "/api/kiosk/unlock" && m === "POST") {
      if (limited("kiosk:" + clientIp(req), 10, 15 * 60e3)) return json(res, 429, { error: "rate_limited" });
      const b = await readBody(req, 2000);
      if (!kioskPass.isSet()) return json(res, 200, { ok: true });
      if (!kioskPass.check(b && b.code)) { console.warn("Wrong kiosk passcode entered."); return json(res, 401, { error: "wrong_code" }); }
      console.log("A tablet was unlocked as the dealership kiosk.");
      return json(res, 200, { ok: true }, { "Set-Cookie": kioskPass.cookie(isHttps(req)) });
    }
    // Staff: set, change or remove the dealership kiosk passcode.
    if (p === "/api/kiosk/pass") {
      // The kiosk lock protects service pricing, so only admins manage it. (needAdmin is defined
      // later as a const, so the check is inlined here to stay in scope.)
      if (needUser()) return;
      if (!isAdmin(user)) return json(res, 403, { error: "admin_only", message: "Only admins can change the kiosk passcode." });
      if (m === "GET") return json(res, 200, { set: kioskPass.isSet(), setAt: kioskPass.setAt() });
      if (m === "DELETE") { kioskPass.clear(); console.warn(`${user} turned off the kiosk passcode.`); return json(res, 200, { set: false }); }
      if (m === "POST") {
        const b = await readBody(req, 2000);
        if (!kioskPass.valid(b && b.code)) return json(res, 400, { error: "bad_code", message: "Use 4 to 12 letters or numbers." });
        kioskPass.set(b.code);
        console.warn(`${user} set a new kiosk passcode. Every kiosk tablet needs the new code.`);
        return json(res, 200, { set: true, setAt: kioskPass.setAt() });
      }
    }
    // Weekly review: anonymous counts, only with the report key from staff → Server.
    if (p === "/api/usage-summary" && m === "GET") {
      if (limited("usage:" + clientIp(req), 30, 3600e3)) return json(res, 429, { error: "rate_limited" });
      if (!usage.keyOk(req.headers["x-report-token"])) return json(res, 401, { error: "bad_key", message: "Add the report key from staff → Server as the X-Report-Token header." });
      return json(res, 200, usage.summary(site, requests, url.searchParams.get("days")));
    }

    if (p === "/api/site" && m === "PUT") {
      if (needUser()) return;
      const body = await readBody(req, 500_000);
      if (body.version !== site.version) return json(res, 409, { error: "conflict", message: "Prices changed since you opened them." });
      // Every price customers can see needs a daily price above $0 (a $0 price would quote the rental as free).
      const allItems = [...(body.sections || []), ...(body.partners || []).flatMap(c => [...(c.sections || []), ...(c.locations || []).flatMap(l => l.sections || [])])].flatMap(sec => (sec && sec.items) || []);
      const free = allItems.find(it => it && !(Number(it.daily) > 0));
      if (free) return json(res, 400, { error: "bad_price", message: `"${String(free.name || "A vehicle").slice(0, 60)}" needs a daily price above $0.` });
      const before = site.settings || {};
      site = cleanSite(body, (site.version || 0) + 1);
      if (!isAdmin(user)) for (const k of ["visitorSiteOn", "requestsOn", "offlineMessage"]) site.settings[k] = k === "offlineMessage" ? (before[k] || "") : before[k] !== false;
      await writeJson(FILES.site, site);
      return json(res, 200, site);
    }

    if (p === "/api/login" && m === "POST") {
      if (limited("login:" + clientIp(req), 10, 15 * 60e3)) return json(res, 429, { error: "rate_limited" });
      syncUsers();
      const body = await readBody(req, 2000);
      const u = users.find(x => x.username === String(body.username || "").trim().toLowerCase());
      const ok = u ? checkPassword(u, String(body.password || "")) : (checkPassword(DUMMY, "x"), false);
      if (!ok) return json(res, 401, { error: "bad_login" });
      // Two-step login: the password was right; now the 6-digit code from their phone.
      if (twoStepOn(u)) {
        if (!String(body.code || "").trim()) return json(res, 401, { error: "code_needed" });
        const st = totp.check(u.totp.secret, body.code, u.totp.last ?? -1);
        if (st < 0) return json(res, 401, { error: "bad_code" });
        u.totp.last = st; await writeJson(FILES.users, users);
      }
      const token = newSession(u.username);
      const devCookie = await noteDevice(req, u).catch(e => { console.error(`Couldn't note the login device: ${e.message}`); return null; });
      return json(res, 200, { username: u.username, admin: isAdmin(u.username) }, { "Set-Cookie": [sessionCookie(req, token, SESSION_HOURS * 3600), staffMarkCookie(req), ...(devCookie ? [devCookie] : [])] });
    }
    if (p === "/api/logout" && m === "POST") {
      const t = getCookie(req, "sid"); if (t) { sessions.delete(tokenHash(t)); saveSessions(); }
      return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req, "", 0) });
    }
    if (p === "/api/me" && m === "GET") {
      if (needUser()) return;
      return json(res, 200, { username: user, admin: isAdmin(user) });
    }

    if (p === "/api/requests" && m === "POST") {
      if (site.settings.visitorSiteOn === false || site.settings.requestsOn === false) return json(res, 403, { error: "requests_off" });
      const b = await readBody(req, 2_600_000);
      // A desk (lobby tablet or front desk) serves many guests from one place, so it gets more sends per hour.
      const desk = b.desk === true;
      if (limited((desk ? "desk:" : "req:") + clientIp(req), desk ? 40 : 8, 3600e3)) return json(res, 429, { error: "rate_limited" });
      if (b.company) return json(res, 200, { ok: true }); // spam trap field
      const name = str(b.name, 80), phone = str(b.phone, 40), email = str(b.email, 120);
      if (!name || (!phone && !email)) return json(res, 400, { error: "missing_contact" });
      // We need a way to reach them: a phone with at least 7 digits, or an email that looks like one.
      const phoneOk = phone.replace(/\D/g, "").length >= 7, emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (!phoneOk && !emailOk) return json(res, 400, { error: "bad_contact" });
      let source = str(b.source, 40).toLowerCase().replace(/[^a-z0-9-]/g, "");
      if (!Rates.partnerOf(site, source)) source = "";
      const options = cleanOptions(b.options, source);
      // "Just asking for information" from a desk may come without a vehicle picked.
      const infoOnly = desk && b.info === true;
      // "Call me back" from the website: a name and a phone number are enough; staff call them.
      const callback = !desk && b.callback === true;
      if (callback && phone.replace(/\D/g, "").length < 7) return json(res, 400, { error: "bad_contact" });
      if (!options.length && !callback && !(infoOnly && str(b.message, 1000))) return json(res, 400, { error: infoOnly ? "missing_question" : "no_options" });
      // Price match: the other company's total, where they saw it, and an optional screenshot.
      let match = null;
      if (b.match && typeof b.match === "object" && Rates.settingsOf(site).priceMatchNote) {
        const total = num(b.match.total, 0, 100000);
        const company = str(b.match.company, 60);
        if (!company || !total) return json(res, 400, { error: "match_incomplete" });
        match = { company, total, url: /^https?:\/\//.test(str(b.match.url, 500)) ? str(b.match.url, 500) : "" };
        if (b.match.proof) {
          const img = imageFromDataUrl(b.match.proof, 2_000_000);
          if (img.error) return json(res, 400, { error: img.error === "too_big" ? "proof_too_big" : "proof_bad" });
          fs.mkdirSync(PROOF_DIR, { recursive: true });
          match.proof = `${crypto.randomBytes(8).toString("hex")}.${img.ext}`;
          await fsp.writeFile(path.join(PROOF_DIR, match.proof), img.buf);
        }
      }
      const now = new Date().toISOString(), st = Rates.settingsOf(site);
      const ref = refSnapshot(source);
      requests.unshift({
        id: crypto.randomBytes(6).toString("hex"), createdAt: now, status: "new",
        name, phone, email, message: str(b.message, 1000), source,
        ...(Rates.heardLabel(str(b.heard, 20)) ? { heard: str(b.heard, 20) } : {}),
        ...(Rates.reserveOnly(site, source) ? { reserveOnly: true } : {}), // sent from a "Reservation only" page (no prices shown) // "How did you hear about us?" (optional)
        ready: b.ready === true, ...(match ? { match } : {}),
        ...(callback ? { callback: true, bestTime: ["morning", "afternoon", "evening"].includes(b.bestTime) ? b.bestTime : "anytime" } : {}),
        ...(!desk && b.lang === "es" ? { lang: "es" } : {}), // sent from the Spanish website: call back in Spanish
        // Desk: rides are arranged by phone, so "I need the shuttle" counts even while the online shuttle link is off.
        shuttle: desk ? b.ride === "shuttle" : b.shuttle === true && st.shuttleOn !== false && !!st.shuttleUrl,
        stage: "inquiry", history: [{ stage: "inquiry", at: now, by: "customer" }], origin: desk ? "desk" : "web", ...(ref ? { ref } : {}),
        ...(desk ? {
          info: infoOnly, lang: b.lang === "es" ? "es" : "en",
          reason: ["leisure", "service"].includes(b.reason) ? b.reason : "",
          helper: str(b.helper, 80), helperRole: b.helperRole === "advisor" ? "advisor" : "staff",
          ride: ["shuttle", "own", "here"].includes(b.ride) ? b.ride : "", pickup: b.ride === "shuttle" ? str(b.pickup, 200) : "",
        } : {}),
        combined: !!b.combined && options.length > 1, options,
      });
      for (const old of requests.slice(2000)) removeProof(old.match && old.match.proof);
      requests = requests.slice(0, 2000);
      await writeJson(FILES.requests, requests);
      leadAlerts.newRequest(requests[0], site, Rates.earlierRequests(requests, requests[0])); // tell staff right away (doesn't hold up the reply)
      return json(res, 200, { ok: true });
    }
    // A quote staff gave by phone or in person, logged from the Quote Builder so the report counts it.
    if (p === "/api/requests/log" && m === "POST") {
      if (needUser()) return;
      const b = await readBody(req, 1_000_000); // room for many fees on many options
      const name = str(b.name, 80);
      if (!name) return json(res, 400, { error: "missing_name", message: "Enter the customer's name." });
      let source = str(b.source, 40).toLowerCase();
      if (source && !Rates.partnerOf(site, source)) return json(res, 400, { error: "bad_source", message: "That partner page doesn't exist anymore." });
      const options = cleanOptions(b.options, source, true);
      if (!options.length) return json(res, 400, { error: "no_options", message: "Add at least one vehicle to the quote." });
      const now = new Date().toISOString(), ref = refSnapshot(source);
      const r = {
        id: crypto.randomBytes(6).toString("hex"), createdAt: now, status: "new",
        name, phone: str(b.phone, 40), email: str(b.email, 120), message: str(b.message, 1000), source,
        ready: false, shuttle: b.shuttle === true, stage: "quoted", origin: "staff",
        history: [{ stage: "inquiry", at: now, by: user }, { stage: "quoted", at: now, by: user }], ...(ref ? { ref } : {}),
        combined: !!b.combined && options.length > 1, options,
      };
      requests.unshift(r);
      for (const old of requests.slice(2000)) removeProof(old.match && old.match.proof);
      requests = requests.slice(0, 2000);
      await writeJson(FILES.requests, requests);
      console.log(`${user} logged a quote for the partner report (${ref ? ref.name : "no partner"}).`);
      return json(res, 200, { ok: true, request: r });
    }
    if (p === "/api/requests" && m === "GET") {
      if (needUser()) return;
      return json(res, 200, { requests });
    }
    const rm = p.match(/^\/api\/requests\/([a-f0-9]{1,40})$/);
    if (rm && (m === "PATCH" || m === "DELETE")) {
      if (needUser()) return;
      const r = requests.find(x => x.id === rm[1]);
      if (!r) return json(res, 404, { error: "not_found" });
      if (m === "DELETE") { requests = requests.filter(x => x !== r); removeProof(r.match && r.match.proof); }
      else {
        const b = await readBody(req, 2000);
        if ("status" in b) r.status = b.status === "done" ? "done" : "new";
        if ("shuttle" in b) r.shuttle = b.shuttle === true;
        if (b.reviewAsked === true) r.reviewAskedAt = new Date().toISOString(); // a review request was sent (by staff)
        if ("source" in b) {
          const src = str(b.source, 40).toLowerCase();
          if (src && !Rates.partnerOf(site, src)) return json(res, 400, { error: "bad_source", message: "That partner page doesn't exist anymore." });
          r.source = src; const ref = refSnapshot(src); if (ref) r.ref = ref; else delete r.ref;
        }
        if ("stage" in b) {
          if (!Rates.STAGES.includes(b.stage)) return json(res, 400, { error: "bad_stage" });
          if (b.stage === "completed") {
            // Completed rentals need the real numbers from the contract, never the estimate.
            const days = Number(b.rentalDays), revenue = Number(b.revenue);
            if (!Number.isInteger(days) || days < 1 || days > 365) return json(res, 400, { error: "bad_days", message: "Enter the rental days from the contract (1 to 365)." });
            if (!Number.isFinite(revenue) || revenue < 0 || revenue > 1_000_000 || String(b.revenue).trim() === "") return json(res, 400, { error: "bad_revenue", message: "Enter the confirmed total charged, from the contract." });
            r.rentalDays = days; r.revenue = Math.round(revenue * 100) / 100;
          } else { delete r.rentalDays; delete r.revenue; }
          if (Rates.stageOf(r) !== b.stage || b.stage === "completed") {
            if (!r.history) r.history = [{ stage: "inquiry", at: r.createdAt, by: r.origin === "staff" ? "" : "customer" }];
            r.history.push({ stage: b.stage, at: new Date().toISOString(), by: user });
            r.history = r.history.slice(-30);
          }
          r.stage = b.stage;
          if (b.stage === "canceled" && Rates.LOST_REASONS[b.lostReason]) r.lostReason = b.lostReason; else if (b.stage !== "canceled") delete r.lostReason;
          if (b.stage === "completed" || b.stage === "canceled") r.status = "done";
          // Reserved: start with the dates they asked for (if any), so the morning list knows the day.
          if (b.stage === "reserved" && !r.pickUpDate) { const o = (r.options || []).find(x => x.start && x.end); if (o) { r.pickUpDate = o.start; r.returnDate = o.end; } }
          if (b.stage === "reserved" && !r.resItem && r.options && r.options[0]) r.resItem = str(r.options[0].itemName, 80);
        }
        // Pick-up and return dates (Reserved requests): shown in the morning list on the day.
        // (Checked first, so a wrong date changes nothing.)
        const ISO = /^\d{4}-\d{2}-\d{2}$/, next = { pickUpDate: r.pickUpDate, returnDate: r.returnDate };
        for (const k of ["pickUpDate", "returnDate"]) if (k in b) {
          if (b[k] === "" || b[k] === null) next[k] = undefined;
          else if (ISO.test(String(b[k])) && !isNaN(Date.parse(b[k]))) next[k] = String(b[k]);
          else return json(res, 400, { error: "bad_date", message: "Use a real date." });
        }
        if (next.pickUpDate && next.returnDate && next.returnDate < next.pickUpDate) return json(res, 400, { error: "bad_dates", message: "The return date is before the pick-up date." });
        for (const k of ["pickUpDate", "returnDate"]) if (next[k]) r[k] = next[k]; else delete r[k];
        if ("resItem" in b) { const v = str(b.resItem, 80); if (v) r.resItem = v; else delete r.resItem; }
      }
      await writeJson(FILES.requests, requests);
      return json(res, 200, { ok: true, ...(m === "PATCH" ? fleetWarning(requests.find(x => x.id === rm[1])) : {}) });
    }

    const needAdmin = () => { if (needUser()) return true; if (!isAdmin(user)) { json(res, 403, { error: "admin_only", message: "Only admins can do that." }); return true; } return false; };
    if (p === "/api/users" && m === "GET") {
      if (needAdmin()) return;
      return json(res, 200, { users: users.map(u => ({ username: u.username, createdAt: u.createdAt, admin: u.admin !== false, twoStep: twoStepOn(u) })) });
    }
    if (p === "/api/users" && m === "POST") {
      if (needAdmin()) return;
      const b = await readBody(req, 2000);
      const username = String(b.username || "").trim().toLowerCase(), password = String(b.password || "");
      if (!/^[a-z0-9._-]{2,40}$/.test(username)) return json(res, 400, { error: "bad_username", message: "Use 2–40 letters, numbers, dots, dashes or underscores." });
      if (password.length < 10) return json(res, 400, { error: "weak_password", message: "Password must be at least 10 characters." });
      if (users.some(u => u.username === username)) return json(res, 400, { error: "exists", message: "That username is taken." });
      users.push({ username, ...hashPassword(password), admin: !!b.admin, createdAt: new Date().toISOString() });
      await writeJson(FILES.users, users);
      return json(res, 200, { ok: true });
    }
    const um = p.match(/^\/api\/users\/([a-z0-9._-]{2,40})$/);
    if (um && m === "PATCH") {
      if (needAdmin()) return;
      if (um[1] === user) return json(res, 400, { error: "self", message: "You can't change your own admin access." });
      const u = users.find(x => x.username === um[1]);
      if (!u) return json(res, 404, { error: "not_found" });
      const b = await readBody(req, 1000);
      u.admin = !!b.admin;
      await writeJson(FILES.users, users);
      console.log(`${user} ${u.admin ? "made" : "removed"} admin access for ${u.username}.`);
      return json(res, 200, { ok: true });
    }
    if (um && m === "DELETE") {
      if (needAdmin()) return;
      if (um[1] === user) return json(res, 400, { error: "self", message: "You can't remove your own account." });
      users = users.filter(u => u.username !== um[1]);
      await writeJson(FILES.users, users);
      for (const [k, s] of sessions) if (s.username === um[1]) sessions.delete(k);
      saveSessions();
      return json(res, 200, { ok: true });
    }
    /* Two-step login for your own account: turn on (scan a QR code, type a code to confirm) or off. */
    if (p === "/api/two-step" && m === "GET") {
      if (needUser()) return;
      return json(res, 200, { on: twoStepOn(users.find(x => x.username === user)) });
    }
    if (p === "/api/two-step/setup" && m === "POST") {
      if (needUser()) return;
      const u = users.find(x => x.username === user);
      if (twoStepOn(u)) return json(res, 400, { error: "already_on", message: "Two-step login is already on." });
      u.totpPending = { secret: totp.newSecret(), at: Date.now() };
      await writeJson(FILES.users, users);
      const issuer = (Rates.settingsOf(site).businessName || "Rentals") + " staff";
      return json(res, 200, { secret: u.totpPending.secret, uri: totp.uri(u.totpPending.secret, user, issuer) });
    }
    if (p === "/api/two-step/confirm" && m === "POST") {
      if (needUser()) return;
      if (limited("2step:" + user, 10, 15 * 60e3)) return json(res, 429, { error: "rate_limited", message: "Too many tries. Wait a few minutes." });
      const u = users.find(x => x.username === user), b = await readBody(req, 500);
      if (!u.totpPending || Date.now() - u.totpPending.at > 30 * 60e3) return json(res, 400, { error: "expired", message: "That setup expired. Start again." });
      const st = totp.check(u.totpPending.secret, b.code);
      if (st < 0) return json(res, 400, { error: "bad_code", message: "That code didn't match. Check the phone's time is set automatically, and type the newest code." });
      u.totp = { secret: u.totpPending.secret, on: true, last: st, since: new Date().toISOString() }; delete u.totpPending;
      await writeJson(FILES.users, users);
      console.log(`${user} turned on two-step login.`);
      return json(res, 200, { on: true });
    }
    if (p === "/api/two-step/off" && m === "POST") {
      if (needUser()) return;
      if (limited("2step:" + user, 10, 15 * 60e3)) return json(res, 429, { error: "rate_limited", message: "Too many tries. Wait a few minutes." });
      const u = users.find(x => x.username === user), b = await readBody(req, 2000);
      if (!checkPassword(u, String(b.password || ""))) return json(res, 400, { error: "bad_password", message: "Password is wrong." });
      if (twoStepOn(u) && totp.check(u.totp.secret, b.code, u.totp.last ?? -1) < 0) return json(res, 400, { error: "bad_code", message: "That code didn't match." });
      delete u.totp; delete u.totpPending;
      await writeJson(FILES.users, users);
      console.log(`${user} turned off two-step login.`);
      return json(res, 200, { on: false });
    }
    const tm = p.match(/^\/api\/users\/([a-z0-9._-]{2,40})\/two-step$/);
    if (tm && m === "DELETE") { // an admin resets it for someone who lost their phone
      if (needAdmin()) return;
      const u = users.find(x => x.username === tm[1]); if (!u) return json(res, 404, { error: "not_found" });
      delete u.totp; delete u.totpPending;
      await writeJson(FILES.users, users);
      for (const [k, s2] of sessions) if (s2.username === u.username) sessions.delete(k); saveSessions();
      console.log(`${user} reset two-step login for ${u.username}.`);
      return json(res, 200, { ok: true });
    }
    if (p === "/api/password" && m === "POST") {
      if (needUser()) return;
      const b = await readBody(req, 2000);
      const u = users.find(x => x.username === user);
      if (!checkPassword(u, String(b.current || ""))) return json(res, 400, { error: "bad_password", message: "Current password is wrong." });
      if (String(b.next || "").length < 10) return json(res, 400, { error: "weak_password", message: "New password must be at least 10 characters." });
      Object.assign(u, hashPassword(String(b.next)));
      await writeJson(FILES.users, users);
      return json(res, 200, { ok: true });
    }
    /* ----- Server tab (admins only) ----- */
    /* ----- Price check (staff) ----- */
    if (p === "/api/pricechecks" && m === "GET") {
      if (needUser()) return;
      return json(res, 200, pricechecks);
    }
    if (p === "/api/pricechecks" && m === "POST") {
      if (needUser()) return;
      const b = await readBody(req, 5000);
      const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
      const company = str(b.company, 40);
      const f = Rates.findItem(Rates.staffView(site), String(b.itemId || ""));
      const total = num(b.theirTotal, 0, 100000);
      if (!company) return json(res, 400, { error: "bad", message: "Pick the company you checked." });
      if (!f) return json(res, 400, { error: "bad", message: "Pick which of our vehicles it compares to." });
      if (!isDate(b.start) || !isDate(b.end)) return json(res, 400, { error: "bad", message: "Enter the pick-up and return dates you priced." });
      if (!(total > 0)) return json(res, 400, { error: "bad", message: "Enter their total, with taxes and fees." });
      const days = Rates.daysBetween(b.start, b.end);
      const ours = Rates.priceFor(f.item, days, Rates.settingsOf(site)).total;
      const check = {
        id: crypto.randomBytes(6).toString("hex"), at: new Date().toISOString(), by: user,
        checkedOn: isDate(b.checkedOn) ? b.checkedOn : new Date().toISOString().slice(0, 10),
        company, itemId: f.item.id, itemName: f.item.name, theirVehicle: str(b.theirVehicle, 100),
        start: b.start, end: b.end, days, theirTotal: total, ourTotal: ours,
        extras: str(b.extras, 200), link: /^https:\/\//.test(str(b.link, 500)) ? str(b.link, 500) : "",
      };
      pricechecks.checks.unshift(check);
      pricechecks.checks = pricechecks.checks.slice(0, 2000);
      if (!pricechecks.competitors.includes(company)) pricechecks.competitors.push(company);
      await writeJson(FILES.pricechecks, pricechecks);
      return json(res, 200, { ok: true, check });
    }
    const pcm = p.match(/^\/api\/pricechecks\/([a-f0-9]{12})$/);
    if (pcm && m === "DELETE") {
      if (needUser()) return;
      pricechecks.checks = pricechecks.checks.filter(c => c.id !== pcm[1]);
      await writeJson(FILES.pricechecks, pricechecks);
      return json(res, 200, { ok: true });
    }

    const pm = p.match(/^\/api\/proofs\/([a-f0-9]{16}\.(?:png|jpg|webp))$/);
    if (pm && m === "GET") {
      if (needUser()) return;
      let buf; try { buf = await fsp.readFile(path.join(PROOF_DIR, pm[1])); } catch { return json(res, 404, { error: "not_found" }); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(pm[1])], "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
      return res.end(buf);
    }
    if (p === "/api/logos" && m === "GET") {
      if (needUser()) return;
      let files = [];
      try { files = fs.readdirSync(LOGO_DIR).filter(f => LOGO_NAME.test(f)).map(f => ({ file: f, at: fs.statSync(path.join(LOGO_DIR, f)).mtimeMs })).sort((a, b) => b.at - a.at); } catch {}
      return json(res, 200, { files: files.map(f => f.file) });
    }
    if (p === "/api/logos" && m === "POST") {
      if (needUser()) return;
      const b = await readBody(req, 2_200_000);
      const img = imageFromDataUrl(b.dataUrl, 1_500_000);
      if (img.error === "too_big") return json(res, 400, { error: "too_big", message: "That image is over 1.5 MB. Use a smaller one." });
      if (img.error) return json(res, 400, { error: "bad_image", message: "That isn't a real PNG, JPG or WebP image." });
      fs.mkdirSync(LOGO_DIR, { recursive: true });
      const file = `${crypto.randomBytes(8).toString("hex")}.${img.ext}`;
      await fsp.writeFile(path.join(LOGO_DIR, file), img.buf);
      console.log(`${user} uploaded a logo (${file}).`);
      return json(res, 200, { file });
    }
    // Partner sign-ups (Staff → Links): list, approve (creates the business's page), decline, delete.
    // Busy-day pricing preview (Staff → Prices): the days that would get an increase, next 60 days.
    if (p === "/api/busy-days" && m === "GET") {
      if (needUser()) return;
      const st = Rates.settingsOf(site), steps = (st.surge && st.surge.steps && st.surge.steps.length) ? st.surge.steps : [{ at: 75, pct: 10 }, { at: 90, pct: 20 }];
      const sg = { steps: steps.filter(x => x.pct > 0).sort((a, b) => a.at - b.at) };
      const share = Rates.busyShare(requests, st, Rates.storeNow().iso, 60), days = [];
      const label = {}; for (const x of Rates.allItems({ sections: site.sections || [] })) label[Rates.fleetKey(x.item.name)] = label[Rates.fleetKey(x.item.name)] || x.item.name;
      for (const [name, row] of Object.entries(share)) for (const [d, v] of Object.entries(row)) { const pct = Rates.surgePct(sg, v); if (pct) days.push({ name: label[name] || name, date: d, share: v, pct }); }
      days.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.name < b.name ? -1 : 1);
      return json(res, 200, { on: !!(st.surge && st.surge.on), days: days.slice(0, 200) });
    }
    if (p === "/api/partner-signups" && m === "GET") { if (needUser()) return; return json(res, 200, { signups, kinds: signupKinds() }); }
    const sm = p.match(/^\/api\/partner-signups\/([a-f0-9]{12})(?:\/(approve|decline|picture))?$/);
    if (sm) {
      if (needUser()) return;
      const i = signups.findIndex(x => x.id === sm[1]); if (i < 0) return json(res, 404, { error: "not_found" });
      const sgn = signups[i];
      if (m === "GET" && sm[2] === "picture") {
        if (!sgn.picture) return json(res, 404, { error: "no_picture" });
        return serveFile(res, path.join(SIGNUP_PIC_DIR, sgn.picture), 200, null, "");
      }
      if (m === "DELETE" && !sm[2]) {
        if (sgn.picture) fs.rm(path.join(SIGNUP_PIC_DIR, sgn.picture), { force: true }, () => {});
        signups.splice(i, 1); await writeJson(FILES.signups, signups); return json(res, 200, { signups });
      }
      if (m === "POST" && sm[2] === "decline") { sgn.status = "declined"; sgn.doneAt = new Date().toISOString(); sgn.doneBy = user; await writeJson(FILES.signups, signups); return json(res, 200, { signups }); }
      if (m === "POST" && sm[2] === "approve") {
        const b = await readBody(req, 1000), catSlug = str(b.category, 40);
        const cat = (site.partners || []).find(c => c.slug === catSlug);
        if (!cat) return json(res, 400, { error: "no_category", message: "Pick which category (and prices) this business gets." });
        const slug = locationSlugFor(sgn.business);
        // Their uploaded picture becomes the logo on their page, brochure and kiosk.
        let logo = "";
        if (sgn.picture && b.usePicture !== false) {
          try {
            fs.mkdirSync(LOGO_DIR, { recursive: true });
            logo = `${crypto.randomBytes(8).toString("hex")}.${path.extname(sgn.picture).slice(1)}`;
            await fsp.copyFile(path.join(SIGNUP_PIC_DIR, sgn.picture), path.join(LOGO_DIR, logo));
          } catch (e) { console.error("Could not use the sign-up picture:", e.message); logo = ""; }
        }
        const next = JSON.parse(JSON.stringify(site));
        next.partners.find(c => c.slug === catSlug).locations.push({ name: sgn.business, slug, headline: "", message: "", logo, useOwnPrices: false, sections: [],
          contact: sgn.contact, phone: sgn.phone, email: sgn.email, notes: [sgn.role && `Role: ${sgn.role}`, sgn.address && `Address: ${sgn.address}`, sgn.volume && `Rentals a month: ${sgn.volume}`, sgn.message && `Sign-up message: ${sgn.message}`].filter(Boolean).join("\n"),
          active: true, addedAt: new Date().toISOString() });
        site = cleanSite(next, (site.version || 0) + 1);
        await writeJson(FILES.site, site);
        Object.assign(sgn, { status: "approved", doneAt: new Date().toISOString(), doneBy: user, slug, category: catSlug });
        await writeJson(FILES.signups, signups);
        return json(res, 200, { signups, site, slug });
      }
      return json(res, 405, { error: "method" });
    }
    if (p.startsWith("/api/server/")) {
      if (needAdmin()) return;
      const what = p.slice(12);
      if (what === "status" && m === "GET") {
        const mem = process.memoryUsage();
        const t = traffic();
        const lastHour = t.reduce((a, x) => ({ n: a.n + x.n, ms: a.ms + x.ms * x.n, errors: a.errors + x.errors }), { n: 0, ms: 0, errors: 0 });
        return json(res, 200, {
          startedAt: STARTED_AT, supervised: SUPERVISED, node: process.version, platform: process.platform,
          memoryMb: Math.round(mem.rss / 1048576), dataDir: DATA_DIR, port: PORT,
          app: (() => { try { return require("./package.json").version; } catch { return null; } })(),
          updates: { ...updater.state }, logCounts: logbook.counts(),
          traffic: t, lastHour: { requests: lastHour.n, avgMs: lastHour.n ? Math.round(lastHour.ms / lastHour.n) : 0, errors: lastHour.errors },
          sessions: sessions.size, newRequests: requests.filter(r => r.status !== "done").length,
          switches: { visitorSiteOn: site.settings.visitorSiteOn !== false, requestsOn: site.settings.requestsOn !== false, shuttleOn: site.settings.shuttleOn !== false },
        });
      }
      if (what === "logs" && m === "GET") {
        const q = url.searchParams;
        return json(res, 200, { lines: logbook.recent({ after: Number(q.get("after")) || 0, level: q.get("level") || "", q: q.get("q") || "", limit: q.get("limit") || 500 }) });
      }
      if (what === "alerts" && m === "GET") { loadEnv(); return json(res, 200, Object.assign(leadAlerts.status(), { env: envInfo, pc: require("os").hostname(), startedAt: STARTED_AT })); }
      if (what === "dealerware" && m === "GET") return json(res, 200, { ...dealerware.status(), key: dealerware.key() });
      if (what === "dealerware/key" && m === "POST") {
        if (dealerware.status().fromEnv) return json(res, 400, { error: "from_env", message: "The password is set by DEALERWARE_KEY in .env. Change it there." });
        dealerware.makeKey(); return json(res, 200, { ...dealerware.status(), key: dealerware.key() });
      }
      if (what === "dealerware/clear" && m === "POST") { dealerware.clear(); return json(res, 200, { ...dealerware.status(), key: dealerware.key() }); }
      if (what === "test-summary" && m === "POST") {
        const r = await leadAlerts.dailySummary(requests, site, true);
        return json(res, r.ok ? 200 : 400, Object.assign(leadAlerts.status(), r.ok ? {} : { error: "alert_failed", message: r.error }));
      }
      // "Make photos lighter": a smaller copy of an uploaded photo (made in the admin's browser) is saved
      // under a new name and every place the site used the old one now uses it. The old file is kept.
      if (what === "photo-swap" && m === "POST") {
        const b = await readBody(req, 2_200_000), from = str(b.from, 40);
        if (!LOGO_NAME.test(from) || !fs.existsSync(path.join(LOGO_DIR, from))) return json(res, 400, { error: "bad_photo", message: "That photo isn't on the site." });
        const img = imageFromDataUrl(b.dataUrl, 1_500_000);
        if (img.error || img.ext === "png") return json(res, 400, { error: "bad_image", message: "That isn't a JPG or WebP image." });
        let n = 0;
        const swap = v => Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "logo" ? x : swap(x)])) : v === from ? (n++, to) : v;
        const to = `${crypto.randomBytes(8).toString("hex")}.${img.ext}`;
        const next = swap(site);
        if (!n) return json(res, 400, { error: "not_used", message: "That photo isn't used anywhere." });
        await fsp.writeFile(path.join(LOGO_DIR, to), img.buf);
        site = Object.assign(next, { version: (site.version || 0) + 1 });
        await writeJson(FILES.site, site);
        console.log(`${user} made a photo lighter: ${from} → ${to} (${n} place${n === 1 ? "" : "s"}).`);
        return json(res, 200, { ok: true, file: to, places: n, version: site.version });
      }
      if (what === "test-weekly" && m === "POST") {
        const r = await weekly.send(() => ({ requests, site }));
        return json(res, r.ok ? 200 : 400, Object.assign(leadAlerts.status(), r.ok ? {} : { error: "alert_failed", message: r.error }));
      }
      if (what === "test-health" && m === "POST") {
        const r = await health.send();
        return json(res, r.ok ? 200 : 400, Object.assign(leadAlerts.status(), r.ok ? {} : { error: "alert_failed", message: r.error }));
      }
      if (what === "test-alert" && m === "POST") {
        loadEnv();
        const r = await leadAlerts.send("Test: rental lead alerts are working", `This is a test alert from the rentals website, sent by ${user}.\nNew requests from the website and kiosks will arrive like this.`, "Test: rental lead texts are working. New requests will arrive like this.");
        return json(res, r.ok ? 200 : 400, Object.assign(leadAlerts.status(), r.ok ? {} : { error: "alert_failed", message: r.error }));
      }
      if (what === "report-key" && m === "GET") return json(res, 200, { key: usage.key() });
      if (what === "offline-worker" && m === "GET") return json(res, 200, { code: offline.worker(site) });
      if (what === "usage" && m === "GET") return json(res, 200, usage.summary(site, requests, url.searchParams.get("days")));
      if (what === "report-key" && m === "POST") { console.warn(`${user} made a new report key. The old one stops working.`); return json(res, 200, { key: usage.newKey() }); }
      if (what === "updates" && m === "GET") return json(res, 200, { state: updater.state, history: await updater.history(15) });
      if (what === "check-updates" && m === "POST") {
        console.log(`${user} pressed Check for updates.`);
        const result = await updater.check();
        return json(res, 200, { result, state: updater.state });
      }
      if (what === "restart" && m === "POST") {
        if (!SUPERVISED) return json(res, 400, { error: "not_supervised", message: "The site was started without start-rentals.bat, so it can't restart itself. Restart it by hand." });
        console.warn(`${user} pressed Restart the site.`);
        json(res, 200, { ok: true });
        setTimeout(() => process.exit(RESTART_CODE), 300);
        return;
      }
      if (what === "backups" && m === "GET") return json(res, 200, { backups: backups.list(), copy: backups.copyStatus() });
      if (what === "backups" && m === "POST") {
        const name = backups.make("manual");
        console.log(`${user} made a backup (${name}).`);
        return json(res, 200, { ok: true, name });
      }
      const bm = what.match(/^backups\/([0-9_a-z-]+)\/(site\.json|requests\.json|users\.json|pricechecks\.json)$/);
      if (bm && m === "GET") {
        const file = backups.filePath(bm[1], bm[2]);
        if (!file) return json(res, 404, { error: "not_found" });
        return send(res, 200, fs.readFileSync(file), { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${bm[1]}-${bm[2]}"`, "Cache-Control": "no-store" });
      }
      const rm2 = what.match(/^backups\/([0-9_a-z-]+)\/restore$/);
      if (rm2 && m === "POST") {
        try {
          const data = backups.restore(rm2[1]);
          if (data["site.json"]) site = data["site.json"];
          if (data["users.json"]) users = data["users.json"];
          if (data["requests.json"]) requests = data["requests.json"];
          if (data["pricechecks.json"]) pricechecks = data["pricechecks.json"];
          console.warn(`${user} restored backup ${rm2[1]}.`);
          return json(res, 200, { ok: true });
        } catch (e) { return json(res, 400, { error: "restore_failed", message: e.message }); }
      }
      return json(res, 404, { error: "not_found" });
    }
    return json(res, 404, { error: "not_found" });
  }

  if (p === "/healthz") return send(res, 200, "ok", { "Content-Type": "text/plain", "Cache-Control": "no-store" });
  // The "back soon" page Cloudflare keeps a copy of, for when this PC can't be reached.
  if (p === "/offline" && m === "GET") return send(res, 200, offline.page(site), { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  if (m !== "GET" && m !== "HEAD") return send(res, 405, "Method not allowed", { "Content-Type": "text/plain" });
  if (p === "/staff" || p === "/staff/") return serveFile(res, path.join(PUBLIC_DIR, "staff.html"));
  // Touch-friendly desk view: /desk at the dealership, /<partner>/desk at a hotel, shop or agency.
  const dm = p.toLowerCase().match(/^\/(?:([a-z0-9-]+)\/)?(desk|brochure)\/?$/);
  if (dm) {
    const ok = !dm[1] || (!!Rates.partnerOf(site, dm[1]) && (dm[2] === "desk" || !dealerOnly(dm[1]) || !!currentUser(req)));
    if (ok && m === "GET" && !url.searchParams.has("preview")) usage.view(req, dm[2] === "desk" ? "kiosk" : "brochure", dm[1] || "", { staff: staffBrowser(req) });
    return serveFile(res, path.join(PUBLIC_DIR, dm[2] + ".html"), ok ? 200 : 404);
  }
  // rentalsaroundtown.com/ride: a short address for printed signs that opens the shuttle's ride
  // request page (Staff → Business → Shuttle ride link). /es/ride opens it in Spanish.
  // With no link, or the shuttle switched off, it goes to the home page instead.
  const ride = p.match(/^\/(es\/)?ride\/?$/i);
  if (ride) {
    const st = Rates.settingsOf(site), to = st.shuttleOn !== false && /^https:\/\//.test(st.shuttleUrl || "") ? st.shuttleUrl : "";
    const target = !to ? (ride[1] ? "/es" : "/") : ride[1] ? to + (to.includes("?") ? "&" : "?") + "lang=es" : to;
    return send(res, 302, "", { Location: target, "Cache-Control": "no-store" });
  }
  // "Partner with us": the sign-up page for businesses (/partner and /es/partner).
  if (/^\/(es\/)?partner\/?$/i.test(p)) {
    if (m === "GET" && !url.searchParams.has("preview")) usage.view(req, "page", "partner", { staff: staffBrowser(req), src: url.searchParams.get("src"), host: req.headers.host });
    return serveFile(res, path.join(PUBLIC_DIR, "partner.html"));
  }
  if (p === "/robots.txt") return send(res, 200, seo.robots(), { "Content-Type": "text/plain; charset=utf-8" });
  if (p === "/sitemap.xml") return send(res, 200, seo.sitemap(site), { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });

  // uploaded partner logos
  const lm = p.match(/^\/logos\/([a-f0-9]{16}\.(?:png|jpg|webp))$/);
  if (lm) return serveFile(res, path.join(LOGO_DIR, lm[1]), 200, null, "forever"); // uploads get a new name when changed

  // real files in /public
  const rel = decodeURIComponent(p).replace(/^\/+/, "");
  if (rel && rel.includes(".")) {
    const file = path.join(PUBLIC_DIR, rel);
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 400, "Bad path");
    // ?v= files change address with each update, so browsers can keep them; photos for a week.
    return serveFile(res, file, 200, null, url.searchParams.get("v") === ASSET_VERSION ? "forever" : /^img\//.test(rel) ? "week" : "");
  }
  // "/" and partner links like "/body-shop" all open the visitor page
  // Spanish pages: /es and /es/<page> are the same pages, shown in Spanish.
  const es = /^es(\/|$)/i.test(rel), lang = es ? "es" : "en";
  const slug = (es ? rel.slice(3) : rel).replace(/\/+$/, "").toLowerCase();
  if (!slug || (Rates.partnerOf(site, slug) && (!dealerOnly(slug) || currentUser(req)))) {
    if (m === "GET" && !url.searchParams.has("preview")) usage.view(req, "page", slug, { staff: staffBrowser(req), src: url.searchParams.get("src"), host: req.headers.host });
    // The prices go in the page itself, so it can draw everything at once (no second trip to the server).
    // Staff (who see more) and the design editor preview still load them separately.
    const embed = !url.searchParams.has("preview") && !currentUser(req);
    return serveFile(res, path.join(PUBLIC_DIR, "index.html"), 200, html => {
      html = withSeo(html, slug, true, lang);
      // Start downloading the page's big photos right away instead of after the scripts run.
      try {
        const content = Rates.pageContent(site, slug), design = Rates.designOf(site, slug);
        // (Only the main photo: the faded background isn't worth slowing it down.)
        const pics = [Rates.photoUrl(content ? content.photo : Rates.settingsOf(site).heroPhoto)].filter(Boolean);
        if (pics.length) html = html.replace("</head>", pics.map(u => `<link rel="preload" as="image" href="${Rates.esc(u)}" fetchpriority="high">`).join("\n") + "\n</head>");
      } catch {}
      // The banner is in the page from the start, so it doesn't push the page down when it appears.
      const banner = Rates.bannerHtml(Rates.settingsOf(site), lang, slug);
      if (banner) html = html.replace('<div class="site-banner" id="site-banner" role="status" data-no-tr hidden></div>', `<div class="site-banner" id="site-banner" role="status" data-no-tr>${banner}</div>`);
      return embed ? html.replace('<script src="/shared.js', `<script type="application/json" id="site-data">${JSON.stringify(publicSite(site, false)).replace(/</g, "\\u003c")}</script>\n<script src="/shared.js`) : html;
    });
  }
  return serveFile(res, path.join(PUBLIC_DIR, "index.html"), 404, html => withSeo(html, "", false, lang));
}

const server = http.createServer((req, res) => {
  // Came through Cloudflare on plain http (typed http://, an old link): move to https first, so the
  // staff login (and the password typed into it) is never sent unencrypted. Visitors who have been
  // on https once always come back on https (Strict-Transport-Security).
  const scheme = cfScheme(req);
  if (scheme === "http" && (req.method === "GET" || req.method === "HEAD") && req.headers.host) {
    res.writeHead(301, { Location: `https://${req.headers.host}${req.url}` }); return res.end();
  }
  if (scheme === "https") res.setHeader("Strict-Transport-Security", "max-age=31536000");
  const t0 = process.hrtime.bigint();
  res.on("finish", () => { if (req.url !== "/healthz") track(res.statusCode, Number(process.hrtime.bigint() - t0) / 1e6); });
  handle(req, res).catch(err => {
    if (!res.headersSent) json(res, err.status || 500, { error: err.status ? err.message : "server_error" });
    if (!err.status) console.error(err);
  });
});
server.on("error", err => {
  if (err.code === "EADDRINUSE") {
    console.error(`\nPort ${PORT} is already being used by another program.`);
    console.error(`Either the rental site is already running (for example from run-at-startup.ps1),`);
    console.error(`or another site uses this port. Pick a different PORT in start-site.bat and run-at-startup.ps1.\n`);
    process.exit(1);
  }
  throw err;
});
server.listen(PORT, HOST, () => {
  console.log(`Rental site running on http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  console.log(`  Visitor side: /        Staff side: /staff`);
  if (!users.length) console.log(`  No staff logins yet. Create one with: node server.js add-user YOURNAME`);
  updater.start();
  backups.schedule();
  leadAlerts.scheduleSummary(() => ({ requests, site }));
  health.start(); health.schedule();
  weekly.schedule(() => ({ requests, site }));
  setTimeout(() => forgetOldCustomers().catch(e => console.error(`Privacy cleanup failed: ${e.message}`)), 60e3).unref();
  setInterval(() => forgetOldCustomers().catch(e => console.error(`Privacy cleanup failed: ${e.message}`)), 86400e3).unref();
  // Every 5 minutes: remind staff about customers still waiting for a first call (see src/alerts.js).
  setInterval(async () => {
    try {
      const done = await leadAlerts.followUp(requests, site, d => openAt(site, d));
      const quoted = await leadAlerts.quoteFollowUp(requests, site, d => openAt(site, d));
      if (done.length || quoted.length) {
        const at = new Date().toISOString(); done.forEach(r => { r.remindedAt = at; }); quoted.forEach(r => { r.quoteRemindedAt = at; });
        await writeJson(FILES.requests, requests);
      }
    } catch (e) { console.error(`Follow-up reminder failed: ${e.message}`); }
  }, 5 * 60e3).unref();
});
/* Privacy: after 2 years, a request's personal details (name, phone, email, message, price-match
   screenshot) are removed. What was rented, when, from which partner and for how much stays, so the
   reports still add up. Runs a minute after start-up and then daily. */
const KEEP_PERSONAL_DAYS = 730;
async function forgetOldCustomers() {
  const cut = Date.now() - KEEP_PERSONAL_DAYS * 86400e3; let n = 0;
  for (const r of requests) {
    if (r.anonymizedAt || !(new Date(r.createdAt).getTime() < cut)) continue;
    r.name = "(removed after 2 years)";
    for (const k of ["phone", "email", "message", "pickup", "bestTime", "company", "claim"]) delete r[k];
    if (r.match) { removeProof(r.match.proof); delete r.match.proof; delete r.match.url; }
    r.anonymizedAt = new Date().toISOString(); n++;
  }
  if (n) { await writeJson(FILES.requests, requests); console.log(`Privacy cleanup: removed the personal details from ${n} request${n === 1 ? "" : "s"} older than 2 years.`); }
  return n;
}
// Is the store open at this moment (this PC's clock), going by the Hours in Business info?
function openAt(site, d) {
  const st = Rates.settingsOf(site), iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const mins = d.getHours() * 60 + d.getMinutes(), within = h => { const [oh, om] = h.open.split(":").map(Number), [ch, cm] = h.close.split(":").map(Number); return mins >= oh * 60 + om && mins < ch * 60 + cm; };
  if (Rates.hoursSpec(st).length) { const h = Rates.dateHours(st, iso); return !!h && within(h); } // regular hours, holidays and short days
  if (Rates.closedOn(st, iso)) return false; // a holiday
  const short = Rates.dateHours(st, iso); if (short) return within(short); // a short day
  return d.getDay() !== 0 && mins >= 8 * 60 && mins < 17 * 60; // no hours set: Mon-Sat 8 to 5
}
