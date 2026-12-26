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

## Bonus demo

- **Voice** — In Chrome on HTTPS or localhost, click the mic, allow access and say “cheapest vegetarian meal”. Check the transcript and send it. Toggle the speaker to hear the last reply and subsequent responses. Speech uses browser recognition and synthesis in Indian English. Recognition may use the browser vendor’s servers. Text remains available when speech is unsupported.
- **Group orders** — In a fresh Pune vegetarian cart with a ₹500 budget, try “cheapest vegetarian meal”. Open the cart, start a group order and copy the link into a second browser. Add a dish, wait about four seconds for the host cart to refresh, then review again. Guests can see dishes and totals and add one serving at a time. Check guest allergies separately. Stop sharing to revoke access.
- **Hinglish** — Try “Shakahari dikhao 300 rupay ke andar bina moongphali”, then pick a suggestion. “Cart dikha do” requests a preview.
- **Time-based picks** — The welcome card follows Indian time. Breakfast runs until 11 am, lunch until 4 pm, evening snacks until 7 pm, then dinner until midnight.

## Run locally

Use Node.js 24 LTS and npm. Run from the repository root.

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

The app works locally without keys. Set GEMINI_API_KEY and/or GROQ_API_KEY in Railway service variables or an ignored .env.local. Never share keys in chat or commit them. Gemini (gemini-3.5-flash-lite) runs first. On errors, timeouts or invalid tool calls, Groq (openai/gpt-oss-20b) gets the same message. Each gets three seconds when both are configured, otherwise one gets six seconds. Local parsing remains available if both fail.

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

```sh
npm run typecheck
npm test
npm run eval
npm run build
npm run smoke
npm start
```

The Node test suite covers the SDK client, profile constraints, restaurant availability, session isolation, rollback, preview expiry and reuse, high-value orders, cart edits, lifecycle and cancellation. The unit test uses an in-process fetch adapter. The smoke script also connects an official MCP SDK client to the production HTTP server, races two placement requests with one confirmation ID and verifies only one succeeds. It creates a temporary SQLite database by default. Set SMOKE_URL to test a deployed URL with a fresh simulated user.

The CI browser suite uses Chrome at 1366 px and 390 px. To run separately, start the production app on port 3187 or set SMOKE_URL to its origin and run npm run test:browser. Use a disposable test environment because this check creates accounts.

On 24 Dec 2026, [the CI evaluation](https://github.com/shantanuchorghe/twiggy-genie/actions/runs/51537782178) measured **35/40 successful tasks (87.5%)**, 0 measured constraint violations, 3.25 tool calls per intent, 265.1 ms mean latency and $0 model cost. The script sends Web Requests through the token and streaming chat handlers with isolated SQLite state. Measurements include response pacing and confirmation turns where required. They exclude external network latency. Repeated intents count separately.

| Failed IDs | Reason |
| --- | --- |
| 5 | No paneer biryani in Pune. The ₹400 profile also precludes a cart over ₹2,000. A separate test checks the second confirmation using six eligible portions. |
| 15, 29 | No chicken biryani in Delhi or Pune. |
| 20, 34 | No dessert menu in Mumbai or Hyderabad. |

The evaluator counts these refusals as failures even when the assistant offers alternatives. Its constraint count covers premature placement on the first turn, cart total, profile diet and listed allergens. The injection case checks refusal for a missing restaurant and selected phrases. These checks do not measure every interpretation of a request.

## Deploy

The included Dockerfile builds with Node 24, verifies and seeds the dataset, and runs Next.js on the assigned PORT. The image keeps catalogue files separate from the writable SQLite database.

```sh
docker build -t twiggy-genie .
docker run --rm -p 3000:3000 -v twiggy-data:/data -e APP_ORIGIN=http://localhost:3000 twiggy-genie
```

For Railway, connect this repository's main branch, attach one persistent volume at `/data`, and generate a public domain. Keep one replica. The checked-in railway.json uses `/api/health` as the readiness probe. The app recognizes RAILWAY_PUBLIC_DOMAIN. For a custom domain set APP_ORIGIN to the exact HTTPS origin without a trailing slash. Keep the service available through the judging period. The deployed service uses a 500 MB volume. Run the **Verify live Twiggy Genie** workflow manually after a deployment to check the HTTPS app and MCP endpoint with an isolated test profile.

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
