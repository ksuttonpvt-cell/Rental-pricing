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
    from: env("SMTP_FROM") || env("SMTP_USER"), to: env("ALERT_TO").split(/[,;\s]+/).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)),
  });
  let last = null; // { at, ok, error, subject }
  const configured = () => { const c = cfg(); return !!(c.host && c.from && c.to.length); };
  const mask = a => a.replace(/^(.)(.*)(@.*)$/, (m, f, mid, d) => f + "•".repeat(Math.min(6, mid.length)) + d);

  // One SMTP conversation. Resolves when the server accepted the message.
  function smtp(c, subject, text) {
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
        `From: Rental leads <${c.from}>`, `To: ${c.to.join(", ")}`, `Subject: =?UTF-8?B?${b64(subject)}?=`, `Date: ${new Date().toUTCString()}`,
        `Message-ID: ${msgId}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "",
        b64(text).replace(/.{1,76}/g, "$&\r\n"),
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
            step = "quit"; write("QUIT"); done = true; clearTimeout(timer); resolve(); return;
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

  async function send(subject, text) {
    const c = cfg();
    if (!configured()) return { ok: false, error: "Alerts aren't set up (SMTP_HOST, SMTP_USER/SMTP_FROM and ALERT_TO in .env)." };
    try { await smtp(c, subject, text); last = { at: new Date().toISOString(), ok: true, subject }; return { ok: true }; }
    catch (e) { last = { at: new Date().toISOString(), ok: false, error: e.message, subject }; log.error(`Lead alert not sent: ${e.message}`); return { ok: false, error: e.message }; }
  }

  // The alert for a new request: who, how to reach them, what they want, and where they came from.
  function newRequest(r, site) {
    if (!configured()) return;
    const what = (r.options || []).map(o => `${o.itemName}, ${Rates.lenName(o.days)}${o.start ? ` (${o.start} to ${o.end})` : ""}: ${Rates.fmt(o.total)}`);
    const kind = r.callback ? `Call me back${r.bestTime && r.bestTime !== "anytime" ? ` (${r.bestTime})` : ""}` : r.ready ? "Ready to rent" : r.info ? "Question" : "Quote request";
    const from = r.ref && r.ref.name ? r.ref.name : r.source ? Rates.sourceLabel(site, r.source) : "Main website";
    const lines = [
      `${kind}${r.origin === "desk" ? " from a kiosk" : ""}: ${r.name}${r.lang === "es" ? " (Spanish)" : ""}`,
      r.phone ? `Phone: ${r.phone}` : "", r.email ? `Email: ${r.email}` : "",
      ...what.map(w => `Vehicle: ${w}`),
      r.match ? `Price match: ${r.match.company} ${Rates.fmt(r.match.total)}` : "",
      r.shuttle ? `Needs the shuttle${r.pickup ? `: ${r.pickup}` : ""}` : "",
      r.reason === "service" ? `Service rental${r.helper ? `, advisor ${r.helper}` : ""}` : r.helper ? `Helped by: ${r.helper}` : "",
      r.message ? `Message: ${r.message}` : "",
      `From: ${from}`,
      env("PUBLIC_URL") ? `Open: ${env("PUBLIC_URL").replace(/\/+$/, "")}/staff` : "",
    ].filter(Boolean);
    send(`New rental lead: ${r.name} (${kind})`, lines.join("\n")).catch(() => {});
  }

  return {
    newRequest, send,
    status: () => { const c = cfg(); return { configured: configured(), to: c.to.map(mask), host: c.host, last }; },
  };
};
