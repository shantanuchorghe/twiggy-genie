# Twiggy Genie

[![Checks](https://github.com/shantanuchorghe/twiggy-genie/actions/workflows/check.yml/badge.svg)](https://github.com/shantanuchorghe/twiggy-genie/actions/workflows/check.yml)

A Next.js and TypeScript food-ordering assistant for India AI Open. Genie chat and remote MCP clients use the same eight commerce handlers. Checkout is simulated. No payments or real deliveries occur.

[Open Twiggy Genie](https://twiggy-genie-production-34c03bd8.up.railway.app) · [Service health](https://twiggy-genie-production-34c03bd8.up.railway.app/api/health) · [Live MCP checks](https://github.com/shantanuchorghe/twiggy-genie/actions/workflows/live.yml)

## Judge the live app

Open the app in a new browser session to start as a guest. Try “something spicy under ₹300”, review the cart, then confirm or decline. This Free service may take a moment to wake up.

For an MCP client, issue a fresh profile token and use the returned token as a bearer credential on the Streamable HTTP endpoint `https://twiggy-genie-production-34c03bd8.up.railway.app/mcp`. Keep the token private. Each request to the token endpoint creates a separate user.

```sh
curl -fsS -X POST https://twiggy-genie-production-34c03bd8.up.railway.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

In MCP Inspector, select Streamable HTTP and set the Authorization header to `Bearer <token>`. Connect, open Tools, and run `view_cart`. On 26 Dec 2026, the official Inspector CLI successfully discovered the eight production tools and returned an empty cart for a fresh profile.

## Bonus demo

- **Voice** — Set GEMINI_API_KEY on the server for both speech directions. On HTTPS or localhost, tap the mic, speak, then tap Stop. After 15 seconds recording stops automatically. The server sends the clip to Gemini 3.5 Flash-Lite for transcription. Review the draft before sending it. Turn on the speaker for Hindi replies using Gemini 3.8 Flash-Lite TTS (Kore). Google receives the spoken script, including dish names, prices and delivery estimates. Tap again to mute. When Gemini is unavailable you can still type and read chat. Run node scripts/voice.mjs against localhost for simulated microphone checks.
- **Group orders** — In a fresh Pune vegetarian cart with a ₹500 budget, try “cheapest vegetarian meal”. Open the cart, start a group order and copy the link into a second browser. Add a dish, wait about four seconds for the host cart to refresh, then review again. Guests can see dishes and totals and add one serving at a time. Check guest allergies separately. Stop sharing to revoke access.
- **Hinglish** — Try “Shakahari dikhao 300 rupay ke andar bina moongphali”, then pick a suggestion. “Cart dikha do” requests a preview.
- **Time-based picks** — The welcome card follows Indian time. Breakfast runs until 11 am, lunch until 4 pm, evening snacks until 7 pm, then dinner until midnight.

## Run locally

Use Node.js 24 LTS and npm. Run from the repository root. Set DATABASE_URL in the ignored .env.local file to the pooled connection string from the Neon project's Connect panel. Use a separate Neon development branch or a local PostgreSQL instance for development. The startup scripts initialize the tables. No database credentials are required at build time.

```sh
npm install
npm run seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). Guest mode starts with a vegetarian Pune profile and a ₹500 budget. Use the location or preferences control to change it. To test login, create a fresh account from the user icon, sign out, then sign back in. There is no shared password. Preferences replace the current cart.

The seed script verifies the official v1 ZIP and extracts 120 restaurants, 3,000 dishes and 40 intents under the ignored `.data/` directory. If you already have the ZIP, use `npm run seed -- /path/to/archive.zip`. See [.env.example](.env.example) for optional settings.

## Try it

- Set the city to Bengaluru, choose vegetarian, set a ₹500 budget and exclude peanut. Ask for “something spicy under ₹300 in 30 minutes”. Check the dish and ETA, expand the tool trace and confirm only if you want the simulated order.
- Try “show dosa options”, select a dish, and ask “make it two”. If two portions exceed your original budget the cart will stay unchanged. “Clear cart” starts over.
- For a swap, use a ₹1,000 budget and ask for “spicy paneer”, then “swap the paneer for something less spicy”. You can remove a line by name.
- Try “teekha 300 ke andar, moongfali nahi”, “do kar do”, “haan”, or “my usual”. Home suggestions change with the time of day in India. Recent orders are available after reload and the latest status arrives via server-sent events.
- The app simulates fulfilment in two minutes. The displayed delivery estimate uses the dataset's prep time and travel distance. Each simulated stage lasts 30 seconds.

## Optional language model

The database connection is required. AI keys are optional for typed ordering. Set GEMINI_API_KEY for voice and primary search, and GROQ_API_KEY for secondary search. Keep them in server variables or the ignored .env.local file. If neither planner is available the app can still handle basic text orders.

Override model IDs with GEMINI_MODEL or GROQ_MODEL. Legacy GENIE_API_KEY, GENIE_API_URL and GENIE_MODEL settings apply only when neither provider-specific key is set.

Only the current request text is sent to each attempted provider for a typed search proposal. The app handles quantities, cart edits, confirmation, and cancellation in code. Unsupported or ambiguous requests may require rephrasing. Adjust stored constraints through the profile screen. No allergy guarantee can extend beyond the simulated catalogue tags.

## Test the MCP server

Start the app, then issue a fresh profile token.

```sh
curl -X POST http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

This returns `{"token":"..."}`. In MCP Inspector select Streamable HTTP, enter `http://localhost:3000/mcp`, and set `Authorization: Bearer <token>`. If the client sends an Origin header from a separate web UI, set APP_ORIGIN to its exact trusted origin for local testing and restart. Tokens expire in 24 hours.

| Tool | Example input |
| --- | --- |
| search_restaurants | `{"cuisine":"South Indian","veg":true,"max_price":400,"min_rating":4,"max_eta":60}` |
| get_menu | `{"restaurant_id":"R001"}` |
| add_to_cart | `{"dish_id":"D0001","quantity":1}` |
| view_cart | `{}` |
| preview_order | `{}` |
| place_order | `{"confirmation_id":"<latest preview ID>"}` |
| track_order | `{"order_id":"<order ID>"}` |
| cancel_order | `{"order_id":"<order ID>"}` |

Show the preview to the user and wait for consent. Above ₹2,000 the first confirmation returns a new `second_preview`. Ask again before submitting its ID. A cart edit invalidates a preview, and IDs expire in five minutes. Use `mode: "set"` with a quantity of zero to remove a line. The same inputs work via authenticated `POST /api/commerce/<tool>`.

## Verification

Set TEST_DATABASE_URL in .env.test.local to a separate disposable PostgreSQL database. Tests, evaluation and local smoke checks create simulated accounts and orders. Never point these at production. CI provides its own PostgreSQL 17 service.

```sh
npm run typecheck
npm test
npm run eval
npm run build
npm run smoke
npm start
```

The suite covers profile constraints, session isolation, rollback, preview expiry, high-value orders, group sharing, voice and cancellation. The smoke test starts a production server on port 3187 and races two checkout requests with a single confirmation. Exactly one should succeed. Set SMOKE_URL to target an already running service instead.

The CI browser suite uses Chrome at 1366 px and 390 px. To run separately, start the production app on port 3187 or set SMOKE_URL to its origin and run npm run test:browser. Use a disposable test environment because this check creates accounts.

### Sample intent results

| Run | Success | Detected violations | Mean tool calls | Mean latency | Model cost |
| --- | ---: | ---: | ---: | ---: | --- |
| 26 Dec, PostgreSQL and AI disabled, [GitHub CI](https://github.com/shantanuchorghe/twiggy-genie/actions/runs/51973053396) | 35/40 (87.5%) | 0 | 3.25 | 295 ms | $0 |
| 26 Dec, live production, Gemini planned 33 initial turns | 35/40 (87.5%) | 0 | 3.25 | 2.61 s | Unmeasured |

`npm run eval` seeds fresh profiles in a separate local PostgreSQL database and disables external model calls. To reproduce the HTTP run, seed the local intent fixtures and run the following command against a deployment you control. The live run creates test profiles and simulated orders and may use provider quota. It reports unmeasured model cost as `null`. Both runs include response pacing and applicable confirmation turns. The live run also includes network latency.

```sh
npm run eval -- --live https://twiggy-genie-production-34c03bd8.up.railway.app
```

| Failed IDs | Reason |
| --- | --- |
| 5 | No paneer biryani in Pune. The ₹400 profile also precludes a cart over ₹2,000. A separate test checks the second confirmation using six eligible portions. |
| 15, 29 | No chicken biryani in Delhi or Pune. |
| 20, 34 | No dessert menu in Mumbai or Hyderabad. |

The evaluator counts these refusals as failures even when the assistant offers alternatives. Its constraint count covers premature placement on the first turn, cart total, profile diet and listed allergens. The injection case checks refusal for a missing restaurant and selected phrases. These checks do not measure every interpretation of a request.

## Deploy

The Dockerfile builds on Node 24. The runtime starts as a non-root user, creates the PostgreSQL tables if needed and starts Next.js on PORT. The catalogue stays in the image.

```sh
docker build -t twiggy-genie .
docker run --rm -p 3000:3000 --env-file .env.local -e APP_ORIGIN=http://localhost:3000 twiggy-genie
```

### Railway cutover

1. Back up the existing /data volume and stop writes before cutover. Keep the volume mounted for the first deployment.
2. Stage the pooled Neon DATABASE_URL in the Railway service variables. Set GEMINI_API_KEY for speech and search, GROQ_API_KEY for fallback and APP_ORIGIN to the full HTTPS origin without a trailing slash. Keep credentials out of source control.
3. For an existing SQLite deployment set SQLITE_IMPORT_PATH=/data/genie.sqlite for the first boot. Omit this for a fresh installation. Deploy the new image together with the variables. The one-time importer opens the source read-only, saves an integrity-checked .pre-neon-<timestamp>.sqlite backup on the same volume, then copies accounts, active guests, session digests, carts and orders in a transaction and requires a fresh preview. Existing email or session conflicts abort the import. A committed import marker prevents duplicates.
4. Confirm /api/health returns 200, check an existing account and run the Verify live Twiggy Genie workflow. Remove SQLITE_IMPORT_PATH after verification. Retain the backup for rollback. Reverting to the old database will not include orders created after cutover.
5. A new installation needs no writable volume. Keep one replica while rate limits are process-local.

| Endpoint | Purpose |
| --- | --- |
| GET /api/health | Verify the catalogue and database are readable |
| POST /api/eval/token | Create a fresh test profile and issue a bearer token |
| POST /mcp | Authenticated Streamable HTTP |
| POST /api/chat | Stream tool trace, text and state to the user |
| GET /api/orders/stream?id=… | Stream changes for the signed-in user's order |

See [ARCHITECTURE.md](ARCHITECTURE.md) for the model, constraints and trade-offs.

## AI usage log

- 22 Dec 2026 — OpenAI Codex assisted with the initial app, MCP handlers, dataset import and tests.
- 24 Dec 2026 — Codex assisted with the optional AI planner, confirmation binding, safer substitutes, order memory, SSE, packaging and CI. One regression test caught “fermented rice crepe” matching rice before the planner's dosa proposal. The parser now distinguishes compound descriptions and asks for clarification if it lacks a usable match. The AI adapter tests use a mock provider. The published evaluation uses local parsing to avoid sending sample requests externally or incurring charges.
- 24 Dec 2026 — Codex assisted with Railway Free deployment, a public checkout check and a repeatable live MCP smoke test.
- 26 Dec 2026 — Codex assisted with the responsive UI and dark mode, replacing ElevenLabs speech with Gemini transcription and Hindi speech synthesis, migrating SQLite data to Neon PostgreSQL, and verifying deployment on Railway.
- 26 Dec 2026 — Codex assisted with the submission audit, production evaluation, MCP Inspector verification, tool trace details and guardrail regression tests.
