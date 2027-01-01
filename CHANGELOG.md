# Versions

Newest first. First number: big updates · second: small updates · last: bug fixes.

## 5.4.0 (Jan 1, 2027)
- Staff → Vehicle codes: Toyota's 2026–2027 models and colors added (14 models, 26 colors), e.g.
  Grand Highlander GH, Sequoia SEQ, Tundra Hybrid TUNH, Crown Signia CRS, Celestial Silver CS,
  Supersonic Red SR, Honeycomb HC, Hot Honey HH, Trail Dust TD. Both lists are now sorted by name.

## 5.3.0 (Jan 1, 2027)
- Staff → Vehicle codes: new 4Runner model code ANT and the Inked color (IK), for making and
  decoding tags (e.g. ANTIK263095). Logitrac uploads and Dealerware also read ANT… units as 4Runners.

## 5.2.0 (Jan 1, 2027)
- The shuttle is now called a free courtesy shuttle everywhere, with a reminder that pickup depends
  on driver availability and can take a while, so customers should call ahead and plan extra time:
  on the estimate, in the pop-up's "Good to know", the FAQ, quote text, kiosk (welcome, getting-here
  and thank-you screens), brochure and search text. Spanish too.

## 5.1.0 (Dec 31, 2026)
- Staff → Vehicle codes → Decode: read the model, exterior color, year and VIN ending from
  short and original rental tags. Shows multiple interpretations instead of guessing when a
  tag is ambiguous, and supports custom tags when the model prefix is supplied.

## 5.0.0 (Dec 31, 2026)
- Staff → Vehicle codes: generate rental tags using the preferred short format (model + color
  + 2-digit model year + last 4 VIN digits) or the original last-8 VIN format. Includes Corwin
  model/color codes, Land Cruiser and Heritage Blue/Grayscape, custom codes, VIN validation
  and one-tap copying. No VINs or inventory changes are saved.

## 4.3.1 (Dec 31, 2026)
Bug fixes from a full review of today's updates:
- Pick-up/return times said "Closed that day" everywhere if the store hours couldn't be read.
- Model counts could count a Grand Highlander as a Highlander; they also ignored "1 left" day marks.
- Live weather could keep showing rain or snow forever if the weather service stopped answering.
- Dealerware status could be filled with junk entries by anyone sending made-up webhook names.
- Staff → Fleet: unsaved model edits were wiped when tapping the calendar; words like "or similar"
  could be saved as models.
- Spanish site showed the title in English on windy days.
- Kiosk restarted its decorations every time the wind speed changed and could freeze the animation;
  "Snowy day" didn't stop by itself on the kiosk and followed the visitor's time zone.
- Reservation-only pages still showed prices on their brochure, in search results text and on their
  kiosk's price-compare screen.
- The visitor drop-off counts overcounted "opened the form" and "priced a vehicle" from the pop-up.

## 4.3.0 (Dec 31, 2026)
- The $250 is now called a hold on the card, not a charge (released after the vehicle is returned),
  instead of a "refundable deposit": next to every total, in what to bring, in the rental rules
  (updated once on the live site; other wording kept), the FAQ, the kiosk and the brochure. Spanish too.

## 4.2.0 (Dec 31, 2026)
- "Reservation only: no prices" switch for any partner page (Staff → Partners → the page). The page
  shows vehicles, models and availability but no prices, totals or discounts; the button says
  "Request a reservation", and customers are told it isn't confirmed until staff reach out by
  phone, text or email. Requests from it are tagged "Reservation (no price shown)" in Staff. The
  page's kiosk hides prices too. Off for every page until it's ticked.
- Availability note now also says a vehicle can show as available but already be out before the
  list catches up.

## 4.1.3 (Dec 31, 2026)
- Fix: on the body shop and repair shop pages the request pop-up's "Which vehicle?" step was empty
  (their one "any vehicle" rate wasn't listed). Pages with one rate now skip that step and use it.

## 4.1.2 (Dec 31, 2026)
- Fix: Staff → Fleet calendar → "How many you own" was squeezed into narrow columns, so the model
  boxes overlapped. Each group now has its own full-width box with column names.

## 4.1.1 (Dec 30, 2026)
- Fix: models didn't show anywhere until counts were saved in Staff. They now show right away from
  the price list (e.g. "Highlander, Sienna") with the usual specs; counts appear once entered.

## 4.1.0 (Dec 30, 2026)
- Models in each vehicle group: Staff → Fleet calendar → "How many you own" lists each group's
  models with how many you own, seats, drive, fuel and a "good to know" note (Toyota specs fill in
  by themselves; the group's total adds itself up).
- Website and kiosk show each model, what you get, and how many are available (today on the cards,
  for their dates in the pop-up and on the kiosk). Customers can pick a model or "No preference";
  the model they pick comes with the request. Logitrac uploads count against each car's model.
- Note shown with availability: it changes during the day and isn't guaranteed until we confirm.

## 4.0.0 (Dec 30, 2026)
- New front page: "What are you here for?" with two sides and a wall with arrows between them:
  "I'm here to rent a Toyota" (trip, hotel, ski trips, Sundance) and "I'm here for something else"
  (car in the shop, service at Corwin, travel agents). Big boxes instead of small bubbles.
- Requests now go step by step in a pop-up: Ready to rent? → Vehicle → When → Deals → Good to know
  (full price breakdown, nothing added at the counter, no mileage fee, shuttle, what to bring) →
  Your details. Same prices, discounts and sending as before.
- Seasonal decorations on the website and kiosk: Christmas lights and snow, New Year's confetti,
  Valentine's hearts, St. Patrick's, 4th of July, Halloween, fall leaves. Staff → Business info →
  Page decorations: Automatic or Off, and "Snowy day". Visitors can hide them (not on the kiosk).
- Live Boulder weather (National Weather Service, every 10 minutes): rain, snow, or letters and
  leaves blowing when it's windy, on the website and kiosk. Switch in the same Staff box.
- Optional pick-up and return times (half hours while open) when picking dates, on the website and
  kiosk; shown on requests in Staff and in the alerts.

## 3.16.0 (Dec 30, 2026)
- "How did you hear about us?" on the request form (optional dropdown: Google search, Google Maps,
  Facebook, Instagram, TikTok, a friend, hotel, body or repair shop, Corwin Toyota, flyer, Sundance,
  drove by, rented before, something else). Shown on each request in Staff and counted in the
  Monday report under "How people heard about you". In Spanish too.

## 3.15.0 (Dec 30, 2026)
- Dealerware connection shows each webhook (Booked, Started, Finished, Updated, Canceled) on its own
  line: working, wrong password, no password sent, or never heard from, with counts and times.
- Each Dealerware message now shows what the site understood from it (vehicle group, model, unit,
  out and back dates, contract number), as the step before it updates the fleet calendar. Reads
  model names, descriptions and unit-number codes. Still no calendar changes and no customer details.

## 3.14.0 (Dec 30, 2026)
- Campaign and post tracking for social media (added by the owner's social media helper):
  links like rentalsaroundtown.com/?src=facebook&campaign=newyear&post=reel1 are counted in
  Staff → Server → Website visitors → "Campaigns and posts": visits, forms opened, requests sent and
  visits that called or texted, per post. Anonymous; the tags are removed from the address bar.

## 3.13.0 (Dec 30, 2026)
- Request form is easier to send: the pick-up date is optional ("leave it blank if you're not sure
  yet"), a line says only a name and a phone number or email are needed, and what's typed is kept
  if the visitor leaves the page and comes back (until the tab is closed; cleared once sent).

## 3.12.3 (Dec 30, 2026)
- Security: a visit on plain http:// (typed, or an old link) now moves to https first, so the staff
  login is never sent unencrypted. Browsers that have been on https stay on https.
- Login cookies are marked secure whenever Cloudflare says the visit was https, even if TRUST_PROXY
  was left out of .env.

## 3.12.2 (Dec 30, 2026)
- The built-in shuttle link (used only when none is saved in Business info) is now
  turaslubtha.com/shuttle/request instead of the old corwinshuttleservice.com address.
  Your saved link already uses turaslubtha.com, so nothing changes on the live site.

## 3.12.1 (Dec 30, 2026)
- Fix: opening "Partner with us" from another page of the site was counted as a visit from another
  website. It isn't a new arrival, so it no longer counts as one. Tagged links to it (?src=) now count too.

## 3.12.0 (Dec 29, 2026)
- Busy-day pricing (Staff → Prices, starts off): when a vehicle is mostly booked on a day (from the
  fleet calendar), its rate goes up for that day: two steps, e.g. +10% at 75% booked and +20% at 90%.
  Shown as "High demand" in the estimate; applies with discounts; kiosk and requests use it too. Staff
  shows which upcoming days would go up.

## 3.11.0 (Dec 29, 2026)
- One discount per rental: date-pricing discounts (like "Sitting around discount, 10% off") don't
  combine with specials or Military / First responder discounts. The customer gets the one they
  pick; with no pick, whichever is cheaper. Busy-week increases (+%) still apply.
- Deals for every vehicle say "all vehicles" instead of listing vehicles; the date discount has its
  own card in the specials strip; a special weaker than the date discount isn't shown.
- In the estimate, "None" reads "Just the Sitting around discount · 10% off" while one is on.

## 3.10.0 (Dec 29, 2026)
- Date pricing (busy weeks, discounts) now shows without picking dates: prices by number of days
  count from tomorrow's pick-up. Vehicle cards show the date-priced rate (a discount crossed out the
  regular one) with a label like "10% off through Jan 18"; the kiosk and requests use it too.
- The "switching rental systems" price notice's last day is Dec 31, so it's gone on Jan 1.

## 3.9.0 (Dec 29, 2026)
- The website keeps each visit in order: where it came from, the pages opened, the buttons tapped, and
  whether it ended in a request. You see them in Bloom. No cookies and no names: a visit is only a random
  number, never linked to a request, deleted after 90 days. Staff browsers, kiosks and browsers that ask
  not to be tracked are left out.

## 3.8.0 (Dec 29, 2026)
- The Monday business report is a formatted email: the Corwin Toyota Boulder logo at the top, and
  each partner's logo next to its name in "Where the requests came from". A plain-text copy is
  still included for email apps that need it; phone texts are unchanged.

## 3.7.0 (Dec 29, 2026)
- A partner business's website page shows their logo (or name) / Corwin Toyota Boulder's logo in
  the header, like their brochure and kiosk.
- The "Partner with us" sign-up can include their logo or a photo. It stays private (staff only)
  until Approve, which makes it the logo on their page, brochure and kiosk.

## 3.6.0 (Dec 29, 2026)
- Partner kiosks show the partner's logo full size (or their name), a red slash, then Corwin Toyota
  Boulder's logo, like the partner brochures. The tiny logo square is gone.

## 3.5.2 (Dec 29, 2026)
- Fix: in the dark Staff theme, the calendar's quick view showed overbooked days in grey instead of
  red. They're red again, today has a red outline, and the colours match the full calendar.

## 3.5.1 (Dec 29, 2026)
- Fix: the full fleet calendar in the dark Staff theme had white and pale cells with light text.
  It now uses dark colours (green / yellow / red still mean available / 1 left / booked).

## 3.5.0 (Dec 29, 2026)
- Staff → Server is compact: an "At a glance" box with status tiles (website, version, running,
  problems, open requests, lead alerts, backups, Dealerware, visitors) and two graphs (visits and
  requests per day for 14 days, traffic in the last hour). Every other section folds to one line;
  tap a title or tile to open it, and it remembers what you left open.

## 3.4.0 (Dec 29, 2026)
- The real Corwin Toyota Boulder logo and the Rent a Toyota mark (with the owner's permission) in
  the website header, on the dealership kiosk and on brochures. Partner brochures: Rent a Toyota at
  the top, then the partner's logo / Corwin Toyota Boulder's logo.

## 3.3.0 (Dec 29, 2026)
- New short address for printed signs: rentalsaroundtown.com/ride opens the shuttle's ride
  request page (the "Shuttle ride link" in Staff → Business). rentalsaroundtown.com/es/ride opens
  it in Spanish. If the shuttle is switched off or has no link, it goes to the home page instead.
  "ride" can't be taken by a partner page.

## 3.2.0 (Dec 29, 2026)
- Partner brochure strip made cleaner: the partner's logo (or name), a slanted Toyota-red slash,
  then Corwin Toyota Boulder · Rent a Toyota, with a small "Rental partners" label.

## 3.1.0 (Dec 29, 2026)
- Partner brochures show both businesses: the partner's logo (large) and name "&" Corwin Toyota
  Boulder · Rent a Toyota, with a line saying they're rental partners. Toyota red throughout.

## 3.0.0 (Dec 29, 2026)
- New: "Partner with us" sign-up for businesses (rentalsaroundtown.com/partner, and in Spanish).
  Body shops, repair shops, hotels, travel agents and others ask to become rental partners; staff
  get an alert, and Approve in Staff → Partner pages makes the business's page with its
  category's prices, plus its brochure, QR code, sign and kiosk page.
- "Partner with us" box near the bottom of the main page, and a footer link.

## 2.12.0 (Dec 29, 2026)
- Repair shop rate to $37.00/day (was $34.99), the same as body shops.

## 2.11.0 (Dec 29, 2026)
- Service rental prices from the new flyer: Compacts & Sedans $35, Compact SUVs & Crossovers $38,
  Adventure $42, Family $46, Full-Size Trucks $49 a day; 7 days at 20% off ($196 to $274.40).

## 2.10.0 (Dec 29, 2026)
- Body shop rate raised 5% to an even $37.00/day (was $34.99); the weekly price is still worked
  out by the weekly discount.

## 2.9.1 (Dec 28, 2026)
- Fix: the Specials form (and the Dealerware message list) had a white background in the dark
  Staff theme, so labels were nearly invisible. They follow the theme now, and the deal menu
  shows its full wording.

## 2.9.0 (Dec 28, 2026)
- The price notice also shows on the kiosk welcome screen (English and Spanish).
- "Show the price notice" on/off switch in Business info: hides it everywhere (website, kiosk,
  brochure) and keeps the wording for next time.

## 2.8.0 (Dec 28, 2026)
- The price notice also shows on the brochure (on screen and printed), right under the prices.

## 2.7.0 (Dec 28, 2026)
- Price notice (Business info → Price notice): a yellow note above the prices, under every
  estimate total and on the kiosk, in English and Spanish, with an optional last day. Turned on
  once for the move to Dealerware: "prices shown here may not be exact right now; we'll confirm
  your final price before you rent."

## 2.6.0 (Dec 26, 2026)
- Lead alerts shows which settings file the site reads, whether it was found, which setting names
  are in it (never values), and the PC the site runs on.
- The settings file is read again whenever Lead alerts is opened or tested (no restart needed),
  and files saved by Notepad as "Unicode" are read correctly.

## 2.5.1 (Dec 26, 2026)
- Fix: settings in .env (like email alerts) switched off after an automatic update or restart,
  because the site kept the old values from when start-rentals.bat first started. The site now
  reads the current .env every time it starts.

## 2.5.0 (Dec 26, 2026)
- Google Search Console verification file added (google164189edfcc1a2cc.html), so Google can
  confirm the site belongs to the owner.

## 2.4.1 (Dec 26, 2026)
- Fix: alert help no longer suggests AT&T email-to-text (AT&T shut it down in 2025), and warns
  that Windows Notepad can save the settings file as .env.txt, which the site can't read.

## 2.4.0 (Dec 26, 2026)
- Staff → Server → Lead alerts shows which account the site signs in as, the address it sends from,
  the email server, and the server's answer to the last alert, to track down missing alerts.

## 2.3.1 (Dec 25, 2026)
- Fix: the Google Search Console code box now accepts the tag however it's pasted (curly quotes,
  extra spaces) and says whether the code was recognised when you save.

## 2.3.0 (Dec 24, 2026)
- The dealership link is now one "Visit Corwin Toyota" button in the header, on the right (also on
  phones). The floating tab and the big button in the top section are gone, so nothing covers the page.

## 2.2.0 (Dec 24, 2026)
- The dealership link is easier to find: a white button in the top section, a "Corwin Toyota
  site" button in the top bar, and a red tab on the right edge (a small pill on phones and
  tablets) that stays on screen.

## 2.1.0 (Dec 24, 2026)
- "Go to Corwin Toyota Boulder" link at the top of the website (and in the footer) to the
  dealership's Rent A Toyota page. Changeable in Business info → Dealership link.

## 2.0.0 (Dec 24, 2026)
- New Staff tab: Specials. Timed deals that switch themselves on and off (one hour, a weekend, a
  holiday, or no end): packages (a set rate for exactly N days), % off, $ off per day or a set day
  rate, for chosen vehicles, weekdays, one page, or only while N of a vehicle are free.
- Group discounts (military, students, first responders...): % off the rate; staff check ID.
- Website: specials strip near the top, a label on vehicle cards, and a "Specials and discounts
  (pick one)" choice in the estimate. Discounts change only the rate; taxes and fees follow.
  Requests are priced by the server and say which special or discount was picked.
- Starts empty: no specials or group discounts until they're added in Staff.

## 1.11.0 (Dec 24, 2026)
- The announcement banner can hold a link, with its own words, Spanish words and last day
  (Business info → Announcement banner). Added once: "In town for Sundance, Jan 21–31? See festival
  rentals" → /sundance, until Jan 31, 2027.

## 1.10.0 (Dec 24, 2026)
- New page for the Sundance Film Festival 2027 in Boulder (Jan 21–31): rentalsaroundtown.com/sundance,
  in English and Spanish. Opens priced for the festival dates; requests are tagged Sundance.
- Pages can have event dates (Staff → Links): the page opens priced for them and shows their availability.

## 1.9.0 (Dec 24, 2026)
- Dealerware connection (Staff → Server): a receiving address for Dealerware webhooks, with a
  password the site makes and copy buttons for each box in Dealerware's form. For now it only
  records what the messages look like (field names, dates, vehicle), never customer details.

## 1.8.0 (Dec 24, 2026)
- "Price this" buttons are solid Toyota red with an arrow, and tapping anywhere on a vehicle card
  prices it. The card lifts with a red outline under the mouse.

## 1.7.0 (Dec 24, 2026)
- The brochure and the "short break" page now match the Rent A Toyota look (black, white, Toyota red).

## 1.6.0 (Dec 24, 2026)
- Closed dates can hold short days: "12-24 7 am to 2 pm Christmas Eve". The closed-now note and
  follow-up reminders follow them. Christmas Eve 2026 (7 am to 2 pm) added once, as the banner says.
- Spanish: opening hours and vehicle names are now translated.
- Fix: the kiosk's locked screen ran off the right edge on phones; the header fits small phones.

## 1.5.0 (Dec 24, 2026)
- Calendar upload reads Excel files (.xlsx), including Logitrac's "Open Agreements" export.
- Logitrac unit numbers are matched by model (4R = 4Runner, TAC = Tacoma, CCC = Corolla Cross...)
  and grouped, so each model is matched once. Models not listed under a vehicle go to the right
  kind (Corolla Cross → SUVs).
- Open agreements: cars past their return date or with no return date count as still out.

## 1.4.0 (Dec 23, 2026)
- Calendar: tap a day to set what customers see (Available, 1 left, Booked, or Auto from the counts).
- Calendar: upload a reservations file (CSV) from your rental software; you match columns and
  vehicles first, and each upload replaces the last.
- Calendar: quick view with big tappable days, opens by itself on phones.

## 1.3.0 (Dec 23, 2026)
- New "Rent A Toyota" look for the website and kiosk: Toyota red, black and white, clean type,
  pill buttons, flat cards, a RENT A TOYOTA label by the name. Always light, like toyota.com.
  The earlier look stays available (setting: look = classic).

## 1.2.1 (Dec 23, 2026)
- Version numbers now follow a rule: big updates, small updates, bug fixes. This list started.

## 1.2.0 (Dec 23, 2026)
Everything added since 1.1.0 (Nov 19), including:
- Fleet calendar with overbooking warnings, and blocking out vehicles by hand.
- Availability on the website: a 2-week calendar on each vehicle and "available for your dates".
- Closed days (Sundays, holidays) and the "we're closed right now" message.
- Monday business report email; new-device login alerts; site-down alert instructions.
- "Make photos lighter" button; rotating kiosk photos.
- Two-step login, staff phone app, quote follow-up reminders, pick-up dates, FAQ, backup page.
- Fixes: service page vehicle names, "Service Rental rental rates" heading, calendar layout.
