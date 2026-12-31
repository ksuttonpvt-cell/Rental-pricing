// Lead alerts: an email to staff (or to a phone as a text, through the carrier's email-to-text
// address) the moment a request comes in from the website or a kiosk. Alerts go to staff only;
// the website never replies to customers on its own.
//
// Settings live in .env (never in the site data):
//   SMTP_HOST=smtp.gmail.com     SMTP_PORT=465 (SSL) or 587 (STARTTLS)
//   SMTP_USER=you@example.com    SMTP_PASS=app-password    SMTP_FROM=you@example.com (optional)
//   ALERT_TO=you@example.com, 3035550100@vtext.com
// A tiny SMTP client with no extra packages. It refuses to send a password over an unencrypted
// connection (except to this computer itself, for testing).
"use strict";
const net = require("net");
const tls = require("tls");
const os = require("os");
const crypto = require("crypto");

module.exports = function alerts(Rates, log = console) {
  const env = k => String(process.env[k] || "").trim();
  const cfg = () => ({
    host: env("SMTP_HOST"), port: Number(env("SMTP_PORT")) || 587, user: env("SMTP_USER"), pass: env("SMTP_PASS"),
    from: env("SMTP_FROM") || env("SMTP_USER"),
    ...(() => {
      // Phone text addresses (carrier email-to-text) in ALERT_TO get a short text; the rest get the full email.
      const all = env("ALERT_TO").split(/[,;\s]+/).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x));
      return { to: all.filter(a => !isPhone(a)), textTo: all.filter(isPhone) };
    })(),
  });
  const PHONE_DOMAINS = /@(vtext\.com|vzwpix\.com|txt\.att\.net|mms\.att\.net|tmomail\.net|messaging\.sprintpcs\.com|pm\.sprint\.com|msg\.fi\.google\.com|mymetropcs\.com|sms\.myboostmobile\.com|myboostmobile\.com|email\.uscc\.net|vmobl\.com|mailmymobile\.net|sms\.cricketwireless\.net|mms\.cricketwireless\.net|text\.republicwireless\.com|msg\.telus\.com|txt\.bell\.ca|vtext\.net)$/i;
  const isPhone = a => /^\+?\d{10,11}@/.test(a) && PHONE_DOMAINS.test(a);
  let last = null; // { at, ok, error, subject }
  const configured = () => { const c = cfg(); return !!(c.host && c.from && (c.to.length || c.textTo.length)); };
  const mask = a => a.replace(/^(.)(.*)(@.*)$/, (m, f, mid, d) => f + "•".repeat(Math.min(6, mid.length)) + d);

  // One SMTP conversation. Resolves when the server accepted the message.
  // html (optional): a formatted version, sent alongside the plain text (email apps pick one).
  function smtp(c, subject, text, html) {
    return new Promise((resolve, reject) => {
      const local = /^(localhost|127\.0\.0\.1|::1)$/.test(c.host);
      let sock = c.port === 465 ? tls.connect({ host: c.host, port: c.port, servername: c.host }) : net.connect({ host: c.host, port: c.port });
      let secure = c.port === 465, buf = "", step = "greet", done = false;
      const fail = e => { if (done) return; done = true; try { sock.destroy(); } catch {} reject(e instanceof Error ? e : new Error(String(e))); };
      const timer = setTimeout(() => fail(new Error("The email server didn't answer in time.")), 20000);
      const write = line => sock.write(line + "\r\n");
      const b64 = s => Buffer.from(s, "utf8").toString("base64");
      const msgId = `<${crypto.randomBytes(8).toString("hex")}@${(c.from.split("@")[1] || "rentals")}>`;
      const body = [
        `From: Rental leads <${c.from}>`, `To: ${c.to.join(", ")}`, ...(subject ? [`Subject: =?UTF-8?B?${b64(subject)}?=`] : []), `Date: ${new Date().toUTCString()}`,
        `Message-ID: ${msgId}`, "MIME-Version: 1.0",
        ...(html ? (() => { const bd = "rentals-" + crypto.randomBytes(8).toString("hex"); return [`Content-Type: multipart/alternative; boundary="${bd}"`, "",
          `--${bd}`, "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(text).replace(/.{1,76}/g, "$&\r\n"),
          `--${bd}`, "Content-Type: text/html; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(html).replace(/.{1,76}/g, "$&\r\n"), `--${bd}--`]; })()
          : ["Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", b64(text).replace(/.{1,76}/g, "$&\r\n")]),
      ].join("\r\n");
      let rcpt = 0;
      const ehlo = () => { step = "ehlo"; write(`EHLO ${os.hostname().replace(/[^A-Za-z0-9.-]/g, "") || "rentals"}`); };
      const auth = () => {
        if (!c.user) { step = "mail"; write(`MAIL FROM:<${c.from}>`); return; }
        if (!secure && !local) return fail(new Error("The email server didn't offer a secure connection, so the password wasn't sent."));
        step = "auth"; write(`AUTH PLAIN ${b64(`\0${c.user}\0${c.pass}`)}`);
      };
      const onLine = (code, text, more) => {
        if (more) return; // wait for the last line of a multi-line reply
        const ok = code >= 200 && code < 400;
        switch (step) {
          case "greet": return ok ? ehlo() : fail(new Error(`Email server said: ${text}`));
          case "ehlo":
            if (!ok) return fail(new Error(`Email server said: ${text}`));
            if (!secure && /STARTTLS/i.test(ehloText)) { step = "starttls"; return write("STARTTLS"); }
            return auth();
          case "starttls":
            if (!ok) return fail(new Error(`Email server said: ${text}`));
            sock.removeAllListeners("data");
            sock = tls.connect({ socket: sock, servername: c.host }, () => { secure = true; ehloText = ""; ehlo(); });
            sock.on("data", onData); sock.on("error", fail);
            return;
          case "auth": return ok ? (step = "mail", write(`MAIL FROM:<${c.from}>`)) : fail(new Error("The email login was refused. Check SMTP_USER and SMTP_PASS (Gmail and Outlook need an app password)."));
          case "mail": return ok ? (step = "rcpt", write(`RCPT TO:<${c.to[rcpt++]}>`)) : fail(new Error(`Email server said: ${text}`));
          case "rcpt":
            if (!ok) return fail(new Error(`Email server refused an alert address: ${text}`));
            if (rcpt < c.to.length) return write(`RCPT TO:<${c.to[rcpt++]}>`);
            step = "data"; return write("DATA");
          case "data": return ok ? (step = "body", sock.write(body + "\r\n.\r\n")) : fail(new Error(`Email server said: ${text}`));
          case "body":
            if (!ok) return fail(new Error(`Email server said: ${text}`));
            step = "quit"; write("QUIT"); done = true; clearTimeout(timer); resolve(`${code} ${text}`.slice(0, 160)); return;
        }
      };
      let ehloText = "";
      function onData(chunk) {
        buf += chunk.toString("utf8");
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1);
          const m = /^(\d{3})([ -])(.*)$/.exec(line); if (!m) continue;
          if (step === "ehlo") ehloText += m[3] + "\n";
          onLine(Number(m[1]), m[3], m[2] === "-");
        }
      }
      sock.on("data", onData);
      sock.on("error", e => fail(new Error(`Couldn't reach the email server (${e.code || e.message}).`)));
      sock.on("close", () => { clearTimeout(timer); if (!done) fail(new Error("The email server closed the connection.")); });
    });
  }

  // short: the text-message version for phones (kept under 150 characters); default is the subject.
  async function send(subject, text, short, html) {
    const c = cfg();
    if (!configured()) return { ok: false, error: "Alerts aren't set up (SMTP_HOST, SMTP_USER/SMTP_FROM and ALERT_TO in .env)." };
    const jobs = [];
    if (c.to.length) jobs.push(smtp(c, subject, text, html)); // phones (text addresses) get the short text only
    if (c.textTo.length) jobs.push(smtp(Object.assign({}, c, { to: c.textTo }), "", String(short || subject).slice(0, 150)));
    // The mail server's last answer (e.g. "250 2.0.0 OK … gsmtp") is kept so staff can see it was accepted.
    try { const replies = await Promise.all(jobs); last = { at: new Date().toISOString(), ok: true, subject, replies }; log.log && log.log(`Lead alert accepted by ${c.host}: ${replies.join(" | ")}`); return { ok: true }; }
    catch (e) { last = { at: new Date().toISOString(), ok: false, error: e.message, subject }; log.error(`Lead alert not sent: ${e.message}`); return { ok: false, error: e.message }; }
  }

  const kindOf = r => r.callback ? `Call me back${r.bestTime && r.bestTime !== "anytime" ? ` (${r.bestTime})` : ""}` : r.ready ? "Ready to rent" : r.info ? "Question" : "Quote request";
  const fromOf = (r, site) => r.ref && r.ref.name ? r.ref.name : r.source ? Rates.sourceLabel(site, r.source) : "Main website";

  // Requests from customers that nobody has called or emailed yet (still "Inquiry", not finished).
  const waiting = requests => requests.filter(r => r.origin !== "staff" && r.status !== "done" && Rates.stageOf(r) === "inquiry")
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

  // The morning summary: everyone still waiting for a first call or email, oldest first.
  // Returns null when nobody is waiting (no email that day), unless force is set (the staff "send now" button).
  /* Today at the desk: reserved pick-ups and returns (from the dates staff enter when they mark a
     request Reserved), returns that are overdue, and recent rentals not yet asked for a review. */
  function todayLines(requests, site, now = Date.now()) {
    const d = new Date(now), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const res = requests.filter(r => Rates.stageOf(r) === "reserved");
    const who = r => `${r.name}${r.lang === "es" ? " (Spanish)" : ""}${r.phone ? " · " + r.phone : ""}`;
    const veh = r => { const o = (r.options || [])[0]; return o ? ` · ${o.itemName}${o.model ? " (" + o.model + ")" : ""}` : ""; };
    const pick = res.filter(r => r.pickUpDate === today), back = res.filter(r => r.returnDate === today);
    const late = res.filter(r => r.returnDate && r.returnDate < today);
    const noDate = res.filter(r => !r.pickUpDate);
    const st = Rates.settingsOf(site);
    const review = st.reviewUrl ? requests.filter(r => Rates.stageOf(r) === "completed" && !r.reviewAskedAt && (r.phone || r.email) && !r.anonymizedAt)
      .filter(r => { const h = (r.history || []).filter(x => x.stage === "completed").slice(-1)[0]; const age = now - new Date(h ? h.at : r.createdAt).getTime(); return age < 7 * 86400e3; }) : [];
    const L = [];
    if (pick.length) L.push(`PICKING UP TODAY (${pick.length}):`, ...pick.map(r => `• ${who(r)}${veh(r)}${r.returnDate ? ` · back ${Rates.niceDate(r.returnDate)}` : ""}${r.shuttle ? " · wants the shuttle" : ""}`), "");
    if (back.length) L.push(`RETURNING TODAY (${back.length}):`, ...back.map(r => `• ${who(r)}${veh(r)}`), "");
    if (late.length) L.push(`PAST THEIR RETURN DATE (${late.length}). Mark them Completed if they're back, or give them a call:`, ...late.map(r => `• ${who(r)}${veh(r)} · was due ${Rates.niceDate(r.returnDate)}`), "");
    if (review.length) L.push(`ASK FOR A GOOGLE REVIEW (${review.length}). They rented this week. Open them in Requests and tap Text or Email under Review:`, ...review.map(r => `• ${r.name}${r.phone ? " · " + r.phone : ""}`), "");
    if (noDate.length) L.push(`${noDate.length} reserved request${noDate.length === 1 ? " has" : "s have"} no pick-up date yet. Add it in Requests so it shows up here on the day.`, "");
    return { lines: L, pick: pick.length, back: back.length, late: late.length, review: review.length };
  }
  function summaryText(requests, site, now = Date.now(), force = false) {
    const list = waiting(requests);
    const fresh = requests.filter(r => r.origin !== "staff" && now - new Date(r.createdAt).getTime() < 86400e3).length;
    const t = todayLines(requests, site, now);
    if (!list.length && !t.pick && !t.back && !t.late && !t.review && !force) return null;
    const age = r => { const h = Math.max(0, Math.floor((now - new Date(r.createdAt).getTime()) / 3600e3)); return h < 1 ? "under an hour" : h < 48 ? `${h} hour${h === 1 ? "" : "s"}` : `${Math.floor(h / 24)} days`; };
    const lines = [
      ...t.lines,
      list.length ? `${list.length} request${list.length === 1 ? " is" : "s are"} waiting for a first call or email (oldest first):` : "Nobody is waiting. Every request has been contacted.",
      `New in the last 24 hours: ${fresh}.`, "",
      ...list.slice(0, 40).flatMap((r, i) => [
        `${i + 1}. ${r.name}${r.lang === "es" ? " (Spanish)" : ""} · waiting ${age(r)}`,
        `   ${[kindOf(r), r.phone, r.email].filter(Boolean).join(" · ")}`,
        ...(r.options || []).map(o => `   ${o.itemName}, ${Rates.lenName(o.days)}${o.start ? ` (${Rates.whenOf(o.start, o.startTime)} to ${Rates.whenOf(o.end, o.endTime)})` : ""}: ${Rates.fmt(o.total)}`),
        r.claim ? `   Insurance claim: ${[r.claim.insurer, r.claim.number ? "claim #" + r.claim.number : ""].filter(Boolean).join(", ")}` : "",
        `   From: ${fromOf(r, site)}`,
      ].filter(Boolean).concat("")),
      list.length > 40 ? `…and ${list.length - 40} more. ` : "",
      "Once you've called or emailed someone, mark them \"Quote sent\" (or finished) in Requests so they drop off this list.",
      env("PUBLIC_URL") ? `Open: ${env("PUBLIC_URL").replace(/\/+$/, "")}/staff` : "",
    ].filter(x => x !== null);
    const today = [t.pick ? `${t.pick} pick-up${t.pick === 1 ? "" : "s"}` : "", t.back ? `${t.back} return${t.back === 1 ? "" : "s"}` : "", t.late ? `${t.late} overdue` : ""].filter(Boolean).join(", ");
    return { subject: [today ? `Today: ${today}` : "", list.length ? `${list.length} waiting for a call` : !today ? "Rental leads: nobody waiting" : ""].filter(Boolean).join(" · "), text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), count: list.length };
  }
  async function dailySummary(requests, site, force = false) {
    if (!configured()) return { ok: false, error: "Alerts aren't set up (SMTP_HOST, SMTP_USER/SMTP_FROM and ALERT_TO in .env)." };
    const s = summaryText(requests, site, Date.now(), force);
    if (!s) { lastSummary = { at: new Date().toISOString(), ok: true, skipped: true }; return { ok: true, skipped: true }; }
    const r = await send(s.subject, s.text, s.subject + ".");
    lastSummary = { at: new Date().toISOString(), ok: r.ok, count: s.count, ...(r.ok ? {} : { error: r.error }) };
    return r;
  }
  let lastSummary = null;
  // When the morning summary goes out: DAILY_SUMMARY_AT=HH:MM (this PC's time), "off" to turn it off. Mon-Sat.
  function summaryAt() {
    const v = env("DAILY_SUMMARY_AT").toLowerCase();
    if (/^(off|no|0|false)$/.test(v)) return null;
    const m = /^(\d{1,2}):(\d{2})$/.exec(v || "07:30");
    return m && +m[1] < 24 && +m[2] < 60 ? { h: +m[1], m: +m[2] } : { h: 7, m: 30 };
  }
  function scheduleSummary(getData) {
    const at = summaryAt(); if (!at) return;
    const next = new Date(); next.setHours(at.h, at.m, 0, 0);
    if (next <= new Date()) next.setDate(next.getDate() + 1);
    while (next.getDay() === 0) next.setDate(next.getDate() + 1); // no Sunday email
    setTimeout(async () => {
      try { const { requests, site } = getData(); await dailySummary(requests, site); } catch (e) { log.error(`Morning summary failed: ${e.message}`); }
      scheduleSummary(getData);
    }, next - Date.now()).unref();
  }

  /* Follow-up reminder: customers still waiting for a first call or email after the set number of
     hours (Business info, default 2), sent while the store is open. Each request is reminded once;
     the morning summary keeps listing anyone still waiting. Returns the requests it reminded about. */
  async function followUp(requests, site, isOpen, now = Date.now()) {
    if (!configured()) return [];
    const st = Rates.settingsOf(site), hours = st.followUpHours === undefined || st.followUpHours === "" ? 2 : Number(st.followUpHours);
    if (!(hours > 0) || !isOpen(new Date(now))) return [];
    const due = waiting(requests).filter(r => !r.remindedAt).filter(r => { const age = now - new Date(r.createdAt).getTime(); return age >= hours * 3600e3 && age < 3 * 86400e3; });
    if (!due.length) return [];
    const age = r => { const m = Math.floor((now - new Date(r.createdAt).getTime()) / 60e3); return m < 120 ? `${m} minutes` : `${Math.floor(m / 60)} hours`; };
    const lines = [
      `${due.length === 1 ? "This customer has" : `These ${due.length} customers have`} been waiting over ${hours} hour${hours === 1 ? "" : "s"} for a first call or email:`, "",
      ...due.flatMap(r => [`• ${r.name}${r.lang === "es" ? " (Spanish)" : ""} · waiting ${age(r)}`, `  ${[kindOf(r), r.phone, r.email].filter(Boolean).join(" · ")}`,
        ...(r.options || []).slice(0, 3).map(o => `  ${o.itemName}, ${Rates.lenName(o.days)}: ${Rates.fmt(o.total)}`), ""]),
      "A quick call now makes a booking much more likely.",
      "After you reach them, tap \"Quote sent\" (or finish the request) in Requests and they won't come up again.",
      env("PUBLIC_URL") ? `Open: ${env("PUBLIC_URL").replace(/\/+$/, "")}/staff` : "",
    ];
    const short = `Still waiting over ${hours} hr${hours === 1 ? "" : "s"}: ${due[0].name}${due[0].phone ? " " + due[0].phone : ""}${due.length > 1 ? ` (+${due.length - 1} more)` : ""}. Please call.`;
    const r = await send(`Follow up: ${due.length === 1 ? due[0].name + " is" : due.length + " customers are"} still waiting`, lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), short);
    return r.ok ? due : [];
  }

  /* Second follow-up: a quote was sent N days ago (Business info, default 2) and the customer hasn't
     reserved or said no. One reminder per request, for quotes up to 14 days old, while the store is
     open. Returns the requests it reminded about. */
  async function quoteFollowUp(requests, site, isOpen, now = Date.now()) {
    if (!configured()) return [];
    const st = Rates.settingsOf(site), days = st.quoteFollowUpDays === undefined || st.quoteFollowUpDays === "" ? 2 : Number(st.quoteFollowUpDays);
    if (!(days > 0) || !isOpen(new Date(now))) return [];
    const quotedAt = r => { const h = (r.history || []).filter(x => x.stage === "quoted").slice(-1)[0]; return new Date(h ? h.at : r.createdAt).getTime(); };
    const due = requests.filter(r => Rates.stageOf(r) === "quoted" && r.status !== "done" && !r.quoteRemindedAt && (r.phone || r.email)) // no way to reach them: skip
      .filter(r => { const age = now - quotedAt(r); return age >= days * 86400e3 && age < 14 * 86400e3; })
      .sort((a, b) => quotedAt(a) - quotedAt(b));
    if (!due.length) return [];
    const ago = r => { const d = Math.floor((now - quotedAt(r)) / 86400e3); return `${d} day${d === 1 ? "" : "s"} ago`; };
    const lines = [
      `${due.length === 1 ? "This customer got a quote" : `These ${due.length} customers got a quote`} but ${due.length === 1 ? "hasn't" : "haven't"} reserved yet. One more quick call or text often books them:`, "",
      ...due.flatMap(r => [`• ${r.name}${r.lang === "es" ? " (Spanish)" : ""} · quote sent ${ago(r)}`, `  ${[r.phone, r.email].filter(Boolean).join(" · ")}`.trimEnd() || null,
        ...(r.options || []).slice(0, 2).map(o => `  ${o.itemName}, ${Rates.lenName(o.days)}${o.start ? ` (${Rates.whenOf(o.start, o.startTime)} to ${Rates.whenOf(o.end, o.endTime)})` : ""}: ${Rates.fmt(o.total)}`), ""].filter(x => x !== null)),
      "If they book, tap \"Reserved\". If they don't, tap \"Didn't rent\" and pick why.",
      env("PUBLIC_URL") ? `Open: ${env("PUBLIC_URL").replace(/\/+$/, "")}/staff` : "",
    ];
    const short = `Quote follow-up: ${due[0].name}${due[0].phone ? " " + due[0].phone : ""}${due.length > 1 ? ` and ${due.length - 1} more haven't` : " hasn't"} reserved yet. One more call?`;
    const r = await send(`Quote follow-up: ${due.length === 1 ? due[0].name : due.length + " customers"} ${due.length === 1 ? "hasn't" : "haven't"} reserved yet`, lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), short);
    return r.ok ? due : [];
  }

  // The alert for a new request: who, how to reach them, what they want, and where they came from.
  function newRequest(r, site, earlier = []) {
    if (!configured()) return;
    const what = (r.options || []).map(o => `${o.itemName}, ${Rates.lenName(o.days)}${o.start ? ` (${Rates.whenOf(o.start, o.startTime)} to ${Rates.whenOf(o.end, o.endTime)})` : ""}: ${Rates.fmt(o.total)}`);
    const kind = kindOf(r), from = fromOf(r, site);
    const lines = [
      `${kind}${r.origin === "desk" ? " from a kiosk" : ""}: ${r.name}${r.lang === "es" ? " (Spanish)" : ""}`,
      r.phone ? `Phone: ${r.phone}` : "", r.email ? `Email: ${r.email}` : "",
      earlier.length ? `Returning customer: ${earlier.length} earlier request${earlier.length === 1 ? "" : "s"}${earlier.some(x => Rates.stageOf(x) === "completed") ? `, rented ${earlier.filter(x => Rates.stageOf(x) === "completed").length}× before` : ""}` : "",
      ...what.map(w => `Vehicle: ${w}`),
      r.match ? `Price match: ${r.match.company} ${Rates.fmt(r.match.total)}` : "",
      r.shuttle ? `Needs the shuttle${r.pickup ? `: ${r.pickup}` : ""}` : "",
      r.reason === "service" ? `Service rental${r.helper ? `, advisor ${r.helper}` : ""}` : r.helper ? `Helped by: ${r.helper}` : "",
      r.claim ? `Insurance claim: ${[r.claim.insurer, r.claim.number ? "claim #" + r.claim.number : ""].filter(Boolean).join(", ")}` : "",
      r.message ? `Message: ${r.message}` : "",
      `From: ${from}`,
      env("PUBLIC_URL") ? `Open: ${env("PUBLIC_URL").replace(/\/+$/, "")}/staff` : "",
    ].filter(Boolean);
    const o = (r.options || [])[0];
    const short = `New rental lead: ${r.name}${r.phone ? ", " + r.phone : ""}. ${o ? `${o.itemName}, ${Rates.lenName(o.days)}. ` : ""}${kind === "Quote request" ? "" : kind + ". "}From ${from}.`;
    send(`New rental lead: ${r.name} (${kind})`, lines.join("\n"), short).catch(() => {});
  }

  return {
    newRequest, send, dailySummary, summaryText, scheduleSummary, followUp, quoteFollowUp,
    status: () => { const c = cfg(), at = summaryAt(); return { configured: configured(), to: c.to.map(mask), texts: c.textTo.map(mask), host: c.host, port: c.port, user: c.user ? mask(c.user) : "", from: c.from ? mask(c.from) : "", last, summary: { at: at ? `${at.h}:${String(at.m).padStart(2, "0")}` : null, last: lastSummary } }; },
  };
};
