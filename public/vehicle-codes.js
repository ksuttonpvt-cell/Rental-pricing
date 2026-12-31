/* Corwin rental tags: preferred short MODEL + COLOR + YEAR + VIN last 4,
   or original MODEL + COLOR + VIN last 8. All calculations stay in the browser. */
(function () {
  "use strict";
  const vinChars = /^[A-HJ-NPR-Z0-9]+$/;
  const codeChars = /^[A-Z0-9]{1,8}$/;
  const yearCodes = "ABCDEFGHJKLMNPRSTVWXY123456789";
  const weights = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
  const letterValues = {
    A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
    J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2,
    T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9
  };
  const normalizeCode = value => String(value || "").trim().toUpperCase();
  const normalizeVin = value => normalizeCode(value).replace(/\s/g, "");

  function vinSuffix(value) {
    const vin = normalizeVin(value);
    if (vin.length !== 8 && vin.length !== 17)
      throw new Error("Enter the full 17-character VIN or its last 8 characters.");
    if (!vinChars.test(vin))
      throw new Error("VINs contain letters and numbers only, without I, O or Q.");
    if (vin.length === 17) {
      const sum = Array.from(vin).reduce((n, ch, i) =>
        n + (letterValues[ch] ?? Number(ch)) * weights[i], 0);
      const check = sum % 11;
      if (vin[8] !== (check === 10 ? "X" : String(check)))
        throw new Error("The VIN check digit doesn't match. Please check the VIN for typing errors.");
    }
    return vin.slice(-8);
  }

  // Model-year VIN codes repeat every 30 years. Current rentals use the 2010–2039 cycle.
  function modelYear(suffix, override = "") {
    const index = yearCodes.indexOf(suffix[0]);
    if (index < 0) throw new Error("The VIN's model-year character is invalid.");
    const decoded = 2010 + index;
    const raw = String(override ?? "").trim();
    if (!raw) return decoded;
    const year = Number(raw);
    if (!/^\d{4}$/.test(raw) || year < 1980 || year > 2069 || (year - decoded) % 30 !== 0)
      throw new Error("The entered model year doesn't match the VIN's year character.");
    return year;
  }

  function makeVehicleCode(modelValue, colorValue, vinValue, format = "short", yearOverride = "") {
    const model = normalizeCode(modelValue), color = normalizeCode(colorValue);
    if (!codeChars.test(model))
      throw new Error("Choose a model or enter a 1–8 character model code (letters and numbers).");
    if (!codeChars.test(color))
      throw new Error("Choose a color or enter a 1–8 character color code (letters and numbers).");
    const suffix = vinSuffix(vinValue);
    if (format === "original")
      return { model, color, suffix, year: null, code: model + color + suffix };
    if (format !== "short") throw new Error("Choose a valid code format.");
    const year = modelYear(suffix, yearOverride);
    const last4 = suffix.slice(-4);
    if (!/^\d{4}$/.test(last4))
      throw new Error("Short tags require four VIN-ending digits. Use the original format instead.");
    return { model, color, suffix, year, code: model + color + String(year).slice(-2) + last4 };
  }

  function decodeVehicleCode(value, { models = {}, colors = {}, format = "auto", modelHint = "" } = {}) {
    const tag = normalizeCode(value).replace(/[\s-]/g, "");
    if (!/^[A-Z0-9]{8,24}$/.test(tag))
      throw new Error("Enter a complete rental tag using letters and numbers.");
    if (!["auto", "short", "original"].includes(format))
      throw new Error("Choose a valid code format.");
    const hint = normalizeCode(modelHint);
    if (hint && !codeChars.test(hint))
      throw new Error("Enter a valid model code (1–8 letters and numbers).");
    const lookup = (catalog, code) => Object.prototype.hasOwnProperty.call(catalog, code) ? catalog[code] : "";
    const matches = [];
    for (const kind of format === "auto" ? ["short", "original"] : [format]) {
      const tailLength = kind === "short" ? 6 : 8;
      const prefix = tag.slice(0, -tailLength), tail = tag.slice(-tailLength);
      let year, vinEnding;
      if (prefix.length < 2 || prefix.length > 16) continue;
      if (kind === "short") {
        if (!/^\d{6}$/.test(tail)) continue;
        const yy = Number(tail.slice(0, 2));
        if (yy >= 70 && yy < 80) continue;
        year = (yy >= 80 ? 1900 : 2000) + yy;
        vinEnding = tail.slice(-4);
      } else {
        if (!vinChars.test(tail)) continue;
        try { year = modelYear(tail); } catch { continue; }
        vinEnding = tail;
      }
      for (const model of hint ? [hint] : Object.keys(models)) {
        if (!codeChars.test(model) || !prefix.startsWith(model)) continue;
        const color = prefix.slice(model.length);
        if (!codeChars.test(color)) continue;
        const modelName = lookup(models, model), colorName = lookup(colors, color);
        if (!hint && (!modelName || !colorName)) continue;
        matches.push({ format: kind, model, modelName: modelName || "Custom model",
          color, colorName: colorName || "Custom color", year, vinEnding });
      }
    }
    if (!matches.length)
      throw new Error("No matching model/color codes found. For a custom tag, enter its model code and choose the correct format.");
    return matches;
  }

  function mountDecoder(doc, modelSelect, colorSelect) {
    const $ = id => doc.getElementById(id);
    const form = $("vc-decode-form");
    if (!form) return { reset() {} };
    const catalog = select => Object.fromEntries(Array.from(select.options)
      .filter(o => codeChars.test(o.value))
      .map(o => [o.value, o.textContent.split(" — ")[0].trim()]));
    const models = catalog(modelSelect), colors = catalog(colorSelect);
    const input = $("vc-decode-tag"), format = $("vc-decode-format"), model = $("vc-decode-model");
    const status = $("vc-decode-status"), results = $("vc-decode-results"), note = $("vc-decode-note");
    const generateButton = $("vc-view-generate"), decodeButton = $("vc-view-decode");

    function showDecode(decode) {
      $("vc-generator").hidden = decode;
      $("vc-decoder").hidden = !decode;
      generateButton.setAttribute("aria-pressed", String(!decode));
      decodeButton.setAttribute("aria-pressed", String(decode));
      if (decode) input.focus();
    }

    function say(msg, tone = "") {
      status.textContent = msg;
      status.className = tone;
    }
    function render() {
      results.replaceChildren();
      note.hidden = true;
      if (!input.value.trim()) {
        say("Paste a vehicle code to decode it.");
        return;
      }
      let matches;
      try {
        matches = decodeVehicleCode(input.value, { models, colors, format: format.value, modelHint: model.value });
      } catch (err) {
        say(err.message, "note-err");
        return;
      }
      say(matches.length > 1
        ? "More than one interpretation fits. The preferred short format appears first; choose the format or model code to narrow the results."
        : "Rental tag decoded.", matches.length > 1 ? "muted" : "note-ok");
      for (const match of matches) {
        const card = doc.createElement("div");
        const heading = doc.createElement("h3");
        heading.textContent = match.format === "short" ? "Short format" : "Original format";
        heading.style.marginBottom = "8px";
        card.append(heading);
        const summary = doc.createElement("ul");
        summary.className = "summary";
        const rows = [
          ["Model", match.modelName + " (" + match.model + ")"],
          ["Exterior color", match.colorName + " (" + match.color + ")"],
          [match.format === "original" ? "Year (assumed VIN cycle)" : "Model year", String(match.year)],
          [match.format === "original" ? "VIN (last 8)" : "VIN (last 4)", match.vinEnding]
        ];
        for (const [label, value] of rows) {
          const row = doc.createElement("li"), name = doc.createElement("span"), detail = doc.createElement("b");
          name.textContent = label;
          detail.textContent = value;
          row.append(name, detail);
          summary.append(row);
        }
        card.append(summary);
        results.append(card);
      }
      note.textContent = matches.some(m => m.format === "original")
        ? "Original-format year codes repeat every 30 years; this assumes the 2010–2039 model-year cycle. A tag alone does not identify a unique vehicle."
        : "A tag alone does not identify a unique vehicle or contain the full VIN.";
      note.hidden = false;
    }
    function clear() {
      form.reset();
      render();
    }
    form.addEventListener("submit", e => e.preventDefault());
    form.addEventListener("input", render);
    form.addEventListener("change", render);
    $("vc-decode-reset").addEventListener("click", () => { clear(); input.focus(); });
    generateButton.addEventListener("click", () => showDecode(false));
    decodeButton.addEventListener("click", () => showDecode(true));
    render();
    return { reset() { clear(); showDecode(false); } };
  }

  function mount(doc) {
    const $ = id => doc.getElementById(id);
    const form = $("vc-form");
    if (!form) return { reset() {} };
    const model = $("vc-model"), color = $("vc-color"), vin = $("vc-vin");
    const format = $("vc-format"), year = $("vc-year");
    const customModel = $("vc-model-custom"), customColor = $("vc-color-custom");
    const output = $("vc-code"), copy = $("vc-copy"), status = $("vc-status");
    const part = (id, value) => { $(id).textContent = value || "—"; };
    function say(msg, tone = "") { status.textContent = msg; status.className = tone; }
    function render() {
      $("vc-model-custom-wrap").hidden = model.value !== "custom";
      $("vc-color-custom-wrap").hidden = color.value !== "custom";
      const m = normalizeCode(model.value === "custom" ? customModel.value : model.value);
      const c = normalizeCode(color.value === "custom" ? customColor.value : color.value);
      part("vc-model-part", codeChars.test(m) ? m : "");
      part("vc-color-part", codeChars.test(c) ? c : "");
      let suffix = "";
      try { suffix = vinSuffix(vin.value); } catch {}
      const short = format.value === "short";
      $("vc-year-wrap").hidden = !short;
      $("vc-year-row").hidden = !short;
      $("vc-short-note").hidden = !short;
      $("vc-vin-label").textContent = short ? "VIN (last 4)" : "VIN (last 8)";
      part("vc-vin-part", short ? suffix.slice(-4) : suffix);
      year.placeholder = "Auto from VIN";
      let decodedYear = "";
      if (short && suffix) {
        try {
          year.placeholder = String(modelYear(suffix)) + " (from VIN)";
          decodedYear = modelYear(suffix, year.value);
        } catch {}
      }
      part("vc-year-part", decodedYear);
      output.value = "";
      copy.disabled = true;
      if (!m || !c || !normalizeVin(vin.value)) {
        say("Choose a model and color, then enter a VIN.");
        return;
      }
      try {
        output.value = makeVehicleCode(m, c, vin.value, format.value, year.value).code;
        copy.disabled = false;
        say("Ready to copy.", "note-ok");
      } catch (err) {
        say(err.message, "note-err");
      }
    }
    form.addEventListener("submit", e => e.preventDefault());
    form.addEventListener("input", render);
    form.addEventListener("change", render);
    function reset() {
      form.reset();
      render();
    }
    $("vc-reset").addEventListener("click", () => { reset(); model.focus(); });
    copy.addEventListener("click", async () => {
      const code = output.value;
      if (!code || copy.disabled) return;
      try {
        await navigator.clipboard.writeText(code);
        if (output.value === code) say("Vehicle code copied.", "note-ok");
      } catch {
        if (output.value !== code) return;
        output.focus();
        output.select();
        say("Code selected. Copy it using your device's copy command.");
      }
    });
    render();
    const decoder = mountDecoder(doc, model, color);
    return { reset() { reset(); decoder.reset(); } };
  }
  if (typeof module === "object" && module.exports) {
    module.exports = { makeVehicleCode, vinSuffix, modelYear, decodeVehicleCode };
  } else {
    window.VehicleCodes = mount(document);
  }
})();
