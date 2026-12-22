// What search engines see: page titles, descriptions, link previews, business details
// (schema.org AutoRental), the sitemap and robots.txt. Built from the live site data, so
// prices, hours and wording stay current.
// Findable on Google: the main page and the leisure partner categories (hotels, travel agents).
// Hidden from Google: repair-side categories (body shop, repair shop, service), single partner
// businesses, brochures and kiosks. Their links and QR codes still work for anyone who has them.
"use strict";

const ORIGIN = (process.env.PUBLIC_URL || "https://rentalsaroundtown.com").replace(/\/+$/, "");
const IMAGE = "/img/hero-4runner.jpg";
const esc = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

module.exports = function seo(Rates) {
  const st = site => Rates.settingsOf(site);
  const nameOf = site => st(site).businessName || "Corwin Toyota Boulder";

  // Main page and leisure categories are findable; everything else is not.
  function findable(site, slug) {
    if (!slug) return true;
    const p = Rates.partnerOf(site, slug);
    return !!p && p.kind !== "location" && Rates.groupOf(p) === "leisure";
  }
  function lowPrice(site, slug) {
    const v = Rates.pageView(site, slug), set = Rates.settingsOf(v);
    const d = (v.sections || []).flatMap(s => s.items || []).map(it => Rates.rates(it, set).daily).filter(n => n > 0);
    return d.length ? { low: Math.min(...d), high: Math.max(...d) } : null;
  }
  function address(site) {
    const line = (st(site).address || "").split("\n").join(", ");
    const m = line.match(/^(.*?),\s*([^,]+),\s*([A-Z]{2})\s+(\d{5})/);
    return m ? { streetAddress: m[1], addressLocality: m[2], addressRegion: m[3], postalCode: m[4], addressCountry: "US" } : null;
  }
  // "M-F 7 am to 6 pm | Saturday 8 am to 5 pm | Sunday - CLOSED" -> ["Mo-Fr 07:00-18:00", "Sa 08:00-17:00"]
  function hours(site) {
    const DAY = { m: "Mo", mo: "Mo", mon: "Mo", monday: "Mo", t: "Tu", tu: "Tu", tue: "Tu", tues: "Tu", tuesday: "Tu", w: "We", we: "We", wed: "We", wednesday: "We", th: "Th", thu: "Th", thur: "Th", thurs: "Th", thursday: "Th", f: "Fr", fr: "Fr", fri: "Fr", friday: "Fr", sa: "Sa", sat: "Sa", saturday: "Sa", su: "Su", sun: "Su", sunday: "Su" };
    const t24 = (h, mi, ap) => { h = Number(h) % 12 + (/p/i.test(ap) ? 12 : 0); return `${String(h).padStart(2, "0")}:${mi ? mi.slice(1) : "00"}`; };
    const out = [];
    for (const part of String(st(site).hours || "").split(/\||\n|;/)) {
      if (/closed/i.test(part)) continue;
      const tm = part.match(/(\d{1,2})(:\d\d)?\s*(am|pm)\s*(?:to|-|–)\s*(\d{1,2})(:\d\d)?\s*(am|pm)/i);
      const dm = part.slice(0, tm ? tm.index : 0).toLowerCase().match(/([a-z]+)\s*(?:-|–|to)\s*([a-z]+)|([a-z]+)/);
      if (!tm || !dm) continue;
      const days = dm[3] ? DAY[dm[3]] : DAY[dm[1]] && DAY[dm[2]] ? `${DAY[dm[1]]}-${DAY[dm[2]]}` : null;
      if (days) out.push(`${days} ${t24(tm[1], tm[2], tm[3])}-${t24(tm[4], tm[5], tm[6])}`);
    }
    return out;
  }

  const urlOf = (slug, lang) => lang === "es" ? `${ORIGIN}/es${slug ? "/" + slug : ""}` : `${ORIGIN}/${slug || ""}`;
  // Spanish titles and descriptions for the /es pages.
  function metaEs(site, slug) {
    const s = st(site), name = nameOf(site), p = slug ? Rates.partnerOf(site, slug) : null;
    const pr = lowPrice(site, slug), from = pr ? ` desde ${Rates.fmt(pr.low)}/día` : "";
    const miles = Number(s.shuttleMiles) || 0;
    const shuttle = miles ? ` y transporte gratis dentro de ${miles} millas (llame para coordinarlo)` : "";
    let title, desc;
    if (!p) {
      title = `Renta de autos Toyota en Boulder, CO | ${name}`;
      desc = `Renta un auto, SUV o camioneta Toyota en Boulder, CO${from}. Sin cargo por millaje, impuestos y cargos claros desde el inicio, e igualamos precios.`;
    } else if (slug === "hotels") {
      title = `Renta de autos para huéspedes de hotel en Boulder, CO | ${name}`;
      desc = `¿De visita en Boulder? Renta un Toyota${from}. Sin cargo por millaje${shuttle}.`;
    } else if (slug === "ski-trips") {
      title = `Renta de SUV y camionetas para viajes de esquí en Boulder, CO | ${name}`;
      desc = `¿Va a las montañas? Renta una SUV o camioneta Toyota en Boulder${from}. Sin cargo por millaje a cualquier centro de esquí, impuestos y cargos claros desde el inicio.`;
    } else if (slug === "travel-agents") {
      title = `Renta de autos Toyota para agentes de viajes en Boulder, CO | ${name}`;
      desc = `Una renta Toyota local para clientes que visitan Boulder y Colorado${from}, sin cargo por millaje. Precios diarios y semanales de ${name}.`;
    } else {
      title = `${p.label}: renta de autos en Boulder, CO | ${name}`;
      desc = `${p.label}: renta de Toyota${from}, sin cargo por millaje, de ${name} en Boulder, CO.`;
    }
    return { title, desc, url: urlOf(slug, "es"), index: findable(site, slug), pr };
  }

  function meta(site, slug, lang) {
    if (lang === "es") return metaEs(site, slug);
    const s = st(site), name = nameOf(site), p = slug ? Rates.partnerOf(site, slug) : null;
    const pr = lowPrice(site, slug), from = pr ? ` from ${Rates.fmt(pr.low)}/day` : "";
    const miles = Number(s.shuttleMiles) || 0;
    const shuttle = miles ? ` and a free shuttle within ${miles} miles (call to arrange)` : "";
    let title, desc;
    if (!p) {
      title = `Toyota Car Rentals in Boulder, CO | ${name}`;
      desc = `Rent a Toyota car, SUV or truck in Boulder, CO${from}. No mileage fee, taxes and fees shown up front, and we price match.`;
    } else if (slug === "hotels") {
      title = `Car Rentals for Hotel Guests in Boulder, CO | ${name}`;
      desc = `Visiting Boulder? Rent a Toyota${from}. No mileage fee${shuttle}.`;
    } else if (slug === "ski-trips") {
      title = `Ski Trip SUV & Truck Rentals in Boulder, CO | ${name}`;
      desc = `Heading to the mountains? Rent a Toyota SUV or truck in Boulder${from}. No mileage fee to any ski resort, taxes and fees shown up front.`;
    } else if (slug === "travel-agents") {
      title = `Toyota Rentals for Travel Advisors in Boulder, CO | ${name}`;
      desc = `A local Toyota rental for clients visiting Boulder and Colorado${from}, with no mileage fee. Daily and weekly prices from ${name}.`;
    } else {
      const head = (Rates.pageContent(site, slug) || {}).headline || `${p.label} rentals`;
      title = findable(site, slug) ? `${p.label} Car Rentals in Boulder, CO | ${name}` : `${head} – ${name}`;
      desc = `${p.label}: Toyota rentals${from} with no mileage fee from ${name} in Boulder, CO.`;
    }
    return { title, desc, url: `${ORIGIN}/${slug || ""}`, index: findable(site, slug), pr };
  }

  // Tags for the <head> of a visitor page.
  function head(site, slug, found = true, lang = "en") {
    const m = meta(site, slug, lang), name = nameOf(site), s = st(site);
    const tags = [
      `<title>${esc(m.title)}</title>`,
      ...(s.googleVerify ? [`<meta name="google-site-verification" content="${esc(s.googleVerify)}">`] : []),
      `<meta name="description" content="${esc(m.desc)}">`,
      m.index && found ? `<link rel="canonical" href="${esc(m.url)}">` : `<meta name="robots" content="noindex">`,
      // The English and Spanish versions of this page point at each other.
      ...(m.index && found ? [`<link rel="alternate" hreflang="en" href="${esc(urlOf(slug, "en"))}">`, `<link rel="alternate" hreflang="es" href="${esc(urlOf(slug, "es"))}">`, `<link rel="alternate" hreflang="x-default" href="${esc(urlOf(slug, "en"))}">`] : []),
      ...(lang === "es" ? [`<meta property="og:locale" content="es_US">`] : []),
      `<meta property="og:type" content="website">`, `<meta property="og:site_name" content="${esc(name)}">`,
      `<meta property="og:title" content="${esc(m.title)}">`, `<meta property="og:description" content="${esc(m.desc)}">`,
      `<meta property="og:url" content="${esc(m.url)}">`, `<meta property="og:image" content="${ORIGIN}${IMAGE}">`,
      `<meta property="og:image:width" content="1200">`, `<meta property="og:image:height" content="750">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    ];
    if (m.index && found) {
      const ld = {
        "@context": "https://schema.org", "@type": "AutoRental", name, url: `${ORIGIN}/`, image: `${ORIGIN}${IMAGE}`,
        description: meta(site, "").desc, brand: { "@type": "Brand", name: "Toyota" }, areaServed: "Boulder, CO",
      };
      const tel = s.directPhone || s.phone; if (tel) ld.telephone = tel;
      const a = address(site); if (a) ld.address = Object.assign({ "@type": "PostalAddress" }, a);
      const h = hours(site); if (h.length) ld.openingHours = h;
      const all = lowPrice(site, ""); if (all) ld.priceRange = `${Rates.fmt(all.low)}–${Rates.fmt(all.high)} per day`;
      if (s.mapUrl) ld.hasMap = s.mapUrl;
      tags.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`);
      // The Questions section, for Google (English main page only, so it isn't listed twice).
      const faq = !slug && lang !== "es" ? Rates.faqItems(s) : [];
      if (faq.length) tags.push(`<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage",
        mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: Array.isArray(a) ? a.map(x => typeof x === "object" ? `${x.b}: ${x.t}` : x).join(" ") : a } })) }).replace(/</g, "\\u003c")}</script>`);
    }
    return tags.join("\n");
  }

  function sitemap(site) {
    const day = String(site.updatedAt || new Date().toISOString()).slice(0, 10);
    const pages = ["", ...(site.partners || []).filter(c => findable(site, c.slug)).map(c => c.slug)];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
      + pages.flatMap(sl => [urlOf(sl, "en"), urlOf(sl, "es")]).map(u => `  <url><loc>${esc(u)}</loc><lastmod>${day}</lastmod></url>`).join("\n") + `\n</urlset>\n`;
  }
  const robots = () => `User-agent: *\nDisallow: /staff\nDisallow: /api/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`;

  return { head, sitemap, robots, findable, meta, hours };
};
