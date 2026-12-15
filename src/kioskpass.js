// Passcode for the dealership kiosk (/desk), which shows "Only at Corwin" prices such as service
// rental rates. Staff set it in Website → Kiosk. A tablet enters it once and gets a long-lasting
// cookie; changing or removing the passcode cancels every tablet's cookie.
// The passcode is never stored as typed (scrypt hash) and is kept apart from the public site data.
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const COOKIE = "kiosk";
const YEAR = 365 * 24 * 3600;

module.exports = function kioskPass(dataDir) {
  const file = path.join(dataDir, "kiosk-pass.json");
  let state = null; // { salt, hash, version, secret, setAt }
  try { state = JSON.parse(fs.readFileSync(file, "utf8")); if (!state || !state.hash) state = null; } catch {}
  const save = () => {
    if (state) fs.writeFileSync(file, JSON.stringify(state), { mode: 0o600 });
    else fs.rmSync(file, { force: true });
  };
  const hashOf = (code, salt) => crypto.scryptSync(String(code), salt, 32).toString("hex");
  const pass = () => state ? crypto.createHmac("sha256", state.secret).update(`kiosk:${state.version}`).digest("base64url") : "";
  const same = (a, b) => { a = Buffer.from(String(a || "")); b = Buffer.from(String(b || "")); return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b); };

  return {
    isSet: () => !!state,
    setAt: () => state ? state.setAt : null,
    // 4 to 12 letters or numbers.
    valid: code => /^[A-Za-z0-9]{4,12}$/.test(String(code || "")),
    set(code) {
      const salt = crypto.randomBytes(16).toString("hex");
      state = { salt, hash: hashOf(code, salt), version: ((state && state.version) || 0) + 1, secret: (state && state.secret) || crypto.randomBytes(32).toString("hex"), setAt: new Date().toISOString() };
      save();
    },
    clear() { state = null; save(); },
    check: code => !!state && same(hashOf(code, state.salt), state.hash),
    // Is this browser an unlocked dealership tablet? (Always true when no passcode is set.)
    unlocked(cookieValue) { return !state || same(cookieValue, pass()); },
    cookie(secure) { return `${COOKIE}=${pass()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${YEAR}${secure ? "; Secure" : ""}`; },
    COOKIE,
  };
};
