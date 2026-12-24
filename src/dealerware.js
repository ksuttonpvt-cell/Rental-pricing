"use strict";
/* Dealerware webhooks: Dealerware sends a message to /api/dealerware when a contract is booked,
   started, finished, updated or canceled.

   This first version only LEARNS what the messages look like: for each one it keeps the field
   names and value types, plus values of a few harmless fields (state, dates, vehicle model...).
   Customer details (names, phones, emails, addresses, licenses) are never stored. Once real
   messages have arrived, they'll be connected to the fleet calendar.

   The password (sent by Dealerware in the X-Webhook-Key header) is made by the site and kept in
   data/dealerware-key.txt; DEALERWARE_KEY in .env overrides it. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const HEADER = "X-Webhook-Key";
const STATES = ["booked", "started", "finished", "updated", "canceled"];

// Fields whose values are safe to keep (if short and not personal).
const SAFE_KEY = /(^|[_.-]|\b)(id|uuid|number|no|state|status|type|kind|event|action|trigger|resource|model|make|year|trim|class|category|group|color|colour|unit|stock|vin|plate|start|end|begin|from|to|date|time|at|on|pickup|pick_up|dropoff|drop_off|return|due|scheduled|expected|actual|created|updated|odometer|mileage|fuel|location|branch|dealer|duration|days|rate|reason)/i;
const PERSONAL_KEY = /name|email|e_mail|phone|mobile|cell|address|street|city|zip|postal|license|licence|dob|birth|ssn|insurance|policy|card|signature|note|comment|message|customer|driver|renter|contact|emergency|photo|image|url|token|secret|password/i;
const looksPersonal = v => /@/.test(v) || /\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.test(v) && !/^\d{4}-\d{2}-\d{2}/.test(v);

// The shape of a message: { "contract.vehicle.model": "string: Tacoma", "customer.name": "string", ... }
function shapeOf(value, prefix = "", out = {}, depth = 0, personal = false) {
  if (Object.keys(out).length >= 300) return out;
  if (value === null || value === undefined) { out[prefix || "(message)"] = "empty"; return out; }
  if (Array.isArray(value)) {
    out[prefix + "[]"] = `list of ${value.length}`;
    if (value.length && depth < 8) shapeOf(value[0], prefix + "[0]", out, depth + 1, personal);
    return out;
  }
  if (typeof value === "object") {
    if (depth >= 8) { out[prefix] = "object"; return out; }
    for (const [k, v] of Object.entries(value).slice(0, 120)) shapeOf(v, prefix ? `${prefix}.${k}` : k, out, depth + 1, personal || PERSONAL_KEY.test(k));
    return out;
  }
  const key = prefix.split(".").pop() || "", type = typeof value;
  let keep = !personal && !PERSONAL_KEY.test(key) && SAFE_KEY.test(key);
  if (type === "string") keep = keep && value.length <= 60 && !looksPersonal(value);
  out[prefix || "(message)"] = keep && type !== "object" ? `${type}: ${String(value).slice(0, 60)}` : type;
  return out;
}

function createDealerware({ dataDir, log = console.log }) {
  const keyFile = path.join(dataDir, "dealerware-key.txt");
  const logFile = path.join(dataDir, "dealerware.json");
  let book = { received: 0, byState: {}, lastAt: null, rejected: 0, lastRejectedAt: null, samples: [] };
  try { book = { ...book, ...JSON.parse(fs.readFileSync(logFile, "utf8")) }; } catch { /* none yet */ }
  const save = () => { try { fs.writeFileSync(logFile, JSON.stringify(book, null, 2)); } catch (e) { log("Could not save Dealerware log: " + e.message); } };

  const key = () => {
    const env = String(process.env.DEALERWARE_KEY || "").trim();
    if (env) return env;
    try { return fs.readFileSync(keyFile, "utf8").trim(); } catch { return ""; }
  };
  function makeKey() {
    const k = "dw_" + crypto.randomBytes(24).toString("base64url");
    fs.writeFileSync(keyFile, k, { mode: 0o600 });
    return k;
  }
  const same = (a, b) => { a = Buffer.from(String(a || "")); b = Buffer.from(String(b || "")); return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b); };

  // Read the message body whatever its type (Dealerware may not say it's JSON).
  const readRaw = (req, limit = 1_000_000) => new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > limit) { reject(Object.assign(new Error("Too large"), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });

  // Returns [status, body] for the HTTP answer.
  async function handle(req, url) {
    const k = key();
    const given = req.headers[HEADER.toLowerCase()] || url.searchParams.get("key") || "";
    // Handshake: answer a test or challenge so Dealerware knows the address works.
    const challenge = url.searchParams.get("challenge") || url.searchParams.get("hub.challenge");
    if (req.method === "GET") {
      if (k && !same(given, k)) return [401, { ok: false, error: "wrong_key" }];
      return [200, challenge ? { challenge } : { ok: true, ready: !!k }];
    }
    if (!k) return [503, { ok: false, error: "not_set_up" }];
    if (!same(given, k)) {
      book.rejected++; book.lastRejectedAt = new Date().toISOString(); save();
      return [401, { ok: false, error: "wrong_key" }];
    }
    const raw = await readRaw(req);
    let body = null; try { body = raw ? JSON.parse(raw) : {}; } catch { /* not JSON */ }
    if (body && typeof body === "object" && !Array.isArray(body) && (body.challenge || body.handshake) && Object.keys(body).length <= 3)
      return [200, { challenge: body.challenge || body.handshake }];
    const state = String(url.searchParams.get("state") || "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 20) || "unknown";
    const at = new Date().toISOString();
    book.received++; book.lastAt = at; book.byState[state] = (book.byState[state] || 0) + 1;
    const shape = body === null ? { "(message)": `not JSON, ${raw.length} characters, type ${String(req.headers["content-type"] || "?").slice(0, 60)}` } : shapeOf(body);
    book.samples.unshift({ at, state, shape });
    book.samples = book.samples.slice(0, 25);
    save();
    log(`Dealerware message received (${state}).`);
    return [200, { ok: true }];
  }

  const status = () => ({ ready: !!key(), fromEnv: !!String(process.env.DEALERWARE_KEY || "").trim(), header: HEADER, states: STATES,
    received: book.received, byState: book.byState, lastAt: book.lastAt, rejected: book.rejected, lastRejectedAt: book.lastRejectedAt, samples: book.samples });
  const clear = () => { book = { received: 0, byState: {}, lastAt: null, rejected: 0, lastRejectedAt: null, samples: [] }; save(); };

  return { handle, status, key, makeKey, clear, shapeOf };
}

module.exports = { createDealerware, shapeOf };
