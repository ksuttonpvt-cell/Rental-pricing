// Weekly health check email (Mondays): did every nightly backup happen, is the disk getting full,
// was the website off (this PC asleep, restarted or crashed), and did pages show errors.
// The site writes a small "still running" mark every 2 minutes; a gap between marks is time the
// website was off. (If the PC was on but its internet was down, that doesn't show here: the free
// UptimeRobot check covers that.)
"use strict";
const fs = require("fs");
const path = require("path");

module.exports = function health({ dataDir, backups, alerts, log = console }) {
  const FILE = path.join(dataDir, "health.json"), BEAT = path.join(dataDir, ".heartbeat");
  const DAY = 86400e3, GAP = 10 * 60e3; // off for more than 10 minutes counts
  let h = { outages: [], starts: [], errors: {} };
  try { h = Object.assign(h, JSON.parse(fs.readFileSync(FILE, "utf8"))); } catch {}
  const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const save = () => { try { fs.writeFileSync(FILE, JSON.stringify(h)); } catch (e) { log.error(`Health log not saved: ${e.message}`); } };
  const trim = () => {
    const cut = Date.now() - 60 * DAY;
    h.outages = h.outages.filter(o => new Date(o.to).getTime() > cut).slice(-200);
    h.starts = h.starts.filter(s => new Date(s).getTime() > cut).slice(-500);
    for (const k of Object.keys(h.errors)) if (new Date(k + "T00:00:00").getTime() < cut) delete h.errors[k];
  };

  // At start-up: was the website off since the last mark?
  function start() {
    const now = new Date();
    try {
      const last = new Date(fs.readFileSync(BEAT, "utf8").trim());
      if (!isNaN(last) && now - last > GAP) h.outages.push({ from: last.toISOString(), to: now.toISOString() });
    } catch {}
    h.starts.push(now.toISOString()); trim(); save(); beat();
    setInterval(() => { beat(); if (dirty) { dirty = false; save(); } }, 2 * 60e3).unref();
  }
  function beat() { try { fs.writeFileSync(BEAT, new Date().toISOString()); } catch {} }
  let dirty = false;
  function error() { const k = dayKey(new Date()); h.errors[k] = (h.errors[k] || 0) + 1; dirty = true; }

  const dur = ms => { const m = Math.round(ms / 60e3); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} hr ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${Math.floor(m / 1440)} day${m >= 2880 ? "s" : ""} ${Math.floor(m % 1440 / 60)} hr`; };
  const when = iso => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  // The report for the last 7 days. Returns { subject, text, short, problems }.
  function report(now = Date.now()) {
    const since = now - 7 * DAY, problems = [], lines = [];
    // Backups: one nightly backup a day.
    let list = []; try { list = backups.list(); } catch {}
    const days = new Set(list.filter(b => new Date(b.at).getTime() > since).map(b => dayKey(new Date(b.at))));
    const missing = [];
    for (let i = 1; i <= 7; i++) { const d = new Date(now - i * DAY); if (!days.has(dayKey(d))) missing.push(d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })); }
    if (missing.length) problems.push(`Backups missing for ${missing.length} day${missing.length === 1 ? "" : "s"} (${missing.join(", ")}). The PC was probably off or asleep at night.`);
    lines.push(`Backups: ${days.size} of the last 7 days backed up${list[0] ? ` (latest ${when(list[0].at)})` : ""}.`);
    // Restore test: open the newest backup and check every file in it reads back complete.
    if (list[0]) {
      const bad = [], got = {};
      for (const f of ["site.json", "requests.json", "users.json"]) {
        try {
          const v = JSON.parse(fs.readFileSync(path.join(backups.dir, list[0].name, f), "utf8"));
          const ok = f === "site.json" ? Array.isArray(v.sections) && v.settings : Array.isArray(v);
          if (!ok) bad.push(f); else got[f] = f === "site.json" ? v.sections.reduce((s, x) => s + (x.items || []).length, 0) : v.length;
        } catch (e) { if (!(f === "requests.json" && e.code === "ENOENT")) bad.push(f); }
      }
      if (bad.length) problems.push(`The newest backup didn't open cleanly (${bad.join(", ")}). Make a new backup in Staff → Server and check again.`);
      else lines.push(`Restore test: the newest backup opens fine (${got["site.json"]} prices, ${got["requests.json"] ?? 0} requests, ${got["users.json"]} staff login${got["users.json"] === 1 ? "" : "s"}).`);
    }
    let copy = null; try { copy = backups.copyStatus(); } catch {}
    if (copy && copy.on) {
      if (copy.last && copy.last.ok === false) problems.push(`The second backup copy failed: ${copy.last.error || "unknown error"}. Check that the backup folder (OneDrive, USB drive) is there.`);
      lines.push(`Second copy: ${copy.last ? (copy.last.ok === false ? "FAILED" : `OK${copy.last.at ? `, ${when(copy.last.at)}` : ""}`) : "not made yet"}.`);
    } else lines.push("Second copy: off (BACKUP_COPY_TO isn't set in .env).");
    // Disk space where the website keeps its data.
    try {
      const s = fs.statfsSync(dataDir), free = s.bavail * s.bsize, total = s.blocks * s.bsize, gb = free / 1e9;
      lines.push(`Disk: ${gb.toFixed(1)} GB free (${Math.round(free / total * 100)}%).`);
      if (gb < 5 || free / total < 0.1) problems.push(`The disk is getting full: only ${gb.toFixed(1)} GB free. Delete old files or empty the Recycle Bin.`);
    } catch { lines.push("Disk: couldn't check."); }
    // Time the website was off.
    const outs = h.outages.filter(o => new Date(o.to).getTime() > since).map(o => ({ from: Math.max(since, new Date(o.from).getTime()), to: new Date(o.to).getTime() }));
    const off = outs.reduce((s, o) => s + o.to - o.from, 0);
    if (outs.length) {
      lines.push(`Website off: ${outs.length} time${outs.length === 1 ? "" : "s"}, ${dur(off)} in all (${(100 - off / (7 * DAY) * 100).toFixed(1)}% up).`);
      outs.slice(-5).forEach(o => lines.push(`  • ${when(new Date(o.from).toISOString())} for ${dur(o.to - o.from)}`));
      if (off > 2 * 3600e3) problems.push(`The website was off for ${dur(off)} this week. Set the PC to never sleep while plugged in, and check Windows Update restart times.`);
    } else lines.push("Website off: never (100% up while this PC was running the site).");
    const starts = h.starts.filter(s => new Date(s).getTime() > since).length;
    lines.push(`Restarts: ${starts}${starts > 10 ? " (a lot; updates restart it too, but this many may mean it's crashing)" : ""}.`);
    if (starts > 20) problems.push(`The website restarted ${starts} times this week. That may mean it's crashing; check the log in Staff → Server.`);
    let errs = 0; for (const [k, n] of Object.entries(h.errors)) if (new Date(k + "T23:59:59").getTime() > since) errs += n;
    lines.push(`Page errors: ${errs}.`);
    if (errs > 20) problems.push(`${errs} page errors this week. Check the log in Staff → Server.`);
    const subject = problems.length ? `Website health: ${problems.length} thing${problems.length === 1 ? "" : "s"} to check` : "Website health: all good";
    const text = [problems.length ? "Needs a look:" : "Everything looks good this week.", ...problems.map(p => `• ${p}`), "", "The last 7 days:", ...lines, "",
      "(Time the PC's internet was down doesn't show here. The free UptimeRobot check emails you about that right away.)"].join("\n");
    return { subject, text, short: problems.length ? `${subject}. Details are in your email.` : "Website health: all good this week.", problems };
  }
  async function send() { const r = report(); return alerts.send(r.subject, r.text, r.short); }

  // Mondays at WEEKLY_HEALTH_AT (this PC's time, default 08:00); "off" turns it off.
  function schedule() {
    const v = String(process.env.WEEKLY_HEALTH_AT || "").trim().toLowerCase();
    if (/^(off|no|0|false)$/.test(v)) return;
    const m = /^(\d{1,2}):(\d{2})$/.exec(v || "08:00"), at = m && +m[1] < 24 && +m[2] < 60 ? [+m[1], +m[2]] : [8, 0];
    const next = new Date(); next.setHours(at[0], at[1], 0, 0);
    while (next <= new Date() || next.getDay() !== 1) next.setDate(next.getDate() + 1);
    setTimeout(async () => { try { await send(); } catch (e) { log.error(`Health email failed: ${e.message}`); } schedule(); }, Math.min(next - Date.now(), 2 ** 31 - 1)).unref();
  }
  return { start, error, report, send, schedule };
};
