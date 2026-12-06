# Partner Performance Report: data plan

The report is built on the data the site already keeps. There is no new database and no
second copy of rental data. Everything lives in the two files that already exist:

- `data/site.json`: prices, settings and partner pages
- `data/requests.json`: what visitors (and now staff) send in

## What already exists and is reused

### Partner pages (`site.json` → `partners`)

| Existing field | Used for |
|---|---|
| Category (`partners[]`: `label`, `slug`) | The partner category: Hotel guests, Travel agents, Body shop, Repair shop, Service |
| Location (`partners[].locations[]`: `name`, `slug`, `logo`) | **The individual referring business** (for example "ABC Collision"). Each one already has its own link and QR code. |
| `sections` / `useOwnPrices` | Partner pricing. Body shop, Repair shop and Service have their own prices. Hotels and Travel agents use the main (leisure) prices. This is unchanged. |

### Requests (`requests.json`)

| Existing field | Used for |
|---|---|
| `source` | **The referral.** It is the slug of the partner page the request was sent from, either a category or a single business. It is already checked against real pages when saved. |
| `createdAt` | The inquiry date, which the date filter uses |
| `options[].total`, `options[].days` | **Estimates only.** These are shown as estimates and are never counted as revenue. |
| `ready` | The customer said "I'm ready to rent" |
| `match` | A price-match claim (links the report to Price check) |
| `status` (`new` / `done`) | The inbox state ("Mark as finished"). Kept as it is. |
| `name`, `phone`, `email` | Shown on the request only. **Not** put into the report or its CSV. |

### Settings
- `shuttleOn`, `shuttleUrl` and `shuttleMiles` (15) already exist.
- The free-shuttle wording already says "within 15 miles".

## New fields (all optional)

Old records stay valid. A field that is missing is read as its default, and nothing is
rewritten on startup.

### On a request

| New field | Values | Why |
|---|---|---|
| `stage` | `inquiry` → `quoted` → `reserved` → `completed`, or `canceled` | Tracks the stages: inquiry, quote, reservation, completed rental and cancellation. Missing means `inquiry`. |
| `history` | `[{ stage, at, by }]` | Who moved it and when. This lets the report count "reached a quote" even if the request was canceled later. |
| `rentalDays` | whole number | **Confirmed** rental days from the Dealerware contract. Only kept while the stage is `completed`. |
| `revenue` | dollars | **Confirmed** revenue, the amount actually charged, from the Dealerware contract. Only kept while the stage is `completed`. Staff must type it in. It is never copied from the estimate. |
| `shuttle` | true/false | The customer asked for the free shuttle ride (within 15 miles). Staff can also tick it. |
| `ref` | `{ slug, name, category, group }` | A snapshot of the referral when the request came in. If a business is later renamed or deleted, its history still shows under the right name. |
| `origin` | `web` / `staff` | `staff` marks a quote logged from the Quote Builder, for example after a phone call. Missing means `web`. |

### On a partner category

| New field | Values | Why |
|---|---|---|
| `group` | `leisure` / `repair` | Keeps leisure partners (hotels, travel agents) and repair partners (body shops, repair shops, service) apart in the report and in pricing. If missing, it is worked out from the link: `hotels` and `travel-agents` are leisure, and everything else is repair. |

### On a partner business (location)

| New field | Why |
|---|---|
| `contact`, `phone`, `email`, `notes` | Lets staff manage partner businesses (the person to call, and notes). Staff only, never shown on the public page. |
| `active` | Pauses a business in staff lists and the report filter. **Its link and QR code keep working**, so printed brochures never break. |
| `addedAt` | When the business was added |

## How the report counts

Every count uses requests whose `createdAt` falls inside the chosen dates.

- **Inquiries:** every request
- **Quotes:** requests that have ever reached `quoted` or a later stage
- **Reservations:** requests that have ever reached `reserved`. A reservation still waiting for pick-up is shown as **pending** and is **not** counted as completed.
- **Completed rentals:** requests in stage `completed`
- **Canceled:** requests in stage `canceled`
- **Rental days** and **confirmed revenue:** the sum of `rentalDays` and `revenue` for completed rentals only. Estimates are never added in.
- **Shuttle requests:** requests with `shuttle` set to true
- **Conversion rate:** completed rentals ÷ inquiries. The quote rate and reservation rate are shown too.
- **Top partners:** ranked by completed rentals, then confirmed revenue, then inquiries
- **Access:** the report is a staff tab. It uses `/api/requests`, which already requires a staff login.
- **CSV:** the export holds the partner summary, plus one line per request with no phone numbers or emails.
