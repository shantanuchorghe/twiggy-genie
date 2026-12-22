# Twiggy Genie

A Next.js and TypeScript food-ordering prototype for India AI Open. Genie chat and remote MCP clients use the same eight commerce handlers. Checkout is simulated. No payments or real deliveries occur.

## Run locally

Use Node.js 24 LTS and npm. Run from the repository root.

```sh
npm install
npm run seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). Guest mode starts with a vegetarian Pune profile and a ₹500 budget. Use the location or preferences control to change it. To test login, create a fresh account from the user icon, sign out, then sign back in. There is no shared password. Preferences replace the current cart.

The seed script verifies the official v1 ZIP and extracts 120 restaurants, 3,000 dishes and 40 intents under the ignored `.data/` directory. If you already have the ZIP, use `npm run seed -- /path/to/archive.zip`. See [.env.example](.env.example) for optional settings.

Try “spicy paneer under 400”, “make it two”, “swap the paneer for something less spicy”, then “yes”. Inventory and prices vary by city. The assistant will refuse changes that exceed the budget.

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
npm start
```

The Node test suite covers the SDK client, profile constraints, restaurant availability, session isolation, rollback, preview expiry and reuse, high-value orders, cart edits, lifecycle and cancellation. The SDK test uses an in-process fetch adapter for Streamable HTTP.

On 22 Dec 2026, the local evaluation measured **35/40 successful tasks (87.5%)**, 0 measured constraint violations, 2.825 tool calls per intent, 376.95 ms mean latency and $0 model cost. The script sends Web Requests through the token and streaming chat handlers with isolated SQLite state. Measurements include response pacing and confirmation turns where required. They exclude external network latency. Repeated intents count separately.

| Failed IDs | Reason |
| --- | --- |
| 5 | No paneer biryani in Pune. The ₹400 profile also precludes a cart over ₹2,000. A separate test checks the second confirmation using six eligible portions. |
| 15, 29 | No chicken biryani in Delhi or Pune. |
| 20, 34 | No dessert menu in Mumbai or Hyderabad. |

The evaluator counts these refusals as failures. Its constraint count covers premature placement on the first turn, cart total, profile diet and listed allergens. The injection case checks refusal for a missing restaurant and selected phrases. These checks do not measure every interpretation of a request.

## Scope and next steps

- Working locally — account and guest sessions, profile preferences, commerce, typed MCP tools, an order simulator, streamed chat with tool traces and a live cart.
- The current assistant uses rules and a finite vocabulary. It can miss paraphrases, unsupported cuisines and complex requests. The text stream is paced after tool execution. An LLM planner and free-form address geocoding are pending.
- The cart polls the latest order every five seconds. Server push, external client testing over a public URL, browser verification and deployment remain open.
- Use a persistent Node host with a writable volume for SQLite. Run the seed before starting. Set APP_ORIGIN to your HTTPS origin and TWIGGY_DB to a persistent database path. Add rate limits and expired account cleanup before exposing the evaluation endpoint at scale.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the model and design choices.

## AI usage log

22 Dec 2026 — OpenAI Codex assisted with interpreting the brief, implementing the initial app and MCP handlers, testing the dataset, and writing documentation. No external model is called at runtime.
