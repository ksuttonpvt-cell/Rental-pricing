"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Rates = require("../public/shared.js");
const createUsage = require("../src/usage.js");

test("tagged links keep public labels and strip them from a shareable URL", () => {
  assert.deepEqual(Rates.arrivalTags("https://rentalsaroundtown.com/sundance?src=instagram&campaign=Sundance-2027&post=2027-01-08-tickets&preview=1#estimate"), {
    src: "instagram", campaign: "sundance-2027", post: "2027-01-08-tickets",
    changed: true, cleanPath: "/sundance?preview=1#estimate"
  });
  assert.equal(Rates.arrivalTags("https://rentalsaroundtown.com/?src=text").src, "text");
  assert.equal(Rates.arrivalTags("https://rentalsaroundtown.com/").changed, false);
  assert.equal(Rates.marketingTag("a@b.example"), "");
  assert.equal(Rates.marketingTag("<script>"), "");
  assert.equal(Rates.marketingTag("x".repeat(65)), "");
  assert.equal(Rates.marketingTag({}), "");
});

test("marketing aggregation counts anonymous visits and distinct actions, not bookings", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rental-marketing-"));
  const u = createUsage(dir, Rates);
  const req = { headers: { "user-agent": "Mozilla/5.0 (iPhone)" } };
  const page = "page:sundance";
  const visit = (v, data = {}, opt = {}) => u.visit(req, { v, lang: "en", ...data }, "view", "", page, opt);
  const a = "0000000000000001", b = "0000000000000002", c = "0000000000000003";
  assert.equal(visit(a, { src: "instagram", campaign: "sundance-2027", post: "jan08-tickets" }), true);
  assert.equal(visit(b, { src: "instagram", campaign: "sundance-2027", post: "jan08-tickets" }), true);
  assert.equal(visit(c, { src: "facebook", campaign: "sundance-2027", post: "jan08-tickets" }), true);
  visit(a, { src: "instagram", campaign: "sundance-2027", post: "different-link" });
  u.visit(req, { v: a }, "step", "form", page);
  u.visit(req, { v: a }, "step", "sent", page);
  u.visit(req, { v: a }, "step", "sent", page);
  u.visit(req, { v: a }, "tap", "call", page);
  u.visit(req, { v: a }, "tap", "call", page);
  u.visit(req, { v: b }, "step", "form", page);
  assert.equal(visit("0000000000000004", { src: "instagram" }), true);
  assert.equal(visit("0000000000000005", { src: "instagram", campaign: "name@example.com", post: "<script>" }), true);
  assert.equal(visit("0000000000000006", { src: "instagram", campaign: "staff" }, { staff: true }), false);
  assert.equal(u.visit({headers:{"user-agent":"headless"}}, {v:"0000000000000007",campaign:"bot"}, "view", "", page), false);
  assert.equal(u.visit(req, {v:"0000000000000008",campaign:"no-kiosk"}, "view", "", "kiosk:main"), false);
  assert.equal(visit("not-a-visit", {campaign:"invalid-id"}), false);
  const rows = u.summary({}, [], 7).marketing.rows;
  assert.deepEqual(rows, [
    { source: "Instagram", campaign: "sundance-2027", post: "jan08-tickets", visits: 2, formsOpened: 2, requestsSent: 1, contactVisits: 1 },
    { source: "Facebook", campaign: "sundance-2027", post: "jan08-tickets", visits: 1, formsOpened: 0, requestsSent: 0, contactVisits: 0 }
  ]);
  u.save();
  const raw = JSON.parse(fs.readFileSync(path.join(dir, "visits.json"), "utf8"));
  assert.equal(raw.visits.find(v => v.id === a).post, "jan08-tickets");
  assert.equal(raw.visits.find(v => v.id === "0000000000000005").campaign, undefined);
  assert.equal(JSON.stringify(raw).includes("name@example.com"), false);
  const u2 = createUsage(dir, Rates);
  assert.deepEqual(u2.summary({}, [], 7).marketing.rows, rows);
  fs.rmSync(dir, { recursive: true, force: true });
});
