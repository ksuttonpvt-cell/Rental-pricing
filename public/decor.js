/* Seasonal decorations on the website: things hanging along the top for holidays, and falling snow,
   hearts or confetti. Staff → Business info → Page decorations: Automatic (by the calendar) or Off, and
   "Snowy day" to make it snow today. Visitors can turn them off (remembered on their device). Nothing
   moves for people who ask their device for less motion. Purely for fun: no clicks, no tracking. */
(function () {
  "use strict";
  // [from MM-DD, to MM-DD, theme]
  const SEASONS = [
    ["02-07", "02-14", "valentine"], ["03-14", "03-17", "clover"], ["07-01", "07-05", "july4"],
    ["10-15", "10-31", "halloween"], ["11-20", "11-28", "fall"], ["12-01", "12-26", "christmas"],
    ["12-31", "12-31", "newyear"], ["01-01", "01-01", "newyear"], ["12-27", "12-30", "winter"], ["01-02", "01-15", "winter"],
  ];
  const THEMES = {
    valentine: { hang: ["❤️", "💕", "💗"], fall: "heart" },
    clover: { hang: ["☘️", "🍀"], fall: null },
    july4: { hang: ["⭐", "🇺🇸"], fall: "confetti", colors: ["#e5484d", "#ffffff", "#2b6cb0"] },
    halloween: { hang: ["🎃", "🦇", "👻", "🕸️"], fall: null },
    fall: { hang: ["🍂", "🍁"], fall: "leaf" },
    christmas: { lights: true, fall: "snow" },
    newyear: { hang: ["🎉", "✨", "🎊"], fall: "confetti", colors: ["#ffd36b", "#e5484d", "#4fd1c5", "#ffffff"] },
    winter: { hang: null, fall: "snow" },
    snow: { hang: null, fall: "snow", heavy: true },
    rain: { hang: null, fall: "rain" },
    wind: { hang: null, fall: "leaf" },
  };
  const OFF_KEY = "decorOff";
  // The store's date (Boulder), so "Snowy day" and the holidays follow the store, not the visitor's time zone.
  const localIso = () => { try { if (window.Rates && window.Rates.storeNow) return window.Rates.storeNow().iso; } catch {} const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  function themeFor(st, forced) {
    if (forced && THEMES[forced]) return forced;
    if (!st || st.decor === "off") return "";
    const today = localIso();
    if (st.snowDay && st.snowDay === today) return "snow";
    const md = today.slice(5);
    const hit = SEASONS.find(([a, b]) => md >= a && md <= b);
    return hit ? hit[2] : "";
  }
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  let canvas, raf = 0, parts = [], theme = null, layer, sizeFn = null, visFn = null;
  function start(st, opt = {}) {
    let forced = ""; try { forced = new URLSearchParams(location.search).get("decor") || ""; } catch {}
    let off = false; try { off = !opt.kiosk && localStorage.getItem(OFF_KEY) === "1"; } catch {}
    if (off && !forced) return;
    // Live Boulder weather (server.js → weatherNow) beats the calendar for what falls; ?decor=rain/wind/snow tries it.
    const wx = ["rain", "wind", "snow"].includes(forced) ? { kind: forced, windy: forced === "wind" } : (st && st.decor !== "off" && st.weatherNow) || null;
    const holiday = themeFor(st, ["rain", "wind", "snow"].includes(forced) ? "" : forced);
    const wxFall = wx && (wx.kind === "snow" || wx.kind === "rain") ? wx.kind : wx && wx.windy && !(THEMES[holiday] || {}).fall ? "leaf" : "";
    if (!holiday && !wxFall && !(wx && wx.windy)) return;
    const name = holiday || (wx.kind || "wind");
    theme = Object.assign({}, THEMES[holiday] || { hang: null, fall: null }, wxFall ? { fall: wxFall, heavy: wx.kind === "snow" } : {}, { windy: !!(wx && wx.windy) });
    if (theme.windy) { document.documentElement.classList.add("decor-windy"); if (!still()) setTimeout(blowLetters, 900); } // after the Spanish translation has run
    document.documentElement.classList.add("decor-" + name);
    layer = document.createElement("div"); layer.className = "decor"; layer.setAttribute("aria-hidden", "true");
    if (theme.lights) layer.innerHTML = `<div class="decor-lights">${Array.from({ length: 28 }, (_, i) => `<i style="--d:${(i % 4) * 0.4}s"></i>`).join("")}</div>`;
    else if (theme.hang) {
      const n = Math.min(14, Math.max(5, Math.round(innerWidth / 110)));
      layer.innerHTML = `<div class="decor-hang">${Array.from({ length: n }, (_, i) => `<span style="--len:${(innerWidth < 700 ? 8 : 18) + (i * 37) % (innerWidth < 700 ? 24 : 46)}px;--d:${(i % 5) * 0.35}s">${theme.hang[i % theme.hang.length]}</span>`).join("")}</div>`;
    }
    document.body.appendChild(layer);
    // A small switch so visitors can turn the decorations off.
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "decor-off"; btn.setAttribute("aria-label", window.SiteLang === "es" ? "Quitar decoración" : "Hide decorations"); btn.textContent = window.SiteLang === "es" ? "Quitar decoración ✕" : "Hide decorations ✕";
    btn.addEventListener("click", () => { try { localStorage.setItem(OFF_KEY, "1"); } catch {} stop(); btn.remove(); });
    if (!opt.kiosk) document.body.appendChild(btn);
    if (theme.fall && !still()) fall(theme);
  }
  // Windy: the big title's letters sway a little, like they're being blown.
  function blowLetters() {
    const h = document.getElementById("hero-title"); if (!h || h.dataset.blown) return;
    const text = h.textContent; h.dataset.blown = "1"; h.setAttribute("aria-label", text);
    let i = 0;
    h.innerHTML = text.split(/(\s+)/).map(w => /^\s+$/.test(w) ? w : `<span class="wind-word" aria-hidden="true">${[...w].map(ch => `<span class="wind-ch" style="--i:${i++}">${ch.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</span>`).join("")}</span>`).join("");
  }
  function stop() {
    document.documentElement.classList.remove("decor-windy");
    cancelAnimationFrame(raf); raf = 0; removeEventListener("resize", sizeFn || (() => {})); if (visFn) document.removeEventListener("visibilitychange", visFn); visFn = null;
    const off = document.querySelector(".decor-off"); if (off) off.remove();
    if (canvas) canvas.remove(); if (layer) layer.remove();
    document.documentElement.className = document.documentElement.className.replace(/\bdecor-\w+/g, "").trim();
  }
  function fall(th) {
    canvas = document.createElement("canvas"); canvas.className = "decor-fall"; canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    let W = 0, H = 0, dpr = Math.min(2, devicePixelRatio || 1);
    const size = () => { W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + "px"; canvas.style.height = H + "px"; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); sizeFn = size; addEventListener("resize", size);
    const count = Math.round((W < 700 ? 34 : 64) * (th.heavy ? 1.8 : th.fall === "snow" ? 1 : th.fall === "rain" ? 1.6 : 0.6));
    const drift = th.windy ? 2.6 : 0; // windy: everything blows sideways
    const make = top => ({ x: Math.random() * W, y: top ? -20 : Math.random() * H, r: th.fall === "snow" ? 1.2 + Math.random() * 2.6 : 5 + Math.random() * 5,
      vy: th.fall === "snow" ? 0.35 + Math.random() * 0.9 : th.fall === "rain" ? 9 + Math.random() * 5 : 0.6 + Math.random() * 1.1, sway: Math.random() * 6.28, spin: Math.random() * 6.28,
      c: th.colors ? th.colors[Math.floor(Math.random() * th.colors.length)] : "" });
    parts = Array.from({ length: count }, () => make(false));
    const leafC = ["#d97706", "#b45309", "#ea580c", "#a16207"];
    function frame() {
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.y += p.vy; p.sway += 0.012; p.spin += 0.04 + drift * 0.02; p.x += Math.sin(p.sway) * 0.4 + drift * (th.fall === "leaf" ? 1.6 : 1);
        if (p.x > W + 20) p.x = -20;
        if (p.y > H + 20) Object.assign(p, make(true));
        if (th.fall === "rain") { ctx.strokeStyle = "rgba(170,200,230,.55)"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - drift * 4, p.y - 14); ctx.stroke(); }
        else if (th.fall === "snow") { ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.shadowColor = "rgba(40,80,130,.6)"; ctx.shadowBlur = 3; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill(); ctx.shadowBlur = 0; }
        else if (th.fall === "heart") { ctx.fillStyle = "rgba(229,72,107,.75)"; heart(ctx, p.x, p.y, p.r); }
        else if (th.fall === "leaf") { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin); ctx.fillStyle = leafC[Math.floor(p.r) % 4]; ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r / 2, 0, 0, 6.29); ctx.fill(); ctx.restore(); }
        else { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore(); }
      }
      raf = requestAnimationFrame(frame);
    }
    visFn = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (canvas.isConnected && !raf) raf = requestAnimationFrame(frame); };
    document.addEventListener("visibilitychange", visFn);
    raf = requestAnimationFrame(frame);
  }
  function heart(ctx, x, y, s) {
    ctx.beginPath(); ctx.moveTo(x, y + s * 0.3);
    ctx.bezierCurveTo(x, y, x - s, y, x - s, y + s * 0.4); ctx.bezierCurveTo(x - s, y + s * 0.9, x, y + s * 1.1, x, y + s * 1.4);
    ctx.bezierCurveTo(x, y + s * 1.1, x + s, y + s * 0.9, x + s, y + s * 0.4); ctx.bezierCurveTo(x + s, y, x, y, x, y + s * 0.3); ctx.fill();
  }
  window.Decor = { start, stop, themeFor };
})();
