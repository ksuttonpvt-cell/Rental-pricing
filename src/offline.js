// The "we're briefly offline" page, and the small Cloudflare Worker that shows it.
//
// The website runs on the dealership PC. When that PC is off, asleep or loses internet, Cloudflare
// can't reach it and visitors would get a Cloudflare error page. The Worker (pasted into Cloudflare
// once, see Staff → Server) sits in front of the site: while the site answers, it passes everything
// through untouched and, about once an hour, keeps a copy of /offline. When the site doesn't
// answer, visitors get that copy (phone number, hours, address) instead of an error.
"use strict";

module.exports = function offline(Rates) {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const digits = s => String(s || "").replace(/[^\d+]/g, "");

  function page(site) {
    const st = Rates.settingsOf(site), name = st.businessName || "Rentals";
    const tel = st.phone || st.directPhone, text = st.textPhone;
    const hours = Rates.hoursLines ? Rates.hoursLines(st.hours) : String(st.hours || "").split(/\n|\|/).map(x => x.trim()).filter(Boolean);
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(name)}: back soon</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; font: 17px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: #f5f6f8; color: #111; }
  .top { background: #fff; color: #111; padding: 16px 20px; font-weight: 700; font-size: 20px; border-bottom: 3px solid #eb0a1e; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .top::before { content: "RENT A TOYOTA"; font-size: 11px; font-weight: 800; letter-spacing: .12em; color: #fff; background: #eb0a1e; padding: 5px 8px 4px; border-radius: 3px; }
  main { max-width: 560px; margin: 0 auto; padding: 28px 20px 40px; }
  h1 { font-size: 26px; line-height: 1.2; margin: 0 0 10px; }
  p { margin: 0 0 14px; color: #334; }
  .btn { display: block; text-align: center; text-decoration: none; font-weight: 700; font-size: 19px; padding: 15px; border-radius: 999px; margin: 10px 0; }
  .call { background: #eb0a1e; color: #fff; }
  .text { background: #fff; color: #111; border: 2px solid #111; }
  .box { background: #fff; border-radius: 12px; padding: 16px 18px; margin-top: 20px; }
  .box h2 { font-size: 15px; text-transform: uppercase; letter-spacing: .05em; margin: 0 0 6px; color: #556; }
  ul { margin: 0; padding-left: 18px; }
  .es { margin-top: 26px; font-size: 15px; color: #556; }
</style></head>
<body><div class="top">${esc(name)}</div>
<main>
  <h1>Our website is taking a short break</h1>
  <p>It'll be back shortly. You can still reach us${tel ? " for prices and bookings" : ""} right now:</p>
  ${tel ? `<a class="btn call" href="tel:${esc(digits(tel))}">Call ${esc(tel)}</a>` : ""}
  ${text ? `<a class="btn text" href="sms:${esc(digits(text))}">Text ${esc(text)}</a>` : ""}
  ${st.email ? `<a class="btn text" href="mailto:${esc(st.email)}">Email us</a>` : ""}
  ${hours.length ? `<div class="box"><h2>Hours</h2><ul>${hours.map(h => `<li>${esc(h)}</li>`).join("")}</ul></div>` : ""}
  ${st.address ? `<div class="box"><h2>Where we are</h2><p style="margin:0">${esc(st.address)}${st.mapUrl ? `<br><a href="${esc(st.mapUrl)}">Directions</a>` : ""}</p></div>` : ""}
  <p class="es">Nuestro sitio web volverá pronto.${tel ? ` Llámenos al <a href="tel:${esc(digits(tel))}">${esc(tel)}</a>.` : ""}</p>
</main></body></html>`;
  }

  // The Worker code to paste into Cloudflare. A copy of today's page is built in, for the very
  // first outage before the Worker has kept its own copy.
  function worker(site) {
    return `// ${(Rates.settingsOf(site).businessName || "Rentals").replace(/[\r\n]/g, " ")}: show a "back soon" page when the website PC can't be reached.
// Made by Staff -> Server -> "Backup page for when this PC is off". Safe to paste again after changes.
const BUILT_IN = ${JSON.stringify(page(site))};
const copyKey = origin => origin + "/__offline-copy"; // where the kept copy lives in Cloudflare's cache

export default {
  async fetch(request, env, ctx) {
    let res = null;
    try { res = await fetch(request); } catch (e) { res = null; }
    const down = !res || [502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 530].includes(res.status);
    const url = new URL(request.url);
    if (!down) {
      if (request.method === "GET" && url.pathname === "/" && res.ok) ctx.waitUntil(keepCopy(url.origin));
      return res;
    }
    const wantsPage = request.method === "GET" && (request.headers.get("accept") || "").includes("text/html");
    if (!wantsPage) return res || new Response("Temporarily offline", { status: 503 });
    const kept = await caches.default.match(copyKey(url.origin));
    return new Response(kept ? await kept.text() : BUILT_IN, { status: 503, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "120" } });
  },
};

// About once an hour (while the site is up), save a fresh copy of /offline, so phone and hours stay current.
async function keepCopy(origin) {
  const kept = await caches.default.match(copyKey(origin));
  if (kept && Date.now() - Number(kept.headers.get("x-saved") || 0) < 3600e3) return;
  const r = await fetch(origin + "/offline", { headers: { accept: "text/html" } });
  if (!r.ok || !(r.headers.get("content-type") || "").includes("text/html")) return;
  await caches.default.put(copyKey(origin), new Response(await r.text(), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "max-age=2592000", "x-saved": String(Date.now()) } }));
}
`;
  }

  return { page, worker };
};
