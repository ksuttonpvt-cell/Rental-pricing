/* "Partner with us" (/partner, /es/partner): a business asks to become a rental partner. Staff
   approve it in Staff → Links, which creates the business's own page, prices, brochure and QR code. */
(function () {
  const R = window.Rates, $ = id => document.getElementById(id);
  const es = /^\/es\//i.test(location.pathname);
  const T = es ? {
    eyebrow: "Para negocios", title: "Rentas para sus clientes", home: "Precios de renta", back: "Ver precios de renta",
    lede: "Talleres de carrocería, talleres mecánicos, hoteles, agencias de viajes y otros negocios: envíenos a sus clientes cuando necesiten un auto. Le preparamos todo lo de abajo, gratis.",
    formH: "Hágase socio", formIntro: "Cuéntenos sobre su negocio. Le llamaremos o escribiremos para preparar su página, por lo general en un día hábil.",
    business: "Nombre del negocio", kind: "Tipo de negocio", kindOther: "¿Qué tipo de negocio?", contact: "Su nombre", role: "Su puesto", phone: "Teléfono", email: "Correo electrónico",
    picture: "Su logotipo o una foto", picNote: "La mostraremos en su página, su folleto y la pantalla de su vestíbulo. PNG, JPG o WebP.", picBad: "Esa imagen no se pudo usar. Pruebe con un PNG o JPG.", remove: "Quitar",
    address: "Dirección del negocio", volume: "Clientes que necesitan auto cada mes", message: "¿Algo más?", optional: "(opcional)", send: "Enviar", other: "Otro tipo de negocio",
    perks: [["Su propia página", "Con el nombre (y el logotipo) de su negocio, y su propio enlace para compartir."], ["Precios para sus clientes", "Talleres de carrocería y mecánicos reciben precios especiales para sus clientes."], ["Folleto y código QR", "Un folleto para imprimir y un código QR para su mostrador."], ["Pantalla para su vestíbulo", "Una página para tableta donde sus clientes ven precios y piden un auto."], ["Nosotros nos encargamos", "Llamamos al cliente, preparamos la renta y usted ve cuántos clientes nos envió."]],
    needName: "Escriba el nombre del negocio y su nombre.", needContact: "Escriba un teléfono o correo para contactarle.", sending: "Enviando…",
    thanks: n => `¡Gracias, ${n}! Recibimos su solicitud. Le llamaremos o escribiremos para preparar su página.`, fail: "No se pudo enviar. Llámenos, por favor.",
  } : {
    eyebrow: "For businesses", title: "Rentals for your customers", home: "Rental prices", back: "See rental prices",
    lede: "Body shops, repair shops, hotels, travel agents and other businesses: send your customers to us when they need a car. We set you up with everything below, free.",
    formH: "Become a partner", formIntro: "Tell us about your business. We'll call or email you to set up your page, usually within one business day.",
    business: "Business name", kind: "Type of business", kindOther: "What kind of business?", contact: "Your name", role: "Your role", phone: "Phone", email: "Email",
    picture: "Your logo or a photo", picNote: "We'll show it on your page, brochure and lobby screen. PNG, JPG or WebP.", picBad: "That picture couldn't be used. Try a PNG or JPG.", remove: "Remove",
    address: "Business address", volume: "Customers needing a car each month", message: "Anything else?", optional: "(optional)", send: "Send", other: "Other business",
    perks: [["Your own page", "With your business name (and logo), and your own link to share."], ["Prices for your customers", "Body shops and repair shops get special pricing for their customers."], ["Brochure and QR code", "A printable brochure and a QR code for your front desk."], ["A screen for your lobby", "A tablet page where your customers see prices and ask for a car."], ["We handle the rental", "We call the customer and set up the rental, and you can see how many customers you've sent us."]],
    needName: "Please give your business name and your name.", needContact: "Please give a phone number or email we can reach you at.", sending: "Sending…",
    thanks: n => `Thanks, ${n}! We got your request. We'll call or email you to set up your page.`, fail: "Couldn't send. Please give us a call.",
  };
  document.documentElement.lang = es ? "es" : "en";
  document.documentElement.classList.add("ready"); // the shared styles hide the page until it's ready
  const set = (id, k) => { if ($(id)) $(id).textContent = T[k]; };
  set("pt-eyebrow", "eyebrow"); set("pt-title", "title"); set("pt-lede", "lede"); set("pt-form-h", "formH"); set("pt-form-intro", "formIntro"); set("back-link", "back");
  document.querySelectorAll("[data-l]").forEach(el => { const k = el.dataset.l; if (!T[k]) return; const hint = el.querySelector(".hint"); el.firstChild.textContent = T[k] + (hint ? " " : ""); if (hint) hint.textContent = T.optional; });
  $("back-link").href = es ? "/es" : "/";
  const ICONS = ["🏷️", "💲", "🖨️", "📱", "🤝"];
  $("pt-perks").innerHTML = T.perks.map(([h, p], i) => `<article class="pt-perk"><span aria-hidden="true">${ICONS[i]}</span><h3>${R.esc(h)}</h3><p>${R.esc(p)}</p></article>`).join("");

  fetch("/api/site").then(r => r.json()).then(site => {
    const st = R.settingsOf(site), name = st.businessName || "Rentals";
    document.documentElement.classList.toggle("look-toyota", st.look !== "classic");
    $("brand").textContent = name; $("foot-name").textContent = `© ${new Date().getFullYear()} ${name}`;
    const tel = st.directPhone || st.phone; if (tel) { $("top-phone").hidden = false; $("top-phone").textContent = tel; $("top-phone").href = "tel:" + tel.replace(/[^\d+]/g, ""); }
  }).catch(() => {});
  fetch("/api/partner-kinds").then(r => r.json()).then(d => {
    $("pt-kind").innerHTML = (d.kinds || []).map(k => `<option value="${R.esc(k.slug)}">${R.esc(k.label)}</option>`).join("") + `<option value="other">${R.esc(T.other)}</option>`;
    $("pt-other-wrap").hidden = $("pt-kind").value !== "other";
  }).catch(() => { $("pt-kind").innerHTML = `<option value="other">${R.esc(T.other)}</option>`; $("pt-other-wrap").hidden = false; });
  $("pt-pic-note").textContent = T.picNote; $("pt-pic-clear").textContent = T.remove;
  // Logo or photo: shrunk on this device (at most 1200 px wide) before it's sent; logos keep a clear background.
  let picture = "";
  $("pt-picture").addEventListener("change", async () => {
    const f = $("pt-picture").files[0]; picture = ""; $("pt-pic-preview").hidden = true; if (!f) return;
    try {
      // Read as a data: address (the site's security rules don't allow blob: pictures).
      const url = await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(f); });
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
      const k = Math.min(1, 1200 / img.naturalWidth, 1200 / img.naturalHeight), cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      picture = f.type === "image/png" ? cv.toDataURL("image/png") : cv.toDataURL("image/jpeg", 0.85);
      if (picture.length > 1_900_000) picture = cv.toDataURL("image/jpeg", 0.7);
      $("pt-pic-img").src = picture; $("pt-pic-preview").hidden = false;
    } catch { $("pt-out").className = "note-err"; $("pt-out").textContent = T.picBad; $("pt-picture").value = ""; }
  });
  $("pt-pic-clear").addEventListener("click", () => { picture = ""; $("pt-picture").value = ""; $("pt-pic-preview").hidden = true; });
  $("pt-kind").addEventListener("change", () => { $("pt-other-wrap").hidden = $("pt-kind").value !== "other"; });

  $("pt-form").addEventListener("submit", async e => {
    e.preventDefault();
    const v = id => $(id).value.trim(), out = $("pt-out");
    if (!v("pt-business") || !v("pt-contact")) { out.className = "note-err"; out.textContent = T.needName; return; }
    if (v("pt-phone").replace(/\D/g, "").length < 7 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("pt-email"))) { out.className = "note-err"; out.textContent = T.needContact; return; }
    $("pt-send").disabled = true; out.className = ""; out.textContent = T.sending;
    try {
      const res = await fetch("/api/partner-signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        business: v("pt-business"), kind: $("pt-kind").value, kindOther: v("pt-kindOther"), contact: v("pt-contact"), role: v("pt-role"),
        phone: v("pt-phone"), email: v("pt-email"), address: v("pt-address"), volume: $("pt-volume").value, message: v("pt-message"), website: $("pt-website").value, ...(picture ? { picture } : {}) }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || T.fail);
      $("pt-form").hidden = true; $("pt-form-intro").hidden = true;
      out.className = "note-ok"; out.textContent = T.thanks(v("pt-contact").split(" ")[0]);
      $("pt-form-panel").appendChild(out);
    } catch (err) { out.className = "note-err"; out.textContent = err.message || T.fail; $("pt-send").disabled = false; }
  });
})();
