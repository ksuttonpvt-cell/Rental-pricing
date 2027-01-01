/* Spanish for the visitor page. A visitor picks English or Español in the top bar (remembered on
   that device, or ?lang=es in a link). In Spanish, the site's own words (buttons, labels, the
   estimate, messages, the questions) are swapped as they appear on the page. Words staff typed
   in (vehicle names, headlines, rules) stay as typed. */
(function () {
  "use strict";
  const KEY = "siteLang";
  // Spanish pages have their own addresses (/es, /es/hotels...) so Google can find them.
  // ?lang=es / ?lang=en links still work, and a visitor's choice is remembered on their device.
  const onEs = /^\/es(\/|$)/i.test(location.pathname);
  const enPath = p => p.replace(/^\/es(?=\/|$)/i, "") || "/";
  const esPath = p => "/es" + (p === "/" ? "" : p);
  const store = v => { try { localStorage.setItem(KEY, v); } catch {} };
  const go = (path, q) => { q = new URLSearchParams(q); q.delete("lang"); const s = q.toString(); location.replace(path + (s ? "?" + s : "") + location.hash); };
  const params = new URLSearchParams(location.search), preview = params.get("preview") === "1";
  const lang = (() => {
    const q = params.get("lang");
    if (q === "es" || q === "en") store(q);
    if (preview) return q === "es" || onEs ? "es" : "en"; // design editor preview: never move
    if (q === "es" && !onEs) { go(esPath(location.pathname), location.search); return "es"; }
    if (q === "en" && onEs) { go(enPath(location.pathname), location.search); return "en"; }
    if (onEs) { if (q !== "es") store("es"); return "es"; }
    let saved = "en"; try { saved = localStorage.getItem(KEY) === "es" ? "es" : "en"; } catch {}
    if (saved === "es" && !q) { go(esPath(location.pathname), location.search); return "es"; }
    return "en";
  })();
  window.SiteLang = lang;

  // The language button in the top bar.
  function addToggle() {
    const bar = document.querySelector(".topbar .wrap");
    if (!bar || document.getElementById("lang-btn")) return;
    const b = document.createElement("button");
    b.type = "button"; b.id = "lang-btn"; b.className = "btn small ghost lang-btn";
    b.lang = lang === "es" ? "en" : "es"; b.textContent = lang === "es" ? "English" : "Español";
    b.addEventListener("click", () => {
      const to = lang === "es" ? "en" : "es"; store(to);
      const q = new URLSearchParams(location.search); q.delete("lang"); const s = q.toString();
      location.href = (to === "es" ? esPath(enPath(location.pathname)) : enPath(location.pathname)) + (s ? "?" + s : "") + location.hash;
    });
    const brand = bar.querySelector(".brand"); bar.insertBefore(b, brand ? brand.nextSibling : bar.firstChild);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addToggle); else addToggle();
  if (lang !== "es") return;
  document.documentElement.lang = "es";

  // Whole phrases.
  const EX = {
    "Rentals": "Rentas", "Get a price": "Ver precio", "Start your rental": "Iniciar su renta", "Car, SUV & truck rentals": "Renta de autos, SUV y camionetas",
    "Explore Colorado in a Toyota": "Explore Colorado en un Toyota",
    "Cars, SUVs, and trucks for your next adventure, business trip, or while your vehicle is in the shop.": "Autos, SUV y camionetas para su próxima aventura, viaje de negocios o mientras su vehículo está en el taller.",
    "What brings you in?": "¿Qué le trae por aquí?", "Where are you coming from?": "¿Qué le trae por aquí?", "Just show me all prices": "Ver todos los precios", "A trip or visit": "Un viaje o visita", "Staying at a hotel": "Me hospedo en un hotel",
    "My car is in the shop": "Mi auto está en el taller", "Service at Corwin": "Servicio en Corwin", "Travel agents": "Agentes de viajes",
    "Which hotel are you staying at?": "¿En qué hotel se hospeda?", "Which shop has your car?": "¿Qué taller tiene su auto?",
    "Pick your hotel to see your prices. Some hotels have a special rate for their guests.": "Elija su hotel para ver sus precios. Algunos hoteles tienen una tarifa especial para sus huéspedes.",
    "Paid in full up front, plus a $250 hold on your card (not a charge; released after you return it).": "Se paga completo por adelantado, más una retención de $250 en su tarjeta (no es un cargo; se libera al devolver el vehículo).",
    "Is there a deposit or hold?": "¿Hay depósito o retención?",
    "The rental is paid in full up front, when it starts. A $250 hold is also placed on your credit card (not a charge) and released after the vehicle is returned.": "La renta se paga completa por adelantado, al iniciar. También se hace una retención de $250 en su tarjeta de crédito (no es un cargo) que se libera al devolver el vehículo.",
    "In the renter's name. The rental is paid in full up front, plus a $250 hold on the card (not a charge).": "A nombre de quien renta. La renta se paga completa por adelantado, más una retención de $250 en la tarjeta (no es un cargo).",
    "Got it, you're ready to rent. We'll reach out soon to confirm, and we can send you a link to finish your paperwork before you come in.": "Listo, quiere rentar. Nos comunicaremos pronto para confirmar, y podemos enviarle un enlace para completar sus documentos antes de venir.",
    "Booked up right now": "Agotado por ahora", "Call for the next opening": "Llame para la próxima disponibilidad", "Call us for the next opening.": "Llámenos para la próxima disponibilidad.",
    "Pick your body shop or repair shop to see your partner prices.": "Elija su taller de carrocería o reparación para ver sus precios.",
    "Special rate": "Tarifa especial",
    "Your price": "Su precio", "Vehicle": "Vehículo", "Pick-up": "Recoger", "Return": "Devolver", "Compare or request a quote": "Comparar o pedir una cotización",
    "No mileage fee": "Sin cargo por millaje", "Taxes & fees shown up front": "Impuestos y cargos a la vista", "Late-model Toyotas": "Toyotas recientes",
    "Free shuttle": "Transporte gratis", "Free courtesy shuttle": "Transporte de cortesía gratis", "24-hour roadside assistance": "Asistencia en carretera 24 horas",
    "Estimate your rental": "Calcule su renta", "Pick a vehicle and how long. Prices include taxes and fees.": "Elija un vehículo y por cuánto tiempo. Los precios incluyen impuestos y cargos.",
    "Compare vehicles": "Comparar vehículos", "How long": "Por cuánto tiempo", "Days": "Días", "Dates": "Fechas", "Number of days": "Número de días",
    "One day less": "Un día menos", "One day more": "Un día más", "Rental length by": "Duración de la renta por",
    "Your total": "Su total", "See what's included": "Ver qué incluye", "Price breakdown": "Desglose del precio", "Total": "Total",
    "Email me this quote": "Envíenme esta cotización", "Prefer a call?": "¿Prefiere una llamada?", "Call me back": "Llámenme",
    "Leave your number and we'll call you about this rental.": "Deje su número y le llamaremos sobre esta renta.",
    "Your name": "Su nombre", "Phone": "Teléfono", "Email": "Correo electrónico", "Best time to call": "Mejor hora para llamar",
    "Anytime": "Cualquier hora", "Morning": "Mañana", "Afternoon": "Tarde", "Evening": "Noche", "Sending…": "Enviando…",
    "Compare our vehicles": "Compare nuestros vehículos", "Close": "Cerrar", "Special": "Especial",
    "Compare with other companies": "Compare con otras compañías", "Pick a company": "Elija una compañía", "Other": "Otra", "Company name": "Nombre de la compañía",
    "Same days": "Mismos días", "Per day": "Por día", "Their price": "Su precio con ellos", "Their total": "Su total con ellos",
    "Their total with taxes and fees": "Su total con ellos, con impuestos y cargos", "Pick a company above": "Elija una compañía arriba", "Type their total": "Escriba su total",
    "Look up their price ↗": "Ver su precio ↗",
    "Pick a company, look up the same kind of vehicle and days, and type their total.": "Elija una compañía, busque el mismo tipo de vehículo y días, y escriba su total.",
    "If theirs is ever lower, we'll match it.": "Si el de ellos es más bajo, lo igualamos.", "Send it for a price match →": "Envíelo para igualar el precio →",
    "Taxes and fees included": "Impuestos y cargos incluidos",
    "Need a ride to pick up your rental?": "¿Necesita transporte para recoger su renta?", "Request a free shuttle": "Pida transporte gratis",
    "Request this quote": "Pedir esta cotización", "Just a quote": "Solo una cotización", "I'm ready to rent": "Estoy listo para rentar", "Ready to rent": "Listo para rentar",
    "Send us these options and we'll get back to you to confirm.": "Envíenos estas opciones y le contactaremos para confirmar.",
    "Send us your details and we'll reach out to confirm and get your paperwork started.": "Envíenos sus datos y le contactaremos para confirmar y empezar el papeleo.",
    "Leave your email (or phone) and we'll send you this quote and answer any questions.": "Deje su correo (o teléfono) y le enviaremos esta cotización y responderemos sus preguntas.",
    "Send me the quote": "Envíenme la cotización", "Send: I'm ready to rent": "Enviar: estoy listo para rentar", "Send request": "Enviar solicitud", "Cancel": "Cancelar",
    "What would you like?": "¿Qué le gustaría?", "I found a lower price": "Encontré un precio más bajo", "(price match)": "(igualar precio)",
    "Company": "Compañía", "Pick one…": "Elija una…", "Another company": "Otra compañía", "Which company?": "¿Qué compañía?",
    "Their total, with taxes & fees": "Su total con ellos, con impuestos y cargos", "Link to their quote": "Enlace a su cotización", "Screenshot of their price": "Captura de pantalla de su precio",
    "(optional)": "(opcional)", "(optional, helps us match it fast)": "(opcional, nos ayuda a igualarlo rápido)", "(optional, like a specific model)": "(opcional, como un modelo específico)",
    "Anything else?": "¿Algo más?",
    "Same kind of vehicle and dates, please. We'll check it and confirm the matched price with you.": "Mismo tipo de vehículo y fechas, por favor. Lo revisamos y le confirmamos el precio igualado.",
    "I'd like the free shuttle ride to pick it up": "Quisiera el transporte gratis para recogerlo",
    "What you need": "Lo que necesita", "Bring these when you pick up.": "Traiga esto cuando lo recoja.", "Questions": "Preguntas", "Visit or call": "Visítenos o llámenos",
    "Hours": "Horario", "Get directions": "Cómo llegar", "Direct line:": "Línea directa:", "Visit": "Visítenos", "Call": "Llamar", "Brochure": "Folleto", "Staff login": "Acceso del personal",
    "Loading prices…": "Cargando precios…", "Loading…": "Cargando…", "Price this": "Calcular", "with taxes and fees": "con impuestos y cargos",
    "Regular pricing": "Precios regulares", "Rental Specials": "Especiales", "Partner pricing": "Precios para socios", "Leisure Rental Pricing": "Precios de renta", "Leisure Rental Rates": "Tarifas de renta",
    "All rental rules": "Todas las reglas de renta", "Daily rate only": "Solo tarifa diaria",
    "Please enter your name.": "Escriba su nombre.", "Please enter a phone number or email so we can reach you.": "Escriba un teléfono o correo para contactarlo.",
    "Please check the phone number or email so we can reach you.": "Revise el teléfono o correo para que podamos contactarlo.", "Please enter a phone number we can call.": "Escriba un teléfono al que podamos llamar.",
    "Pick at least one vehicle first.": "Primero elija un vehículo.", "Too many requests. Please call us instead.": "Demasiadas solicitudes. Por favor llámenos.",
    "Couldn't send. Please try again or call us.": "No se pudo enviar. Intente de nuevo o llámenos.", "Request sent. We'll be in touch soon.": "Solicitud enviada. Pronto nos comunicaremos.", "What happens next": "Qué sigue", "When do you need it?": "¿Cuándo lo necesita?", "(pick-up date, so we can check what's free)": "(fecha para recogerlo, así vemos qué hay disponible)", "Please pick the date you need it.": "Elija la fecha en que lo necesita.", "Pick your dates for the exact price.": "Elija sus fechas para ver el precio exacto.", "Booked up · available again": "Agotado · disponible otra vez el", "Request from": "Solicitar desde el", "Available": "Disponible el", "What customers say": "Lo que dicen nuestros clientes", "Want a faster pickup? Ask us for a link to finish your paperwork before you come in.": "¿Quiere recoger más rápido? Pídanos un enlace para completar sus documentos antes de venir.", "We reach out.": "Le contactamos.", "We'll call or text you within 2 business hours.": "Le llamaremos o le enviaremos un mensaje en menos de 2 horas hábiles.",
    "We confirm the vehicle and dates.": "Confirmamos el vehículo y las fechas.", "Nothing is charged until you pick up.": "No se cobra nada hasta que recoja el vehículo.", "You pick up in Boulder.": "Recoge en Boulder.",
    "Can't wait?": "¿No puede esperar?", "Hours:": "Horario:", "Text us about this": "Envíenos un mensaje sobre esto", "Text": "Mensaje", "Text us:": "Mensaje de texto:",
    "Got it, you're ready to rent. We'll reach out soon to confirm.": "Listo, está preparado para rentar. Pronto le contactaremos para confirmar.",
    " We'll check the lower price and confirm the match with you.": " Revisaremos el precio más bajo y le confirmaremos.",
    "Pick the company that gave you the lower price.": "Elija la compañía que le dio el precio más bajo.", "Enter their total price, with taxes and fees.": "Escriba su precio total con ellos, con impuestos y cargos.",
    "The link should start with https://": "El enlace debe empezar con https://", "We couldn't read that picture. Try a screenshot (PNG or JPG).": "No pudimos leer esa imagen. Pruebe con una captura (PNG o JPG).",
    "That screenshot is too large. Try a smaller one, or send the link instead.": "Esa captura es muy grande. Pruebe una más pequeña o envíe el enlace.",
    "Our rental prices page is being updated. Please call us for a quote.": "Estamos actualizando nuestros precios. Llámenos para una cotización.",
    "What's included in the price?": "¿Qué incluye el precio?", "How do weekly and longer rentals work?": "¿Cómo funcionan las rentas semanales y más largas?",
    "Is there a fuel charge?": "¿Hay cargo por combustible?", "What do I need to rent?": "¿Qué necesito para rentar?", "How old do I have to be?": "¿Qué edad tengo que tener?", "Is there a deposit?": "¿Hay un depósito?", "Where can I drive it?": "¿Por dónde puedo manejarlo?", "How do I book?": "¿Cómo reservo?",
    "How did you hear about us?": "¿Cómo supo de nosotros?",
    "What are you here for?": "¿A qué viene?",
    "Pick-up time": "Hora de recoger",
    "Return time": "Hora de devolver",
    "I'm here to rent a Toyota": "Vengo a rentar un Toyota",
    "I'm here for something else": "Vengo por otra cosa",
    "Explore Colorado: cars, SUVs, trucks": "Explore Colorado: autos, SUVs, camionetas",
    "Your hotel's guest prices": "Precios para huéspedes de su hotel",
    "Body shop or repair shop prices": "Precios de taller de carrocería o reparación",
    "A rental while we service your car": "Una renta mientras damos servicio a su auto",
    "We only need your name and a phone number or email.": "Solo necesitamos su nombre y un teléfono o correo electrónico.",
    "(optional: leave it blank if you're not sure yet)": "(opcional: déjelo en blanco si aún no está seguro)",
    "That pick-up date has passed. Pick another, or leave it blank.": "Esa fecha ya pasó. Elija otra o déjela en blanco.",
    "Own a business? Get rentals for your customers.": "¿Tiene un negocio? Rentas para sus clientes.",
    "Body shops, repair shops, hotels and more: your own page, prices, brochure and QR code, free.": "Talleres de carrocería, talleres mecánicos, hoteles y más: su propia página, precios, folleto y código QR, gratis.",
    "Partner with us": "Asóciese con nosotros",
    "Sundance Film Festival · Boulder · Jan 21–31, 2027": "Festival de Cine de Sundance · Boulder · 21 al 31 de enero de 2027",
    "Your Ride for Sundance in Boulder": "Su auto para Sundance en Boulder",
    "The festival comes to Boulder January 21–31, 2027. Rent a Toyota from Corwin Toyota Boulder, priced below for the festival dates. Reserve early: rentals will go fast.": "El festival llega a Boulder del 21 al 31 de enero de 2027. Rente un Toyota de Corwin Toyota Boulder, con precios abajo para las fechas del festival. Reserve con tiempo: los autos se rentarán rápido.",
    "No mileage fee: get between screenings, your hotel, Denver and the mountains": "Sin cargo por millaje: entre funciones, su hotel, Denver y las montañas",
    "All-wheel drive SUVs and 4x4 trucks for January snow": "SUV con tracción integral y camionetas 4x4 para la nieve de enero",
    "How to reserve for the festival": "Cómo reservar para el festival",
    "Pick a vehicle below. It's already priced for January 21–31": "Elija un vehículo abajo. Ya tiene el precio para el 21 al 31 de enero",
    "Coming for part of the festival? Change the dates": "¿Viene solo una parte del festival? Cambie las fechas",
    "Send your request. We call or text you to confirm": "Envíe su solicitud. Le llamamos o le enviamos un mensaje para confirmar",
    "Good to know": "Bueno saber",
    "The festival runs January 21–31, 2027, at theaters across Boulder, including CU Boulder, the Boulder Theater and Chautauqua": "El festival es del 21 al 31 de enero de 2027, en teatros de todo Boulder, incluidos CU Boulder, el Boulder Theater y Chautauqua",
    "Snow is possible in January, so we suggest an all-wheel drive SUV or a 4x4": "En enero puede nevar, así que le sugerimos una SUV con tracción integral o una 4x4",
    "Not affiliated with Sundance Institute or the Sundance Film Festival": "Sin afiliación con Sundance Institute ni con el Festival de Cine de Sundance",
    "Festival rentals": "Rentas para el festival",
    "Sundance Film Festival 2027": "Festival de Cine de Sundance 2027", "Compacts & Sedans": "Compactos y sedanes", "Compacts SUVs & Crossover": "SUV compactas y crossover", "Compact SUVs & Crossovers": "SUV compactas y crossover",
    "Adventure Vehicle": "Vehículos de aventura", "Adventure Vehicles": "Vehículos de aventura", "Family Vehicles": "Vehículos familiares", "Full-Size Trucks": "Camionetas grandes", "Good news: it's available for your dates.": "Buenas noticias: está disponible en sus fechas.", "What if I break down?": "¿Y si el auto se descompone?", "Can you pick me up?": "¿Pueden recogerme?",
    "Same price, and ours has no mileage fee.": "Mismo precio, y el nuestro no cobra millaje.",
    "Found a lower price at another rental company? Send it to us and we'll match it.": "¿Encontró un precio más bajo en otra compañía de renta? Envíenoslo y lo igualamos.",
    "Driver's license": "Licencia de conducir", "Valid and in the renter's name. Drivers 21 and older.": "Vigente y a nombre de quien renta. Conductores de 21 años o más.",
    "Credit card": "Tarjeta de crédito", "Your auto insurance": "Su seguro de auto", "Proof of your own auto insurance policy.": "Comprobante de su propia póliza de seguro de auto.",
    "Stay in the USA": "Dentro de EE. UU.", "Rentals are under 30 days and stay in the United States.": "Las rentas son de menos de 30 días y dentro de Estados Unidos.",
    "Drivers must be 21 or older, with a valid driver's license and your own auto insurance.": "Los conductores deben tener 21 años o más, licencia vigente y su propio seguro de auto.",
    "Vehicles may only be driven in the United States. They have GPS and connected services.": "Los vehículos solo pueden manejarse en Estados Unidos. Tienen GPS y servicios conectados.",
    "Rentals are shorter than 30 days. Return the vehicle by the due date and time.": "Las rentas son de menos de 30 días. Devuelva el vehículo a la fecha y hora indicadas.",
    "You pay any tickets, tolls or violations.": "Usted paga cualquier multa, peaje o infracción.",
    "You're responsible for the vehicle until we check it in. We're not responsible for items left inside.": "Usted es responsable del vehículo hasta que lo recibamos. No nos hacemos responsables de objetos olvidados.",
    "Estimates include taxes and fees. The final amount depends on the vehicle, rental dates and any extra charges.": "Los estimados incluyen impuestos y cargos. El monto final depende del vehículo, las fechas y cualquier cargo extra.",
    "Rental rules": "Reglas de renta",
    "Partner rental program": "Programa de renta para socios",
    "Keep Your Customers Moving": "Mantenga a sus clientes en movimiento",
    "Partner Rental Program for Body Shops & Repair Shops": "Programa de renta para talleres de carrocería y reparación",
    "Special partner pricing for repair and body shop referrals": "Precios especiales para clientes referidos por talleres",
    "Free courtesy shuttle within 15 miles (call ahead; pickup times vary)": "Transporte de cortesía gratis dentro de 15 millas (llame con anticipación; el tiempo de recogida varía)",
    "Reliable late-model Toyota vehicles": "Vehículos Toyota recientes y confiables",
    "Easy customer referral process": "Proceso fácil para referir clientes",
    "Pickup at Corwin Toyota Boulder service drive": "Se recoge en el área de servicio de Corwin Toyota Boulder",
    "How it works": "Cómo funciona",
    "Refer your customer": "Refiera a su cliente",
    "Customer contacts Corwin Toyota Boulder": "El cliente contacta a Corwin Toyota Boulder",
    "We confirm availability and help get them moving": "Confirmamos disponibilidad y le ayudamos a ponerse en camino",
    "Body shop specials": "Especiales para talleres de carrocería",
    "Repair shop specials": "Especiales para talleres",
    "Body shop customer rental rates": "Tarifas de renta para clientes de talleres de carrocería",
    "Repair shop customer rental rates": "Tarifas de renta para clientes de talleres",
    "Hotel guest rental rates": "Tarifas de renta para huéspedes de hotel",
    "Travel agent rental rates": "Tarifas de renta para agentes de viajes",
    "For hotels": "Para hoteles",
    "For travel agencies": "Para agencias de viajes",
    "Give Your Guests More Freedom to Explore": "Dé a sus huéspedes más libertad para explorar",
    // Ski & mountain trips page
    "Ski & mountain trips": "Viajes de esquí y montaña", "Ski Trips Start in Boulder": "Sus viajes de esquí empiezan en Boulder",
    "Toyota SUVs and trucks for I-70, the mountains and everywhere in between.": "SUV y camionetas Toyota para la I-70, las montañas y todo lo demás.",
    "No mileage fee, so drive to any resort": "Sin cargo por millaje: maneje a cualquier centro de esquí",
    "SUVs and trucks with room for the whole crew and your gear": "SUV y camionetas con espacio para todo el grupo y su equipo",
    "Taxes and fees shown up front": "Impuestos y cargos claros desde el inicio",
    "Plan your trip": "Planee su viaje", "Pick a vehicle and your dates below": "Elija un vehículo y sus fechas abajo",
    "Send your request. We call or text you to confirm": "Envíe su solicitud. Le llamamos o le enviamos un mensaje para confirmar",
    "Pick up in Boulder and head for the mountains": "Recoja en Boulder y vaya a las montañas",
    "Mountain trip rental prices": "Precios de renta para viajes a la montaña",
    "Rental options for hotel guests visiting Boulder and beyond.": "Opciones de renta para huéspedes que visitan Boulder y sus alrededores.",
    "Great for visitors, families, and business travelers": "Ideal para visitantes, familias y viajeros de negocios",
    "Easy guest referral process": "Proceso fácil para referir huéspedes",
    "Guest referral: how it works": "Cómo referir a un huésped",
    "Guest contacts Corwin Toyota Boulder": "El huésped contacta a Corwin Toyota Boulder",
    "We confirm availability and arrange pickup when applicable": "Confirmamos disponibilidad y coordinamos la recogida cuando aplica",
    "Guest calls us to arrange a free shuttle pickup within 15 miles, or comes to the dealership": "El huésped nos llama para coordinar el transporte gratis dentro de 15 millas, o viene al concesionario",
    "Guest enjoys their Toyota rental": "El huésped disfruta su Toyota rentado",
    "A Trusted Local Rental Option for Your Clients": "Una opción local y confiable de renta para sus clientes",
    "Help travelers explore Colorado in a late-model Toyota.": "Ayude a los viajeros a explorar Colorado en un Toyota reciente.",
    "Great for family vacations, business trips, and Colorado adventures": "Ideal para vacaciones familiares, viajes de negocios y aventuras en Colorado",
    "Local Boulder dealership support": "Apoyo de un concesionario local en Boulder",
    "Easy rental inquiry process": "Proceso fácil para pedir información",
    "Why refer Corwin Toyota Boulder?": "¿Por qué recomendar a Corwin Toyota Boulder?",
    "Local, trusted rental option": "Opción de renta local y confiable",
    "Variety of Toyota vehicle choices": "Variedad de vehículos Toyota",
    "Convenient for travelers visiting Boulder and nearby destinations": "Práctico para viajeros que visitan Boulder y destinos cercanos",
    "Body shop": "Taller de carrocería",
    "Repair shop": "Taller de reparación",
    "Hotel guests": "Huéspedes de hotel",
    "Service rental prices": "Precios de renta por servicio",
  };
  // Whole sentences with numbers or names in them, matched in English first...
  const W = x => WORDS.reduce((o, [re, rep]) => { re.lastIndex = 0; return o.replace(re, rep); }, x);
  const SENTENCES = [
    [/^Same (.+?) for each one(, with taxes and fees)?\. Tap one to pick it\.$/, (m, d, t) => `Mismos ${W(d)} para cada uno${t ? ", con impuestos y cargos" : ""}. Toque uno para elegirlo.`],
    [/^Same (\d+ days?.*)$/, (m, d) => `Mismos ${W(d)}`],
    [/^Your total · (.+)$/, (m, d) => `Su total · ${W(d)}`],
    [/^From (\$[\d,.]+)\/day$/, "Desde $1/día"],
    [/^✓ We're (\$[\d,.]+) less than (.+)\.$/, "✓ Somos $1 más baratos que $2."], [/^✓ Same price, and ours has no mileage fee\.$/, "✓ Mismo precio, y el nuestro no cobra millaje."],
    [/^(.+) is (\$[\d,.]+) less\. We'll match it\.$/, "$1 es $2 más barato. Lo igualamos."],
    [/^Thanks, (.+)! We'll call you in the (morning|afternoon|evening)\.$/, (m, n, t) => `¡Gracias, ${n}! Le llamaremos en la ${{ morning: "mañana", afternoon: "tarde", evening: "noche" }[t]}.`],
    [/^Thanks, (.+)! We'll call you soon\.$/, "¡Gracias, $1! Le llamaremos pronto."],
    [/^Rentals are (\d+) days at most, so we moved the return date to fit\.$/, "Las rentas son de $1 días como máximo, así que ajustamos la fecha de devolución."],
    [/^Rentals must be shorter than 30 days, so this is priced for (\d+)\.$/, "Las rentas deben ser de menos de 30 días, así que el precio es por $1."],
    [/^Weekly rates are (\d+(?:\.\d+)?)% off seven daily charges\.$/, "Las tarifas semanales tienen $1% de descuento sobre siete días."],
    [/^Free shuttle within (\d+) miles \(call\)$/, "Transporte gratis dentro de $1 millas (llame)"], [/^Free shuttle within (\d+) mi$/, "Transporte gratis dentro de $1 mi"],
    [/^Free courtesy shuttle within (\d+) miles \(call; times vary\)$/, "Transporte de cortesía gratis dentro de $1 millas (llame; el tiempo varía)"], [/^Free courtesy shuttle within (\d+) mi$/, "Transporte de cortesía gratis dentro de $1 mi"],
    [/^Need a ride\? Free shuttle within (\d+) miles\.\s*$/, "¿Necesita transporte? Transporte gratis dentro de $1 millas. "],
    [/^\s*to arrange it\. When we're busy it can take a little longer\.$/, " para coordinarlo. Cuando estamos ocupados puede tardar un poco más."],
    [/^Every estimate includes (.+)\. Fuel, tolls, tickets and cleaning are extra only if they apply\.$/, (m, list) => `Cada estimado incluye ${list
      .replace(/the Colorado daily rental fee \((\$[\d.,]+) a day\)/, "la tarifa diaria de renta de Colorado ($1 al día)").replace(/(\d+(?:\.\d+)?)% tax/, "$1% de impuesto")
      .replace(/the (\d+(?:\.\d+)?)% connected services fee/, "el cargo de servicios conectados de $1%").replace(/a (\d+(?:\.\d+)?)% rental service fee/, "un cargo de servicio de $1%")
      .replace(/, and |\band\b/g, " y ")}. El combustible, peajes, multas y limpieza se cobran solo si aplican.`],
    [/^A 7-day rental gets the weekly rate(?: \((\d+(?:\.\d+)?)% off seven daily charges unless a special weekly price is listed\))?\. Longer rentals pay the weekly rate for each full week and the daily rate for extra days, never more than one more week\. Rentals are shorter than 30 days\.$/,
      (m, d) => `Una renta de 7 días recibe la tarifa semanal${d ? ` (${d}% de descuento sobre siete días, salvo que haya un precio semanal especial)` : ""}. Las rentas más largas pagan la tarifa semanal por cada semana completa y la diaria por los días extra, nunca más que una semana más. Las rentas son de menos de 30 días.`],
    [/^Only if the vehicle comes back with less fuel than it left with\. We refill it at (\$[\d.,]+) per gallon\.$/, "Solo si el vehículo regresa con menos combustible del que tenía. Lo llenamos a $1 por galón."],
    [/^Only one left on (.+)\. Send your request soon\.$/, "Solo queda uno el $1. Envíe su solicitud pronto."],
    [/^All our (.+) are reserved on (.+)\. You can still send a request and we'll check, or try other dates\.$/, "Todos nuestros $1 están reservados el $2. Puede enviar una solicitud de todos modos y lo revisamos, o probar otras fechas."],
    [/^We're closed on (.+)\. Please pick another pick-up date\.$/, "Ese día estamos cerrados. Elija otra fecha para recogerlo."],
    [/^Price a vehicle on this page and send a request, or call us at (.+)\. We'll call you to confirm the vehicle and dates\.$/, "Calcule el precio de un vehículo en esta página y envíe una solicitud, o llámenos al $1. Le llamaremos para confirmar el vehículo y las fechas."],
    [/^Call Toyota 24-hour roadside assistance at (.+)\. Towing is covered up to 25 miles\.$/, "Llame a la asistencia en carretera 24 horas de Toyota al $1. El remolque está cubierto hasta 25 millas."],
    [/^Toyota 24-hour roadside assistance: (.+) \(towing covered up to 25 miles\)$/, "Asistencia en carretera 24 horas de Toyota: $1 (remolque cubierto hasta 25 millas)"],
    [/^Ready to book\?$/, "¿Listo para reservar?"], [/^Call us at$/, "Llámenos al"], [/^and mention these options\.$/, "y mencione estas opciones."],
    [/^We offer a free shuttle within (\d+) miles\. Call us to arrange it\. When we're busy it can take a little longer, so call ahead\.$/, "Ofrecemos transporte gratis dentro de $1 millas. Llámenos para coordinarlo. Cuando estamos ocupados puede tardar un poco más, así que llame con anticipación."],
    [/^My (hotel|body shop|repair shop) isn't listed$/, (m, k) => ({ hotel: "Mi hotel no aparece", "body shop": "Mi taller de carrocería no aparece", "repair shop": "Mi taller no aparece" })[k]],
    [/^Call (\(?\d)/, "Llamar $1"],
    // Partner page headlines and greetings made from the business or category name.
    [/^(.+) customer rental rates$/, "Tarifas de renta para clientes de $1"],
    [/^Welcome, (hotel guests|body shop customers|repair shop customers|travel agents)\. Here are our current rental rates\.$/, (m, w) => `Bienvenidos, ${({ "hotel guests": "huéspedes", "body shop customers": "clientes de talleres de carrocería", "repair shop customers": "clientes de talleres", "travel agents": "agentes de viajes" })[w]}. Estos son nuestros precios actuales.`],
    [/^(Hotel guests|Body shop|Repair shop|Travel agents) prices$/, (m, k) => ({ "Hotel guests": "Precios para huéspedes", "Body shop": "Precios de taller de carrocería", "Repair shop": "Precios de taller", "Travel agents": "Precios para agentes de viajes" })[k]],
    // Rental rules and "what you need", as worded today (a line staff change later shows as typed).
    [/^Return it with the same amount of fuel, or we refill it at (\$[\d.,]+) per gallon\.$/, "Devuélvalo con la misma cantidad de combustible, o lo llenamos a $1 por galón."],
    [/^Late returns: there's a 2-hour grace period, then (\$[\d.,]+) for each day late\.$/, "Devoluciones tardías: hay 2 horas de gracia, luego $1 por cada día de retraso."],
    [/^A (\$[\d.,]+) security deposit is held on your credit card when the rental starts\.$/, "Se retiene un depósito de seguridad de $1 en su tarjeta de crédito al iniciar la renta."],
    [/^In the renter's name, for the rental and any extra charges\. A (\$[\d.,]+) deposit is held when the rental starts\.$/, "A nombre de quien renta, para la renta y cargos extra. Se retiene un depósito de $1 al iniciar la renta."],
    [/^No smoking or vaping: (\$[\d.,]+) cleaning fee\.$/, "No fumar ni vapear: cargo de limpieza de $1."],
    [/^No pets \(service animals welcome\): (\$[\d.,]+) cleaning fee\.$/, "No mascotas (se permiten animales de servicio): cargo de limpieza de $1."],
    [/^Return it reasonably clean\. If it needs more than a standard cleaning, the cleaning fee is (\$[\d.,]+)\.$/, "Devuélvalo razonablemente limpio. Si necesita más que una limpieza normal, el cargo es de $1."],
    [/^Lost or missing key or key fob: (\$[\d.,]+)\.$/, "Llave o control perdido: $1."],
    [/^Electric vehicles: (\$[\d.,]+) if the charging cord isn't returned\.$/, "Vehículos eléctricos: $1 si no se devuelve el cable de carga."],
  ];
  // ...then single words and amounts.
  const WORDS = [
    [/\b(\d+) days \(1 week\)/g, "$1 días (1 semana)"], [/\b(\d+) days \((\d+) weeks\)/g, "$1 días ($2 semanas)"],
    [/^Any vehicle while your car is in the body shop/, "Cualquier vehículo mientras su auto está en el taller de carrocería"],
    [/^Any vehicle while your car is being repaired/, "Cualquier vehículo mientras reparan su auto"],
    [/ for (\d+) days\b/g, " por $1 días"],
    [/\b(\d+) extra days\b/g, "$1 días extra"], [/\b1 extra day\b/g, "1 día extra"],
    [/\b1 day\b/g, "1 día"], [/\b(\d+) days\b/g, "$1 días"], [/\b1 week\b/g, "1 semana"], [/\b(\d+) weeks\b/g, "$1 semanas"],
    [/\/day\b/g, "/día"], [/\/week\b/g, "/semana"], [/\bper day\b/g, "por día"], [/\bper rental\b/g, "por renta"],
    [/ with taxes and fees\b/g, " con impuestos y cargos"], [/ · No mileage fee/g, " · Sin cargo por millaje"],
    [/\(capped at the weekly rate\)/g, "(con tope en la tarifa semanal)"],
    [/^Colorado daily rental fee/, "Tarifa diaria de renta de Colorado"], [/^Tax \(/, "Impuesto ("], [/^Connected services fee/, "Cargo de servicios conectados"],
    [/^Rental service fee \((\d+(?:\.\d+)?)% of the rental\)/, "Cargo de servicio ($1% de la renta)"],
  ];
  /* Opening hours typed in Business info ("M-F 7 am to 6 pm", "Saturday 8 am to 5 pm",
     "Sunday - CLOSED"), one or more lines. Only text made entirely of hours lines is translated. */
  const DAYS_ES = { monday: "lunes", tuesday: "martes", wednesday: "miércoles", thursday: "jueves", friday: "viernes", saturday: "sábado", sunday: "domingo",
    mon: "lun", tue: "mar", tues: "mar", wed: "mié", thu: "jue", thur: "jue", thurs: "jue", fri: "vie", sat: "sáb", sun: "dom",
    weekdays: "entre semana", weekends: "fines de semana", holidays: "días festivos", daily: "todos los días" };
  const DAY = "(?:m-f|" + Object.keys(DAYS_ES).sort((a, b) => b.length - a.length).join("|") + ")\\.?";
  const TIME = "\\d{1,2}(?::\\d{2})?\\s*(?:am|pm|a\\.m\\.|p\\.m\\.)";
  const HOURS_LINE = new RegExp(`^${DAY}(?:\\s*(?:-|–|&|,|/|to|and)\\s*${DAY})*\\s*[:\\-–]?\\s*(?:${TIME}\\s*(?:to|-|–)\\s*${TIME}|closed)$`, "i");
  function hoursEs(text) {
    const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
    if (!lines.length || !lines.every(l => HOURS_LINE.test(l))) return null;
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    return lines.map(l => cap(l
      .replace(/\bm-f\b/i, "L-V")
      .replace(new RegExp(`\\b(${Object.keys(DAYS_ES).join("|")})\\b\\.?`, "gi"), w => DAYS_ES[w.replace(".", "").toLowerCase()])
      .replace(/(\d)\s*(am|a\.m\.)/gi, "$1 a. m.").replace(/(\d)\s*(pm|p\.m\.)/gi, "$1 p. m.")
      .replace(/\s+to\s+/gi, " a ").replace(/\band\b/gi, "y")
      .replace(/\bCLOSED\b/g, "CERRADO").replace(/\bclosed\b/gi, "cerrado"))).join("\n");
  }
  const tr = s => {
    const core = s.trim(); if (!core || !/[A-Za-z]/.test(core)) return s;
    const hrs = hoursEs(core); if (hrs) return s.replace(core, () => hrs);
    let out = EX[core];
    if (out == null) {
      out = core; let changed = false;
      for (const [re, rep] of SENTENCES) { re.lastIndex = 0; const n = out.replace(re, rep); if (n !== out) { out = n; changed = true; break; } }
      const w = W(out); if (w !== out) { out = w; changed = true; }
      if (!changed) return s;
    }
    return s.replace(core, () => out);
  };
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "SELECT"]);
  // Links to other pages of this site stay in Spanish.
  function esLink(a) {
    const h = a.getAttribute("href") || "";
    if (!/^\/(?!\/)/.test(h) || /^\/(es|staff|api|logos|img|vendor)(\/|$|\?|#)/i.test(h) || /^\/[^?#]*\.[a-z0-9]+([?#]|$)/i.test(h) || /\/(desk|brochure)\/?([?#]|$)/i.test(h)) return;
    a.setAttribute("href", h === "/" ? "/es" : "/es" + h);
  }
  function walk(root) {
    if (root.nodeType === 1 && root.tagName === "A") esLink(root);
    if (!root) return;
    if (root.nodeType === 3) { const v = tr(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; return; }
    // Typed-in values are never touched; select menus are walked so their options get translated.
    if (root.nodeType !== 1 || (SKIP.has(root.tagName) && root.tagName !== "SELECT") || (root.closest && root.closest("[data-no-tr], #lang-btn"))) return;
    for (const a of ["placeholder", "aria-label", "title"]) if (root.hasAttribute && root.hasAttribute(a)) { const v = tr(root.getAttribute(a)); if (v !== root.getAttribute(a)) root.setAttribute(a, v); }
    if (root.tagName === "OPTION") { const v = tr(root.textContent); if (v !== root.textContent) root.textContent = v; return; }
    for (const c of [...root.childNodes]) walk(c);
  }
  const pending = new Set(); let queued = false;
  const flush = () => { queued = false; const list = [...pending]; pending.clear(); list.forEach(walk); };
  const start = () => {
    walk(document.body);
    new MutationObserver(ms => {
      for (const m of ms) { if (m.type === "characterData") pending.add(m.target); else m.addedNodes.forEach(n => pending.add(n)); if (m.type === "attributes") pending.add(m.target); }
      if (!queued) { queued = true; requestAnimationFrame(flush); }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "aria-label", "title", "href"] });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
