# RUN SDK notes (distilled)

These templates require RUN SDK 5.23.0 or later. Upgrade an older host game before you use them. These notes use the SDK 5.23.0 contracts. The starter pins SDK 5.28.1. **If the host game has local SDK docs, prefer `rundot/docs/` (legacy installs: `.rundot/docs/`) as the source of truth** because the SDK evolves.

## Import & initialization

Add this side-effect import to the app entry module:

```js
import '@series-inc/rundot-game-sdk/api';
```

Import the default API binding where you call SDK methods.

The SDK starts initialization when its `/api` module loads with top-level await. Static and dynamic imports wait for this attempt.
The SDK catches initialization failures. An import can resolve after a failure. An arbitrary first await does not prove readiness.
Check public `RundotGameAPI.context` before `getProfile()` when you need host readiness.
Call `getProfile()` inside try/catch when you need a valid cached profile. Catch other SDK errors.

**Every SDK method can reject, and an unhandled promise rejection crashes the game.** Always `try/catch` (or `.catch()`) around SDK calls. In local dev there is no host, so the SDK uses mocks; treat unexpected `null`/failure as "unknown," never as an error state shown to the player.

### Local mock contract (SDK 5.23+)

The playground mocks are deterministic, not a blanket set of no-ops:

- Ads report `capabilities.ads: true` and ready state `true`; showing a rewarded ad opens the mock overlay and resolves `true` when it completes.
- Currency, shop and entitlements share one mock balance. The SDK's Vite plugin loads `rundot/currencies.config.json` into the mock, which enforces the same rules and error codes as production. IAP exposes mock subscription state/data. The mock subscription catalog contains a weekly `CORE` row and `isUserSubscribed(tier)` resolves `true`; a template configured for another tier may therefore have active status without a matching price row.
- Stats store submitted absolute values in memory. `submit()` resolves `{grants: []}`, `getValue()` returns the stored number or `null`, and `getAllValues()` returns the stored map.
- Environment reports the browser locale from `navigator.language` (falling back to `en-US`) and enables ads, purchases, and subscriptions.

Other surfaces may still no-op or return empty/null values. Test the deterministic behavior above directly, keep production failure handling in place, and do not use a mock-mode failure expectation as verification.

RPC and transport failures reject: structured failures are `RundotApiError` instances with `code` and `message`, while `RATE_LIMITED` failures are `RateLimitedError` instances with `retryAfterMs`. Catch these errors instead of inspecting the resolved value. A few methods model expected outcomes in their own result type — for example, `shop.purchase()` can resolve `{ success: false, cancelled: true, order: null }` — but those method-specific results do not replace `try/catch` for RPC failures.

**Host-provided dependency:** the SDK leaves firebase out of its own dependencies and marks `firebase/*` external, because only playground mode imports it — so the host game declares it. Put it in **`devDependencies`** (e.g. `^12.16.0`): it is needed at build time, never reaches the production bundle (the dynamic import is tree-shaken), and `devDependencies` is what the SDK's own Vite plugin tells you to run when it detects the dep missing (`npm install --save-dev firebase@^12.7.0`). Without it, `vite build` fails with "Rollup failed to resolve import firebase/app".

**TypeScript typings (pinned 5.23.0, re-checked against published 5.24.0):** the SDK ships full `.d.ts` types, and every surface the templates use (`iap`, `ads`, `stats`, `notifications`, `analytics`, `lifecycles`, `appStorage`, `preloader`, plus the top-level time methods) is properly typed on `RundotGameAPI`. Never cast around a "missing" member: a member absent from the type is almost certainly absent at runtime too, so the cast trades a compile error for a silent runtime failure (see the Time note below for the canonical trap). The one real gap is that the `/api` entry doesn't re-export named result types — extract them from the method signatures instead, e.g. `type ShopPurchaseResult = Awaited<ReturnType<typeof RundotGameAPI.shop.purchase>>`.

## Lifecycles (`RundotGameAPI.lifecycles`)

Six hooks, each returning `{ unsubscribe() }`; callbacks take no payload:

| Hook | When | What templates do |
|---|---|---|
| `onPause` / `onResume` | host UI covers the game, or the player leaves the app or hides the tab | pause the game loop (keep rAF alive, skip update/render, reset the `dt` clock on resume) and **flush the save on `onPause`** — every RUN version sends it when the player leaves, so it is the primary durability guarantee |
| `onSleep` / `onAwake` | app backgrounded / restored, after `onPause` | flushing again here is fine, but never rely on it alone: older RUN versions never send `onSleep` |
| `onBackButton` | Android hardware back | optional; unregistered = host performs default quit |
| `onQuit` | terminal shutdown | flush the save, but **never rely on `onQuit` firing** (hard kill skips it) |

**Gotcha:** don't put work that must happen only in `onSleep`; older RUN versions never fire it. Also don't fire fresh RPCs (notification scheduling, analytics) from `onSleep`/`onQuit` — a hard close tears down the JS runtime before the RPC reaches the host. Schedule reminders while the app is alive (boot, resume, end-of-session screens).

## Storage (`RundotGameAPI.appStorage` and friends)

Four scopes: `deviceCache` (per-device, cross-game), **`appStorage` (per-title, cloud-synced — use this for save data)**, `ownerStorage` (per-player across one creator's titles), `sharedStorage` (cross-app by namespace).

All buckets: `getItem(key)` → `Promise<string|null>`, `setItem(key, value)`, `removeItem`, `clear`, `length`, `key(i)`. Cloud buckets add `getAllItems` (keys), `getAllData` (key→value map), `setMultipleItems([{key,value}])`, `removeMultipleItems([keys])`.

- Values are **strings** — `JSON.stringify` on write, parse on read.
- Keys: non-empty, ≤256 UTF-8 bytes, no `.`, must not start with `__`.
- Limits: **128 items/bucket, ~977 KiB hard per value (256 KiB comfortable), 10 MiB/bucket, 400 items/batch call.**
- Cloud sync is transparent, last-write-wins. No merge/conflict API.
- Error codes to know: `INVALID_ARGUMENT`, `PROFILE_REQUIRED`, `QUOTA_EXCEEDED`, `RATE_LIMITED`.
- Browser storage (`localStorage`, IndexedDB, cookies) is **unavailable in the production game iframe** — never use it for real persistence.
- Doc guidance: prefer a few medium values grouped by lifecycle over one giant blob or hundreds of tiny keys. A single save blob is fine while comfortably under 256 KiB.

## Time (top-level on `RundotGameAPI`)

```js
const info = await RundotGameAPI.requestTimeAsync();
// { serverTime, localTime, timezoneOffset, formattedTime, locale }
```

`serverTime` (epoch ms) is the trusted clock. Doc best practice: **cache the response and extrapolate locally** (`serverBase + (performance.now() - sampleMonotonic)`) rather than spamming the endpoint. `performance.now()` is monotonic, so changing the device clock after a sample has no effect. It also pauses while the device sleeps, so re-sample on every `onResume`. `shared/serverTime.ts` implements exactly this. `getFutureTimeAsync({days, timeOfDay, timezone})` returns a trusted future epoch (useful for fixed-timezone daily resets, e.g. midnight PT).

Note: the time methods are **top-level only** — there is no `time` namespace on the public API object (`RundotGameAPI.time` is `undefined` at runtime, so `RundotGameAPI.time.requestTimeAsync()` throws). Verified against SDK 5.24.0: the typings declare only the top-level form; a `time` namespace exists solely on the SDK's internal `Host`, which games never see.

## Currencies, shop and IAP (`RundotGameAPI.currency`, `.shop`, `.iap`)

**Never use RUN Bits in new code.** RUN Bits is deprecated: `iap.spendCurrency`, `iap.getHardCurrencyBalance`, `iap.openStore`, `iap.getCurrencyIcon`, shop `bucks` prices and the simulation recipe `wallet` input. They still work for existing games. New code uses the game's own currencies. If `RundotGameAPI.currency` is missing from the typings, upgrade the SDK; don't fall back to RUN Bits.

- **Declare** currencies in `rundot/currencies.config.json`, keyed by currency id (lowercase letters, digits, `_`): `{ "coins": { "displayName": "Coins", "icon": "assets/currencies/coins.png" }, "gems": { "displayName": "Gems", "icon": "assets/currencies/gems.png", "premium": true } }`. `premium: true`: real-money shop purchases mint it, and reward rules can give it away; `currency.grant` cannot grant it. `serverGrantOnly: true`: only multiplayer room code and the server-checked reward rules (`calendar`, `daily`, `gift`) grant it. Optional `maxBalance` caps game grants. It uploads with the server config (`rundot deploy`). The icon is a file in the game's own bundle, which the game renders itself.
- **Balance:** `currency.getBalance(id)` → `Promise<number>` (never held = 0). `currency.onBalanceChanged(({ currencyId, balance }) => …)` returns an unsubscribe function; it only sees changes made in this session.
- **Grant** (free currencies only): `currency.grant(id, amount, idempotencyKey)` → `{ currencyId, balance }`. Build the key from the event (`level-12-clear`, `daily-reward-3`), never a random value per call, so a retry never grants twice. Grant at checkpoints, not per pickup: grants are rate-limited. Error codes: `currency_premium`, `currency_server_grant_only`, `currency_max_balance`, `currency_undeclared`, `rate_limited`. A client-grantable currency is forgeable: never rank, trade or pay out on it.
- **Rewards** (`rundot/rewards.config.json`): give currency away, premium included, by rules the server pays. Kinds: `calendar` (login calendar), `daily`, `gift` (once, until a date), `milestones` (once per id), `repeatable` (per entry id, up to `perDay` a day). The game calls `rewards.claim(rewardId, entryId?)`; the server decides the amount. `milestones` and `repeatable` pay on the game's word, so they can't pay a `serverGrantOnly` currency. `rewards.list()` gives each rule's `claimable` and `nextClaimAt`. On older RUN app versions both reject with `rewards_unavailable`: hide the feature. Add `"$schema": "../node_modules/@series-inc/rundot-game-sdk/schemas/rewards.config.json"` to the file. If `RundotGameAPI.rewards` is missing from the typings, upgrade the SDK. Full reference: `rundot-developer-platform/api/REWARDS.md` in the local SDK docs.
- **Spend:** `currency.spend(id, amount, idempotencyKey)`. When short it rejects with `InsufficientCurrencyError` (`code: 'insufficient_currency'`, `currencyId`, `deficit`, `balance`). No store opens; show the game's own pack screen.
- **Shop** (`rundot/shop.config.json`): price an item in a currency with `{ "type": "game_currency", "value": "250", "currencyId": "coins" }`, or in real money with `{ "type": "direct_purchase", "value": "tier_499" }` (a platform price-tier id). Sell premium-currency packs as `direct_purchase` items whose entitlement is the currency (`{ "entitlementId": "gems", "quantity": 100, "consumable": true }`). Buy with `shop.purchase(itemId, idempotencyKey)`: one key per intended purchase, reused on every retry. Gate grants on `result.success`; `{ success: false, cancelled: true, order: null }` is a quiet player cancel. A short balance rejects with `insufficient_currency`; a stale catalog rejects, so re-fetch `shop.getCatalog()` and retry.
- `iap.hasUserMadePurchase()` → boolean: show a first-purchase offer only to players who have never paid.

Subscriptions: `iap.isUserSubscribed(tier)` (tier hierarchy — higher tiers satisfy lower checks), `iap.getSubscriptions(tier?)` (live prices: `{currencyCode, interval, price, description}`), `iap.purchaseSubscription(tier, interval)` with lowercase `'weekly'|'monthly'|'annual'`. Check `system.getEnvironment().capabilities.subscriptions` before showing sub UI (false on e.g. Steam).

## Notifications (`RundotGameAPI.notifications`)

`isLocalNotificationsEnabled()`, `setLocalNotificationsEnabled(true)`, `scheduleAsync(title, body, delaySeconds, customId)`, `cancelNotification(customId)`. Best practices: dedupe with meaningful custom IDs (cancel-first, then schedule), cancel when the task is done, small payloads, try/catch everything, and schedule while alive (see lifecycle gotcha above).

## Stats (`RundotGameAPI.stats`, BETA)

Schemaless per-user `(statId → number)` store: `submit(statId, value)` (**absolute value, last-write-wins — not a delta**; may return collectible `grants`), `getValue(statId)`, `getAllValues()`. Synchronous submits coalesce into one batched RPC. Main purpose: triggering server-side collectible grants and feeding leaderboards. Local accumulators remain the source of truth; mirror totals with `submit(statId, total)` on flush if you want SDK-side features.

## Environment & deployment

- `system.getEnvironment()` → `{ platform, platformVersion, capabilities }` — gate ads UI on `capabilities.ads`, subscription UI on `capabilities.subscriptions`.
- Vite config needs `base: './'` (games are served from a subdirectory); build output `dist/`; `game.config.prod.json` carries the `gameId`.
- **Thumbnail**: `public/thumbnail.jpg`, **exactly 512×512**, JPG. `rundot deploy` uploads it automatically — and fails on wrong dimensions or an unreplaced default/template thumbnail. Always replace placeholder thumbnails with real game art before deploying.
- **Native preloader** (`RundotGameAPI.preloader`): `showLoadScreen()` / `hideLoadScreen()` / `setLoaderProgress(0..1)` / `setLoaderText(text)`. `usesPreloader` in `game.config.*.json` controls whether the host shows its loader automatically at launch. The `starter/` template sets it `false` and renders its own loading screen; either approach works, but pick one — both at once double-covers the screen.
- Analytics surface (`trackFunnelStep` / `recordCustomEvent` style) is separate from stats and storage.
