/* Live Boulder weather for the website's decorations: rain, snow or wind, from the free US National
   Weather Service (no account or key). Boulder Municipal Airport (KBDU), with Rocky Mountain Metro
   (KBJC) as the backup when Boulder's station leaves a reading out. Checked every 10 minutes. */
const https = require("https");

const STATIONS = ["KBDU", "KBJC"];
const EVERY = 10 * 60e3, STALE = 2 * 3600e3;

function get(url) {
  return new Promise(resolve => {
    const req = https.get(url, { headers: { "User-Agent": "rental-site-weather/1.0", Accept: "application/geo+json" }, timeout: 15000 }, res => {
      let body = ""; res.setEncoding("utf8");
      res.on("data", c => { body += c; if (body.length > 2e6) req.destroy(); });
      res.on("end", () => { try { resolve(res.statusCode === 200 ? JSON.parse(body) : null); } catch { resolve(null); } });
      res.on("error", () => resolve(null)); res.on("close", () => resolve(null));
    });
    req.on("timeout", () => req.destroy()); req.on("error", () => resolve(null));
  });
}

// What the website shows: "snow", "rain", "wind" or "" (nothing), plus the wind in mph.
function classify(obs) {
  const ok = obs.filter(o => o && o.timestamp && Date.now() - Date.parse(o.timestamp) < STALE);
  if (!ok.length) return null;
  const text = ok.map(o => [o.textDescription, ...(o.presentWeather || []).map(w => w.rawString || w.weather)].filter(Boolean).join(" ")).join(" ");
  const kmh = v => (v && typeof v.value === "number" ? v.value : 0);
  const wind = Math.max(...ok.map(o => kmh(o.windSpeed))), gust = Math.max(...ok.map(o => kmh(o.windGust)));
  const mph = Math.round(wind / 1.609), gustMph = Math.round(gust / 1.609);
  const kind = /snow|flurr|sleet|ice pellets|freezing|blizzard/i.test(text) ? "snow"
    : /rain|drizzle|shower|thunder/i.test(text) ? "rain"
    : mph >= 20 || gustMph >= 30 ? "wind" : "";
  return { kind, windy: mph >= 20 || gustMph >= 30, mph, gustMph, text: (ok[0].textDescription || "").slice(0, 60), at: ok[0].timestamp };
}

function createWeather({ log = console.log } = {}) {
  let now = null, timer = null;
  async function check() {
    const obs = await Promise.all(STATIONS.map(s => get(`https://api.weather.gov/stations/${s}/observations/latest`).then(j => j && j.properties)));
    const w = classify(obs);
    if (w) { if (!now || now.kind !== w.kind) log(`Boulder weather: ${w.text || "clear"}${w.kind ? ` (website shows ${w.kind})` : ""}.`); now = w; }
    else now = null; // no fresh reading: show no weather rather than an old one
  }
  function start() { if (timer) return; check(); timer = setInterval(check, EVERY); timer.unref(); }
  const current = () => (now && Date.now() - Date.parse(now.at) < STALE ? now : null);
  return { start, current, check };
}

module.exports = { createWeather, classify };
