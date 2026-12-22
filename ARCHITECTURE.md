# How Twiggy Genie handles an order

```mermaid
flowchart TD
  UI[Next.js chat] --> Chat[POST /api/chat]
  Chat --> Planner[Rule-based planner]
  Client[MCP client] --> MCP[POST /mcp]
  Planner --> Tools[Typed commerce handlers]
  MCP --> Tools
  REST[POST /api/commerce/tool] --> Tools
  Tools --> Catalog[Validated v1 catalogue]
  Tools --> DB[(SQLite user state)]
```

## Boundaries

The Next.js App Router runs on Node.js 24. Chat invokes the same validated handlers as the MCP SDK transport in-process. No service-to-service network hop or model key is required. Streamable HTTP uses a fresh stateless transport per POST. Bearer tokens identify users across requests. The web client uses an HttpOnly session cookie.

The assistant extracts cuisine, dish, quantity, time, spice and price hints. Without a meaningful constraint it asks a question. A quantity edit needs one cart line. A swap must identify the old line. An empty search produces a refusal. The planner can choose poorly when a phrase falls outside its vocabulary. A future model should propose tool inputs and leave consent and constraints to the application.

## Data model

| Record | Fields and ownership |
| --- | --- |
| Restaurant | Dataset ID, city, cuisine, coordinates, hours, open flag, rating, price band. The parser drops descriptions before use. |
| Dish | Dataset ID, restaurant ID, price, prep time, spice, rating, diet and allergen tags. |
| users | Integer ID, optional unique email, salted scrypt password hash and a JSON state document. Guests and evaluation profiles have no password. |
| sessions | SHA-256 digest of a random bearer token, owning user ID, expiration timestamp. |
| User state | Profile, cart lines, active preview, pending chat confirmation, remembered cart constraints and order snapshots. |

SQLite serializes writes with BEGIN IMMEDIATE. The application looks up the authenticated user before invoking a tool, then saves only that user's state. Exceptions roll back. JSON keeps the prototype small but causes growing writes as order history increases. A scaled deployment should use separate order, line and confirmation tables with transaction-level concurrency control.

## Checkout invariants

1. The catalogue supplies prices and eligibility. Search excludes closed restaurants. Adding a dish rechecks restaurant, city, diet, listed allergens, one-restaurant ownership and total budget.
2. Preview recomputes eligibility and creates a random, user-bound ID with five minutes of validity. Cart edits and profile changes invalidate it.
3. The chat planner sends a placement request only for an explicit confirmation with a pending preview. External MCP clients must display the total and obtain consent. The service can enforce the ID sequence, but cannot observe a conversation in a third-party client.
4. Above ₹2,000, the first placement attempt rotates the ID and requests a second decision. Successful placement atomically snapshots the order, consumes the ID and clears the cart.
5. Status advances every 30 seconds from placed through accepted, preparing, out for delivery and delivered. Cancellation is allowed before preparation. Status is computed on read so no background worker is needed.

Delivery estimates use the slowest prep time plus great-circle travel at 25 km/h, rounded up. An API profile can provide lat and lng. The form currently uses the selected city's centre and saves the street address for display. The catalogue's is_open flag controls availability. Prices are INR with no additional fees.
