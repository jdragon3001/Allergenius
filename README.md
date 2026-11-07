# Allergenius

An allergen-aware menu for restaurants. The kitchen enters what goes into every product, component and dish once. Staff on a tablet, or guests who scan a QR code, pick their allergies and every dish shows one of a few states: contains the allergen, can be made without it, shares a station with it, safe, or not verified.

"Safe" is never guessed. It is only a dated, named attestation by a person at the restaurant, and it lapses after a recheck period. There is no AI inference of ingredients.

> **Disclaimer.** This software is **not a substitute for a restaurant's allergy protocols**. It is a prototype and an aid to record-keeping, not medical or legal advice, and it makes no guarantee that any dish is free of an allergen. Always follow your kitchen's own allergen procedures and local law, and ask staff when in doubt.

**Status:** working prototype. The demo restaurant ("Harbor Lantern") and its menu are fictional.

## Stack

Next.js 16, Supabase (Postgres with row-level security, migrations in `supabase/`), Capacitor iOS and Android shells, USDA FoodData Central and Open Food Facts lookups, a barcode scanner and QR guest menus. See `PLAN.md` for the domain model and build notes.

## Run it

You need Node, pnpm, Docker and the Supabase CLI.

```bash
pnpm install
supabase start                  # local database on ports 547xx
cp .env.example .env.local      # fill in the keys `supabase status` prints
pnpm dev
pnpm seed                       # optional: fictional demo restaurant at /r/demo
pnpm test                       # core rules, database and lookup tests
pnpm e2e                        # browser journey (Playwright)
```

The seed signs in as `demo@example.com` / `password123` against your local database only.

## License

PolyForm Noncommercial 1.0.0. You may use, study and modify it for noncommercial purposes; selling it or using it commercially is not permitted. See `LICENSE`.
