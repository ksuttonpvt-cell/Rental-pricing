const { test } = require("node:test");
const assert = require("node:assert/strict");
const { makeVehicleCode, vinSuffix, modelYear } = require("../public/vehicle-codes.js");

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
