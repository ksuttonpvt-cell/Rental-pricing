const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeVehicleCode, vinSuffix, modelYear, decodeVehicleCode } = require("../public/vehicle-codes.js");

test("original format matches established Tacoma and 4Runner tag examples", () => {
  assert.equal(makeVehicleCode("TAC", "HB", "3TMLB5JN5TM275119", "original").code, "TACHBTM275119");
  assert.equal(makeVehicleCode("4R", "EV", "JTEVA5BR0T5133095", "original").code, "4REVT5133095");
});

test("preferred short format matches Land Cruiser and derives the 2026/27 year from VIN", () => {
  assert.deepEqual(makeVehicleCode("LCR", "HBGS", "JTEABFAJ2VK091417"), {
    model: "LCR", color: "HBGS", suffix: "VK091417", year: 2027, code: "LCRHBGS271417"
  });
  assert.equal(makeVehicleCode("TAC", "HB", "3TMLB5JN5TM275119").code, "TACHB265119");
  assert.equal(makeVehicleCode("LCR", "HBGS", "JTEABFAJ2VK091417", "original").code, "LCRHBGSVK091417");
});

test("the new 4Runner model code ANT makes and decodes tags", () => {
  assert.equal(makeVehicleCode("ANT", "EV", "JTEVA5BR0T5133095").code, "ANTEV263095");
  assert.equal(makeVehicleCode("ANT", "EV", "JTEVA5BR0T5133095", "original").code, "ANTEVT5133095");
  const found = decodeVehicleCode("ANTEV263095", { models: { ANT: "4Runner (new)", "4R": "4Runner" }, colors: { EV: "Everest" } });
  assert.ok(found.some(m => m.model === "ANT" && m.color === "EV"), JSON.stringify(found));
});

test("the Inked color IK works with the new 4Runner", () => {
  assert.equal(makeVehicleCode("ANT", "IK", "JTEVA5BR0T5133095").code, "ANTIK263095");
  const found = decodeVehicleCode("ANTIK263095", { models: { ANT: "4Runner (new)", "4R": "4Runner" }, colors: { IK: "Inked", IC: "Ice Cap" } });
  assert.ok(found.some(m => m.model === "ANT" && m.color === "IK" && m.year === 2026), JSON.stringify(found));
});

test("accepts VIN suffixes, custom codes, lowercase and pasted spaces", () => {
  assert.equal(makeVehicleCode(" 4rh ", " ev ", " t5 056395 ", "original").code, "4RHEVT5056395");
  assert.equal(makeVehicleCode("CUST", "X1", "VK091417").code, "CUSTX1271417");
});

test("checks year overrides against the 30-year VIN cycle", () => {
  assert.equal(modelYear("VK091417"), 2027);
  assert.equal(modelYear("VK091417", 1997), 1997);
  assert.equal(modelYear("1K091417"), 2031);
  assert.throws(() => modelYear("VK091417", 2026), /doesn't match/);
  assert.throws(() => modelYear("UK091417"), /invalid/);
});

test("rejects malformed codes, invalid VIN lengths, forbidden letters and check digit typos", () => {
  assert.throws(() => makeVehicleCode("", "HB", "VK091417"), /model/);
  assert.throws(() => makeVehicleCode("LCR", "HB-GS", "VK091417"), /color/);
  assert.throws(() => vinSuffix("091417"), /17-character/);
  assert.throws(() => vinSuffix("VK09I417"), /without I/);
  assert.throws(() => vinSuffix("JTEABFAJ3VK091417"), /check digit/);
  assert.throws(() => makeVehicleCode("LCR", "HBGS", "VK091A17"), /ending digits/);
});

/* Use the actual code catalog shown in Staff, so decoder tests check the live select options. */
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const staffHtml = readFileSync(join(__dirname, "../public/staff.html"), "utf8");
function catalogFromSelect(id) {
  const start = staffHtml.indexOf('<select id="' + id + '">');
  assert.notEqual(start, -1);
  const body = staffHtml.slice(start, staffHtml.indexOf("</select>", start));
  return Object.fromEntries(Array.from(body.matchAll(/<option value="([A-Z0-9]{1,8})">([^<]+) — [A-Z0-9]+<\/option>/g))
    .map(m => [m[1], m[2]]));
}
const catalog = { models: catalogFromSelect("vc-model"), colors: catalogFromSelect("vc-color") };

test("decodes the preferred Land Cruiser code and discloses its legitimate ambiguity", () => {
  const matches = decodeVehicleCode("LCRHBGS271417", catalog);
  assert.equal(matches.length, 2);
  assert.deepEqual(matches[0], {
    format: "short", model: "LCR", modelName: "Land Cruiser", color: "HBGS",
    colorName: "Heritage Blue / Grayscape", year: 2027, vinEnding: "1417"
  });
  assert.equal(matches[1].format, "original");
  assert.equal(matches[1].vinEnding, "GS271417");
  assert.deepEqual(decodeVehicleCode("LCRHBGS271417", { ...catalog, format: "short" }), [matches[0]]);
});

test("decodes existing tags, including standard and hybrid Tacomas", () => {
  const tac = decodeVehicleCode("TACHBTM275119", catalog);
  assert.equal(tac.length, 1);
  assert.deepEqual(tac[0], {
    format: "original", model: "TAC", modelName: "Tacoma", color: "HB",
    colorName: "Heritage Blue", year: 2026, vinEnding: "TM275119"
  });
  const hybrid = decodeVehicleCode("TACHHBTT074510", catalog)[0];
  assert.equal(hybrid.modelName, "Tacoma Hybrid");
  assert.equal(hybrid.vinEnding, "TT074510");
  assert.equal(decodeVehicleCode("LCRHBGSVK091417", catalog)[0].vinEnding, "VK091417");
  assert.equal(decodeVehicleCode("tachb-26-5119", catalog)[0].year, 2026);
});

test("supports custom model/color tags with a supplied model prefix", () => {
  assert.throws(() => decodeVehicleCode("CUSTX1271417", catalog), /custom tag/);
  const custom = decodeVehicleCode("CUSTX1271417", { ...catalog, format: "short", modelHint: "CUST" })[0];
  assert.equal(custom.modelName, "Custom model");
  assert.equal(custom.color, "X1");
  assert.equal(custom.vinEnding, "1417");
  assert.equal(custom.year, 2027);
});

test("decoder refuses malformed or unknown tags", () => {
  assert.throws(() => decodeVehicleCode("<not-a-tag>", catalog), /complete rental tag/);
  assert.throws(() => decodeVehicleCode("LCRHBGS271417", { ...catalog, modelHint: "_LCR" }), /valid model code/);
  assert.throws(() => decodeVehicleCode("UNKNOWN123456", catalog), /No matching/);
});
