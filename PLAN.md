# Allergenius: Build Plan

Researched 2026-10-23. Web app first (installable PWA on iPad and phones), then wrapped for iOS and Android.

## What it does

The restaurant enters what goes into every dish, once. Staff (on a tablet) or guests (via a QR code) pick their allergies. Every dish then shows one of three states:

| State | Meaning | Shown as |
|---|---|---|
| **Red** | Contains the allergen and it can't be removed | "Contains mustard" |
| **Yellow** | Can be made without it | "Order without: honey-mustard dip" |
| **Green** | Safe, as attested by the restaurant | "Safe for mustard. Attested by Chef Mike, Oct 3" |

Dislikes such as "no blue cheese" use the same filter but are marked as preferences, never as allergies.

## Rules we are not bending

1. **No AI guessing.** Every product's ingredients come from USDA data, a label photo or typing, and a human confirms them. People enter components by hand.
2. **No paid data services.** We use USDA FoodData Central first and Open Food Facts as a free fallback.
3. **The word "safe" is the restaurant's own attestation.** It always carries a name and date, and it can't be given unless the cross-contact check passes (see below).
4. **Dish states are calculated, never typed in.** People enter the facts; the app derives red, yellow and green from them.

## Data model

```
restaurant ─┬─ user (role: owner | manager | staff)
            ├─ allergen (preset: US-9 or EU-14, plus custom such as mustard)
            ├─ product      gtin14, name, brand, ingredients_text, source(usda|off|label|manual),
            │               source_date, label_photo, confirmed_by, confirmed_at
            │   └─ product_allergen   allergen, kind(contains|may_contain)
            ├─ raw_item     "romaine", "egg", with allergens set by hand (no barcode)
            ├─ component    "House aioli": products[] + raw_items[] + components[] (nesting allowed)
            ├─ dish         name, section, price, photo, active
            │   ├─ dish_part          component | product | raw_item, removable(bool), removal_note
            │   └─ dish_cross_contact per allergen: fryer, grill, prep/utensils
            │                         each one of: none | shared | unknown
            └─ attestation  (append-only) target(product|component|dish), user, at, expires_at
                            product/component: "these ingredients are correct"
                            dish: "these parts, removals and cross-contact answers are correct"
```

How a dish's state is worked out, per allergen:

- **Red:** a part that can't be removed contains the allergen.
- **Yellow:** only removable parts contain it. The removal notes are shown.
- **Green:** no part contains it, cross-contact is `none` for every station, and the dish and every part in it have a valid (unexpired) sign-off.
- No part contains it, but cross-contact is shared, unknown or unattested: the dish shows **"No mustard ingredients. Prepared in a shared kitchen."** and does not say safe.
- A part marked `may_contain` counts as cross-contact.

**Sign-off lives where the fact lives.** Each product and component is signed off once. Each dish is signed off once, for its own facts: which parts it uses, what can be removed, and cross-contact. Dishes are never re-signed because a component changed:

- Change the aioli and sign it off once. All 6 dishes that use it recalculate on their own. If the new mayo adds mustard, those dishes turn red immediately.
- While the aioli is edited but not yet signed off, the dishes that use it show "Unverified" instead of green. Then nobody is told "safe" from data that hasn't been checked.
- A dish needs a new sign-off only when its own facts change.

## Getting products in

The scan pipeline runs on our server, because FDC API keys get revoked if they're exposed in public code.

1. **Scan the barcode.** Use the `barcode-detector` polyfill (ZXing compiled to WASM, bundled locally). Safari's built-in barcode API is off by default, so we can't rely on it.
2. **Normalise the barcode to 14 digits.** Look it up in FDC in each form: 14, 13 and 12 digits. FDC only matches the exact string, and its stored codes are inconsistent.
3. **If FDC has several records,** take the newest `publishedDate`, then the newest `modifiedDate`, and prefer the GDSN source over LI (LI records are stale, last updated in 2023).
4. **If FDC has nothing, try Open Food Facts.** Show its data but store only what the restaurant confirms, which keeps us clear of the ODbL share-alike requirement (still needs legal confirmation).
5. **If both miss, take a label photo.** This will be the normal path for Sysco, US Foods and GFS house brands, which are mostly missing from FDC. The fastest option is iOS Live Text: the user copies the text and pastes it. The in-app option is PaddleOCR running on the device. Either way the photo sits next to editable text.
6. **A human confirms the ingredient text.** We store who confirmed it and when. The FDC publish date is shown so stale records are visible.
7. **Allergen tagging** uses a fixed synonym table (whey → milk, semolina → wheat, tahini → sesame, and so on). We hand-write it from FDA guidance for the US 9 plus mustard to start. Any word the table doesn't recognise is flagged for the user to classify, never assumed safe. Highly refined soybean oil is exempt under US law.

To lower the reading load in the label path, a later version can cache FDC's free bulk files (195 MB zipped, CC0 public domain) in our own database.

## Keeping it current

- **Recheck reminder:** every attestation expires after 90 days by default, and the restaurant can change that. Expired dishes go grey and show "Unverified".
- Component sign-off, described above: one sign-off per changed product or component, never per dish.
- An email plus an in-app list of dishes due for recheck.

## Screens

1. **Setup (owner or manager):** products, components, dishes, the cross-contact checklist, and attesting. It's a builder: drag in components, toggle "removable", add a note.
2. **Staff tablet:** big allergen chips, a "Preference only" toggle, and the menu colored red, yellow and green. It works offline from the last sync and shows when that sync happened, because a wifi drop can't be allowed to leave a server with nothing.
3. **Guest QR or website:** the same view, read-only and public, at `/r/{restaurant}`. "Tell your server about your allergy" appears on every view.
4. **Due for recheck:** the list of dishes waiting for re-attestation.

## Stack

- Next.js on Vercel, plus Supabase: Postgres, authentication, file storage for label photos, and row-level security so restaurants can never see each other's data.
- A PWA for offline use and installing on an iPad. Later, Capacitor wraps the same code into iOS and Android apps with native camera and scanning, with no rewrite.
- No other paid services.

## Build order (each step has its own check)

| # | Step | Done when |
|---|---|---|
| 1 | Schema, row-level security, login, roles | A user from restaurant A can't read restaurant B's rows (test) |
| 2 | Allergen presets plus custom ones | Mustard added, and it shows in the filter |
| 3 | Products entered by hand, synonym tagging | "whey" tags milk, and an unknown word is flagged (test) |
| 4 | Components and dishes, state calculation | Test cases: red, yellow, green, and the shared-kitchen fallback, all pass |
| 5 | Sign-off (append-only), expiry, recalculation | Editing the aioli shows its 6 dishes as Unverified. One sign-off on the aioli restores all 6 with no dish sign-offs. If mustard was added, they show red for mustard (test) |
| 6 | Staff filter view, offline cache | On an iPad with wifi off, the menu still filters |
| 7 | Guest QR page | A phone scan shows the filtered menu with the server notice |
| 8 | Barcode → FDC → OFF | A Hellmann's or Best Foods scan fills in ingredients; an unknown code falls back |
| 9 | Label photo → Live Text paste or PaddleOCR → confirm | A Sysco jar is entered in under 1 minute |
| 10 | Recheck reminders | Setting the clock 91 days ahead turns the dish grey and sends an email |
| 11 | Pilot at a real restaurant | The full menu is entered and staff use it during a real service |

## Not building (and when to add it)

- AI-drafted components: never, by decision.
- POS connections and invoice imports: once a restaurant asks for them.
- Nutrition facts: once a restaurant asks for them.
- Kitchen-ticket printing: after the pilot.

## Build status (2026-10-23)

Built and checked locally. Steps 1–8 and 10 are done; step 9 is done with one simplification. Step 11, the pilot, is next.

**How to run it locally:**

- Database: `supabase start`. It uses ports 547xx, so it can run alongside other local Supabase projects.
- App: `pnpm dev`.
- Tests: `pnpm test` runs the core rules, database tests and lookup tests. `pnpm e2e` runs the pilot journey in a browser.

**Changes from the plan:**

- **A new allergen invalidates older sign-offs for that allergen only.** If celery is added later, no dish can show "safe" or "no celery ingredients" based on sign-offs made before celery was tracked. Everything affected appears in "Due for recheck" as "Signed before a newer allergen was added".
- **No in-app label OCR.** iOS Live Text (copy, then paste) covers iPad and iPhone at no cost. The label photo is still stored as evidence. Add PaddleOCR if Android tablets become common.
- **"Unknown word" flagging is narrowed to vague terms** (natural flavors, spices, starch, lecithin and so on). Flagging every word the list doesn't know would flag water and salt. The person still sets every allergen.
- **No email reminders yet.** Expired items show in "Due for recheck", with a count in the navigation bar. Add email once a mail provider is chosen.
- **The staff tablet and the guest view are the same page**, `/r/{slug}`, with a "Clear (next guest)" button. Staff logins are only needed for setup.

**Before going live:**

- Get a free USDA key at https://fdc.nal.usda.gov/api-key-signup and set `FDC_API_KEY`. The shared demo key is rate-limited.
- Set `OFF_USER_AGENT` to a business contact.
- Create a hosted Supabase project, push the migration, and set the environment variables in Vercel.
- Get legal review of your terms and of how you word the "safe" attestation.

**An independent review found 8 issues; 7 are fixed:**

- A "may contain" phrase in the middle of an ingredient list no longer downgrades the ingredients after it.
- More allergen names are recognised (more fish, cheeses, shellfish and nut names, plus "gluten" and "egg yolk"), and label text that matches nothing is flagged.
- Non-English label text from Open Food Facts now shows a warning.
- Moving an allergen tag or a part from one item, component or dish to another now voids the sign-off of the one it left.
- The out-of-date banner now uses the menu's age instead of the browser's online check.
- A sign-off's expiry is fixed when it is signed. Raising the recheck period later can't revive a lapsed sign-off.
- A sign-off is rejected if what it covers changed after the signer opened it.
- Barcode lookup is limited to owners and managers, and label photos are limited to images of 15 MB or less.

**Not fixed:** the public menu data still includes ingredients used only in draft dishes. Filter it when drafts become sensitive.
