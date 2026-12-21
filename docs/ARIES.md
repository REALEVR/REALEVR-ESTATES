# ARIES: property matching and recommendations behind Kevin

Kevin is still the assistant visitors talk to. ARIES is the engine underneath that decides which real listings
Kevin puts on screen, in what order, and why. It reads listings from the existing storage layer (DynamoDB in
production), never writes, and never invents properties, prices, amenities, distances or availability.

## Architecture

```
server/aries/
  types.ts     AriesQuery, AriesOptions, AriesRecommendation, AriesResult, RelaxStep
  match.ts     hard requirements (reuses shared/property-filters.ts matchesFilters) + per-requirement checks
  rank.ts      named WEIGHTS and a deterministic score; ties: featured, then newest id
  explain.ts   one sentence per listing, built only from that listing's fields
  engine.ts    recommend(listings, query, options): exact matches, else cumulative relaxation
  index.ts     ariesRecommend(query, options): loads listings once from storage, runs the engine
  kevin.ts     kevinRecommend(): ARIES -> KevinCard[] (+ optional why/match), with the original search as fallback
  __tests__/   node:test suites with synthetic fixtures (no database)
```

Shared matching lives in `shared/property-filters.ts`, used by ARIES, the `/properties` page and the public
discovery API alike. This change added optional amenity support there (`amenities`, `AMENITY_SYNONYMS`,
`amenityMatches`, `detectAmenities`, and an optional `amen=` URL parameter). Existing URLs are unchanged.

## Input and output

`AriesQuery` (every field optional): `location`, `category` (`rental_units | for_sale | furnished_houses |
bank_sales`), `propertyType` (`apartment | house | land | commercial | hostel`), `minPrice`, `maxPrice`, `currency`
(default UGX), `bedrooms` (at least), `bathrooms` (at least), `amenities` (words such as `parking`, `wifi`),
`featuredOnly`.

`AriesOptions`: `limit` (default 3), `near` (the visitor's place), `relax` (default true).

`AriesResult`: `query` (as asked), `used` (the query that produced the results), `exact`, `relaxed` (last step
loosened), `relaxedSteps`, `total`, and `recommendations[]`, each with `listing`, `score`, `exact`, `reasons[]`,
`differences[]` and `explanation`.

## Matching rules

- Listings with `isAvailable === false` are never recommended, not even as alternatives.
- Location: every word must appear in the listing's location or title. A hit in the location field ranks above a
  title-only hit.
- Budget: `maxPrice` is a hard ceiling for exact matches, and the boundary counts as inside. A listing with no price
  can't be shown to be inside a budget, so it doesn't match one.
- Currency: prices are compared only when the listing's currency matches the query's. The codebase has no reliable
  exchange-rate source, so ARIES never converts.
- Bedrooms and bathrooms mean "at least". An exact bedroom count ranks above more bedrooms.
- Amenities: a listing has an amenity only when its own `amenities` list says so (with synonyms, for example
  "Covered parking" or "Garage" for parking). Descriptions are not mined.

## Ranking

`rank.ts` adds up named weights: location (field 30, title 15), within budget (12, plus up to 3 for headroom under
a maximum), bedrooms (exact 20, more 10), type (field 15, title 8), category (10), each amenity (8), bathrooms
(5), featured (6), virtual tour (3), image (2), popularity (at most 4), and the visitor's city or country (8 or 4,
only when they didn't name an area). Alternatives lose points for going over the original budget (4 per 10%) and
for each missing bedroom (6). The order is stable: score, then featured, then highest id.

## Exact matches and alternatives

When nothing matches exactly, ARIES loosens one requirement at a time. Each step builds on the one before, in this
order: amenities, budget (30% above a maximum or below a minimum), area, type, bedrooms (one fewer), category. This
is the order Kevin's search already used, with amenities added first. Alternatives are ranked and explained against
the original query, so the closest one comes first and every difference is stated, for example:

> Matches your two-bedroom requirement and is an apartment in Kyanja, but it is UGX 1,800,000, above your UGX
> 1,500,000 budget.

A relaxed result always has `exact: false`, and its card has `match: 'alternative'`. It is never shown as an exact
match.

## Kevin integration

- **Deterministic flow** (`kevin-brain.ts`, when no AI provider is configured): `searchWithRelaxing()` keeps its
  name and return shape, now backed by ARIES, and does one storage read per request instead of one per relaxation
  step. Amenity words in the message ("with parking") go into that search only and are not stored on the lead. Kevin
  says the top card's explanation, and the existing "Nothing fits that budget exactly, but..." wording labels
  alternatives (a new line covers amenities).
- **AI action flow** (`chat.ts` `runKevinAction`): `[[SEARCH {...}]]` now goes through ARIES. Each card's
  explanation goes to the model as the only reason it may give. When the results are alternatives, the model is told
  to say nothing matched exactly and never to call them exact matches.
- **Token syntax**: unchanged, and `extractKevinAction()` still parses old tokens the same way. Optional new keys:
  `propertyType`, `bathrooms`, and `amenities` as a comma-separated string (a JSON list's `]` would end the token
  early). `OPEN` and `GO` are unchanged.
- **Response shape**: `/api/gene/chat` still returns `{ reply, action, results, ... }`. `KevinCard` gains two
  optional fields, `why` and `match`, which older clients ignore. For alternatives, `action.query` is the looser
  query, so "see all" opens a page that shows the same homes.
- **Cards**: up to three. `ResultCards.tsx` shows an "Alternative" badge and the explanation under the price. The
  HUD panel shows the explanation on one line.

## Fallback

`kevinRecommend()` catches any ARIES error, logs it, and runs Kevin's original search instead: `searchListings()` in
the AI flow and `legacySearchWithRelaxing()` in the deterministic flow. Cards from the fallback have no `why` or
`match`.

## AI discovery

`server/ai-discovery.ts` (the public REST API, OpenAPI and MCP) already uses the same `matchesFilters()` from
`shared/property-filters.ts`, so both share the hard matching rules. It is deliberately unchanged, including its
text scoring, response format and parameters, so public endpoint behavior doesn't move. A later step could expose
`amenities` and ARIES ranking there behind a new, optional parameter.

## Tests

```
npm run test:aries   # node:test via tsx, synthetic fixtures only
```

- `engine.test.ts`: location, budget boundaries, currency, bedrooms, category, type, amenities, unavailable listings,
  empty data, ranking consistency, relaxation, explanations.
- `kevin.test.ts`: card compatibility, alternatives, fallback, SEARCH/OPEN/GO tokens, URL round-trip, amenity
  detection.
- `brain.test.ts`: Kevin's deterministic flow end to end, with `storage.getAllProperties` replaced in memory, plus
  a check that one request reads listings once.

`--test-force-exit` is needed because importing `server/storage` starts the DynamoDB health-check interval.

## Local development

```
npm install
npm run check        # tsc
npm run test:aries
npm run build
npm run check:links
npm run dev          # needs the usual DynamoDB/AWS env; Kevin's search then runs through ARIES
```

## New-listing alerts (Kevin remembers)

Kevin already remembers what each visitor wants: per chat session in the lead record (`kevin-leads.ts`, DynamoDB
settings table plus a local copy), and for signed-in visitors in their My Agent profile. `server/gene/kevin-alerts.ts`
adds opt-in alerts on top of that memory:

- **Switching on and off:** only the visitor's own words do this ("alert me", "let me know when one comes up", "stop
  alerts"). The AI's `[[LEAD]]` token can't. Kevin confirms where the alerts will go, or asks for an email address.
  When a search has no exact match, he offers alerts.
- **Matching:** ARIES `meetsRequirements` against the remembered area, category, type, bedrooms and budget (in the
  visitor's currency). Exact matches only, never relaxed alternatives. A lead with no area, category or type gets no
  alerts, because it would match everything.
- **Delivery:** existing channels only. Email goes through `sendEmail` (Resend or SMTP) with a one-tap stop link
  (`GET /api/kevin/alerts/stop?token=…`, a random token for each visitor). Browser push goes through `sendPushToUser`
  for signed-in visitors who have allowed notifications. WhatsApp is not used, because Meta only allows approved
  templates outside the 24-hour window.
- **Schedule:** hourly at minute 37 (`KEVIN_ALERTS_CRON`; `KEVIN_ALERTS=off` stops it). The job remembers the highest
  listing id it has seen (`data/gene/kevin_alert_state.json`). The first run only records that starting point, so
  existing listings are never sent as new. Each home is sent to a visitor at most once, at most three per message.
- **Tests:** `server/gene/__tests__/kevin-alerts.test.ts`, run by `npm run test:aries`.
