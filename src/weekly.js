// The Monday business report: one short email about the rental business (not the website itself,
// that's src/health.js). Last 7 days compared with the 7 days before: requests, quotes, bookings,
// confirmed revenue, why people didn't rent, where leads came from, where visitors drop off,
// review requests sent, and what's coming up this week. Counts and totals only: no customer details.
"use strict";

module.exports = function weekly({ Rates, alerts, usage, log = console }) {
  const DAY = 86400e3;
  const at = (r, stage) => { const h = (r.history || []).filter(x => x.stage === stage).slice(-1)[0]; return h ? new Date(h.at).getTime() : null; };

  function numbers(requests, from, to) {
    const inR = t => t != null && t >= from && t < to;
    const created = requests.filter(r => inR(new Date(r.createdAt).getTime()));
    const done = requests.filter(r => Rates.stageOf(r) === "completed" && inR(at(r, "completed")));
    const lost = requests.filter(r => Rates.stageOf(r) === "canceled" && inR(at(r, "canceled")));
    return {
      requests: created.filter(r => r.origin !== "staff").length,
      website: created.filter(r => !r.origin || r.origin === "web").length,
      kiosk: created.filter(r => r.origin === "desk").length,
      quotes: requests.filter(r => inR(at(r, "quoted"))).length,
      reserved: requests.filter(r => inR(at(r, "reserved"))).length,
      completed: done.length,
      revenue: Math.round(done.reduce((s, r) => s + (Number(r.revenue) || 0), 0) * 100) / 100,
      days: done.reduce((s, r) => s + (Number(r.rentalDays) || 0), 0),
      lost, created,
      reviews: requests.filter(r => r.reviewAskedAt && inR(new Date(r.reviewAskedAt).getTime())).length,
    };
  }

  function report(site, requests, now = Date.now()) {
    const a = numbers(requests, now - 7 * DAY, now), b = numbers(requests, now - 14 * DAY, now - 7 * DAY);
    const vs = (x, y, money) => { if (x === y) return "same as the week before"; const d = x - y; return `${d > 0 ? "up" : "down"} ${money ? Rates.fmt(Math.abs(d)) : Math.abs(d)} from ${money ? Rates.fmt(y) : y}`; };
    const L = [];
    L.push("LAST 7 DAYS", `• Requests: ${a.requests} (${vs(a.requests, b.requests)})${a.requests ? `, ${a.website} from the website, ${a.kiosk} from kiosks` : ""}`,
      `• Quotes sent: ${a.quotes} (${vs(a.quotes, b.quotes)})`,
      `• Reservations made: ${a.reserved} (${vs(a.reserved, b.reserved)})`,
      `• Rentals completed: ${a.completed}${a.completed ? `, ${a.days} rental days` : ""} (${vs(a.completed, b.completed)})`,
      `• Confirmed revenue: ${Rates.fmt(a.revenue)} (${vs(a.revenue, b.revenue, true)})`,
      `• Google review requests sent: ${a.reviews}`);
    if (a.lost.length) {
      const why = {}; for (const r of a.lost) { const k = Rates.LOST_REASONS[r.lostReason] || "No reason picked"; why[k] = (why[k] || 0) + 1; }
      L.push(`• Didn't rent: ${a.lost.length} (${Object.entries(why).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k}: ${n}`).join(", ")})`);
    }
    // Where the requests came from (partner page or main site).
    const src = {}; for (const r of a.created.filter(r => r.origin !== "staff")) { const k = Rates.requestRef(site, r).slug ? Rates.requestRef(site, r).name : "Main website"; src[k] = (src[k] || 0) + 1; }
    // (logos: each partner's logo, by the same name, for the formatted email)
    const logoBy = {}; for (const r of a.created.filter(r => r.origin !== "staff")) { const ref = Rates.requestRef(site, r); if (!ref.slug) continue; const pt = Rates.partnerOf(site, ref.slug); if (pt && pt.logo) logoBy[ref.name] = pt.logo; }
    const srcList = Object.entries(src).sort((x, y) => y[1] - x[1]).slice(0, 6);
    if (srcList.length) L.push("", "WHERE THE REQUESTS CAME FROM", ...srcList.map(([k, n]) => `• ${k}: ${n}`));
    // "How did you hear about us?" answers on last week's requests.
    const heard = {}; for (const r of a.created) if (r.heard) { const k = Rates.heardLabel(r.heard); if (k) heard[k] = (heard[k] || 0) + 1; }
    const heardList = Object.entries(heard).sort((x, y) => y[1] - x[1]);
    if (heardList.length) L.push("", "HOW PEOPLE HEARD ABOUT YOU", ...heardList.map(([k, n]) => `• ${k}: ${n}`));
    // Website visits and the drop-off steps (anonymous counts).
    let u = null; try { u = usage.summary(site, requests, 7); } catch {}
    if (u) {
      L.push("", "WEBSITE", `• Page views: ${u.views.total}${u.taps.calls ? ` · phone number taps: ${u.taps.calls}` : ""}`);
      const top = (u.arrivals && u.arrivals.list || []).slice(0, 3);
      if (top.length) L.push(`• Visitors came mostly from: ${top.map(x => `${x.source} (${x.visits})`).join(", ")}`);
      const f = u.funnel && u.funnel.steps;
      if (f && f.landed) {
        const steps = [["landed", "opened the site", "open the site"], ["prices", "saw prices", "see the prices"], ["priced", "priced a vehicle", "price a vehicle"], ["form", "opened the form", "open the request form"], ["sent", "sent a request", "send it"]];
        L.push(`• Of ${f.landed} visits: ${steps.slice(1).map(([k, l]) => `${f[k]} ${l}`).join(", ")}${f.contact ? `; ${f.contact} called or texted instead` : ""}.`);
        let worst = null; for (let i = 1; i < steps.length; i++) { const x = f[steps[i - 1][0]], y = f[steps[i][0]]; if (x >= 5 && (!worst || (x - y) / x > worst.r)) worst = { r: (x - y) / x, at: steps[i][2], from: steps[i - 1][2] }; }
        if (worst && worst.r > 0) L.push(`• Biggest drop: ${Math.round(worst.r * 100)}% of visitors who ${worst.from} don't ${worst.at}.`);
      }
    }
    // This week.
    const today = Rates.storeNow(new Date(now)).iso, week = Rates.addDaysIso(today, 7);
    const res = requests.filter(r => Rates.stageOf(r) === "reserved");
    const pick = res.filter(r => r.pickUpDate >= today && r.pickUpDate < week).length, back = res.filter(r => r.returnDate >= today && r.returnDate < week).length;
    const waiting = requests.filter(r => r.status !== "done" && Rates.stageOf(r) === "inquiry" && r.origin !== "staff").length;
    const quoted = requests.filter(r => r.status !== "done" && Rates.stageOf(r) === "quoted").length;
    L.push("", "THIS WEEK", `• Pick-ups: ${pick} · returns: ${back}`, `• Waiting for a first call: ${waiting} · quotes waiting for an answer: ${quoted}`);
    const sub = `Rentals last week: ${a.requests} request${a.requests === 1 ? "" : "s"}, ${a.reserved} booked, ${Rates.fmt(a.revenue)}`;
    const url = String(process.env.PUBLIC_URL || "").replace(/\/+$/, "");
    const text = [...L, "", "Counts only. Customer details stay in Staff → Requests.", url ? `Open: ${url}/staff` : ""].join("\n").trim();
    return { subject: sub, text, html: htmlOf(L, srcList, logoBy, url || "https://rentalsaroundtown.com", site), short: `${sub}. Details in your email.` };
  }

  /* The formatted version of the report: the same lines, with the Corwin Toyota Boulder logo at the
     top and each partner's logo next to its name in "Where the requests came from". Images are
     linked from the website (email apps may ask before showing them). */
  function htmlOf(L, srcList, logoBy, origin, site) {
    const esc = Rates.esc, name = (Rates.settingsOf(site).businessName || "Rentals");
    const out = [], fromSec = new Set(srcList.map(([k, n]) => `• ${k}: ${n}`));
    let open = false;
    const close = () => { if (open) { out.push("</table>"); open = false; } };
    for (const line of L) {
      if (!line) { close(); continue; }
      if (!line.startsWith("•")) { close(); out.push(`<h3 style="margin:22px 0 6px;font:800 12px/1.2 Arial,sans-serif;letter-spacing:.12em;color:#eb0a1e">${esc(line)}</h3>`); continue; }
      if (!open) { out.push('<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">'); open = true; }
      const body = line.replace(/^•\s*/, "");
      if (fromSec.has(line)) {
        const [k, n] = srcList.find(([k2, n2]) => `• ${k2}: ${n2}` === line), logo = logoBy[k];
        out.push(`<tr><td style="padding:7px 0;border-bottom:1px solid #eee;width:150px">${logo ? `<img src="${esc(origin)}/logos/${esc(logo)}" alt="${esc(k)}" height="32" style="height:32px;max-width:140px;display:block;border:0">` : ""}</td>`
          + `<td style="padding:7px 10px;border-bottom:1px solid #eee;font:15px/1.4 Arial,sans-serif;color:#111">${esc(k)}</td><td style="padding:7px 0;border-bottom:1px solid #eee;font:800 18px/1 Arial,sans-serif;color:#111;text-align:right">${esc(String(n))}</td></tr>`);
      } else out.push(`<tr><td colspan="3" style="padding:6px 0;border-bottom:1px solid #eee;font:15px/1.45 Arial,sans-serif;color:#222">${esc(body)}</td></tr>`);
    }
    close();
    return `<!doctype html><html><body style="margin:0;background:#f4f4f4">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f4"><tr><td align="center" style="padding:18px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:8px;overflow:hidden">
<tr><td style="padding:16px 22px;border-bottom:3px solid #eb0a1e"><img src="${esc(origin)}/img/brand/corwin-toyota-boulder.png" alt="${esc(name)}" height="34" style="height:34px;display:block;border:0"></td></tr>
<tr><td style="padding:6px 22px 20px">
<h2 style="margin:16px 0 0;font:800 20px/1.25 Arial,sans-serif;color:#111">Monday business report</h2>
${out.join("\n")}
<p style="margin:22px 0 0;font:12px/1.5 Arial,sans-serif;color:#777">Counts only. Customer details stay in Staff → Requests.${origin ? ` <a href="${esc(origin)}/staff" style="color:#eb0a1e">Open Staff</a>` : ""}</p>
</td></tr></table></td></tr></table></body></html>`;
  }

  let last = null;
  async function send(getData) {
    const { site, requests } = getData();
    const r = report(site, requests);
    const out = await alerts.send(r.subject, r.text, r.short, r.html);
    last = { at: new Date().toISOString(), ok: !!out.ok };
    return out;
  }
  // Mondays at WEEKLY_REPORT_AT (this PC's time, default 08:15; "off" turns it off).
  function schedule(getData) {
    const v = String(process.env.WEEKLY_REPORT_AT || "").trim().toLowerCase();
    if (/^(off|no|0|false)$/.test(v)) return;
    const m = /^(\d{1,2}):(\d{2})$/.exec(v || "08:15"), hm = m && +m[1] < 24 && +m[2] < 60 ? [+m[1], +m[2]] : [8, 15];
    const next = new Date(); next.setHours(hm[0], hm[1], 0, 0);
    while (next <= new Date() || next.getDay() !== 1) next.setDate(next.getDate() + 1);
    setTimeout(async () => { try { await send(getData); } catch (e) { log.error(`Weekly report failed: ${e.message}`); } schedule(getData); }, Math.min(next - Date.now(), 2 ** 31 - 1)).unref();
  }
  return { report, send, schedule, last: () => last };
};
