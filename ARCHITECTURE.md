# How Twiggy Genie handles an order

```mermaid
flowchart TD
  UI[Next.js chat] --> Chat[POST /api/chat]
  Chat --> Planner[Local intent parser]
  Chat --> Model[Optional AI search proposal]
  Model --> Planner
  Client[MCP client] --> MCP[POST /mcp]
  Planner --> Tools[Typed commerce handlers]
  MCP --> Tools
  REST[POST /api/commerce/tool] --> Tools
  Tools --> Catalog[Validated v1 catalogue]
  Tools --> DB[(SQLite user state)]
  DB --> Events[Order event stream]
  Events --> UI
```

## Boundaries

The Next.js App Router runs on Node.js 24. Chat invokes the same validated handlers as the MCP SDK transport in-process. No service-to-service network hop or model key is required. Streamable HTTP uses a fresh stateless transport per POST. Bearer tokens identify users across requests. The web client uses an HttpOnly session cookie.

The assistant extracts cuisine, dish, quantity, time, spice and price hints. Without a meaningful constraint it asks one question. A quantity edit needs one cart line. A swap must identify the old line. If the exact search fails, Genie can offer alternatives while retaining dietary, allergy, budget and ETA constraints. A selection must reference the most recent suggestions. Reorders use a copy of the current state and check every previous line against today's profile before replacing the cart.

### AI boundary

When configured, the server asks an OpenAI-compatible model to call only search_restaurants. It sends the user's current utterance and a fixed tool description. It never includes stored address, order history, credentials, or raw restaurant descriptions in the prompt. A user can still type personal data into a message. The UI indicates when an external planner is enabled.

Zod validates the single proposed search. Explicit local constraints take precedence, and allergy exclusions are combined. The provider cannot propose a checkout, supply an item price, bypass profile checks or override the confirmation state. Network errors, invalid arguments and timeouts fall back to the local parser. The provider call runs outside the SQLite transaction. The transaction reads the current user state again before calculating the reply.

### Streaming and lifecycle

The chat handler returns newline-delimited JSON containing tool names, paced reply fragments, then the authoritative cart state. This is a stream of the application's response after tool execution. Order status uses a separate authenticated server-sent event stream. The service checks the latest status every two seconds, sends changes and heartbeats, and closes on cancellation, delivery or disconnect. Reloading reads the current order from the database.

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
3. The chat planner sends a placement request only for an explicit confirmation with a pending preview. The browser sends back the confirmation ID it actually displayed. The server rejects a stale ID even if another tab has a valid one. External MCP clients must display the total and obtain consent. The service can enforce the ID sequence, but cannot observe a conversation in a third-party client.
4. Above ₹2,000, the first placement attempt rotates the ID and requests a second decision. Successful placement atomically snapshots the order, consumes the ID and clears the cart.
5. Status advances every 30 seconds from placed through accepted, preparing, out for delivery and delivered. Cancellation is allowed before preparation. Status is computed on read so no background worker is needed.

Delivery estimates use the slowest prep time plus great-circle travel at 25 km/h, rounded up. An API profile can provide lat and lng. The profile form accepts both coordinates, or uses the city centre if omitted. Street text is retained with the order and is not geocoded. The catalogue's is_open flag controls availability. Prices are INR with no additional fees.

## Operations

The container runs one non-root Next.js process after preparing the volume. The validated catalogue lives under /app/.data, separate from /data/genie.sqlite on the volume. Mounting a blank volume therefore preserves menu availability. Sessions expire after 24 hours. Account creation periodically removes stale sessions and expired anonymous profiles. Account, chat and evaluation endpoints have process-local burst limits. Only enable TRUST_PROXY when the last forwarded address is supplied by a trusted reverse proxy. SQLite and in-process limits assume one replica. A multi-replica deployment would need shared transactional storage and shared rate limits.

## Shared cart access

The host creates or replaces an invitation through authenticated POST /api/group. Its 32 random bytes travel in a URL fragment. Only the digest and 30-minute expiry live in the host state. POST /api/invite uses the code without cookies. The response contains the restaurant name, eligible dishes, cart line names, quantities and total. It omits profile, history and confirmation IDs. A guest addition runs the normal cart handler in the SQLite write transaction, invalidating pending confirmations. Links close on revocation, replacement, checkout, profile change or an emptied cart. The browser polls while sharing. Host restrictions apply to all additions. Guests must check their own restrictions.
