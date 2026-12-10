---
name: rundot-monetization-iap
description: >-
  Add in-app purchases to a RUN.game title — real-money direct purchases, the
  game's own currencies (coins, gems) and a shop priced in them, bundles,
  consumables, cosmetics, and subscriptions — through the RUN SDK
  currency/shop/iap APIs, with an economy that's fair and converts. Use when adding
  or tuning a shop, IAP, bundles, currency, starter packs, subscriptions, or
  when the user mentions purchases, monetization, spending, whales, or "how do I
  sell things in my game."
---

# RUN.game In-App Purchases

Let players buy digital goods with **real money (direct purchase)** or **the game's own currencies** (declared in `rundot/currencies.config.json`): consumables, cosmetics, convenience, progression, bundles, and subscriptions. The SDK handles the billing flow — your job is designing *what* to sell and *why a player wants it*.

**Why this matters beyond the money:** IAP revenue funds user acquisition and growth. When a player's lifetime value exceeds what they cost to acquire, you reinvest the surplus into more installs — the growth flywheel (see `rundot-marketing-ua-analysis`). IAP is where most of a game's revenue comes from a small share of players, so it's the high-ceiling half of monetization — but only if the economy is fair enough that players *want* to spend, not feel forced to.

**When to run this:** after the core loop is fun and retention beats the typical RUN game on its platforms (`rundot-retention`, `rundot-game-coach`). Players only spend on a game they're invested in — a purchase prompt in a game they'd otherwise quit converts no one. Instrument analytics first (`rundot-analytics`) so every SKU is measurable.

## Coaching approach — ask, teach, reveal blind spots

Creators often either sell nothing anyone wants, or reach straight for pay-to-win that poisons the game. Your job is to find what players would *gladly* pay for and price it fairly, and to make the whale/first-purchase reality concrete. Ask, teach, and name the blind spots.

Ask as you go (a couple at a time):

- What does a player most *want* in your game that money could reasonably give them — time, cosmetics, convenience, progression?
- Would a purchase ever make the game *less* fun for that player or their opponents? (If yes, rethink it.)
- Why would someone buy for the *first* time — what's the small, obvious, high-value first offer?
- Which top games in your genre sell what? Are they cosmetic-led, progression-led, or convenience-led?
- Do you know that most revenue comes from a few players — and does your catalog have anything worth a big spend for them?

Teach the why, and name the blind spots first-timers miss: **the first purchase is the hardest** — a cheap, generous starter pack converts far more players than a wall of expensive bundles. **A small fraction of players ("whales") drive most revenue**, so you need high-value offers for them *and* an easy on-ramp for everyone else. And the trap that kills games: **pay-to-win in a competitive game** — selling power erodes the fun for non-payers, who are the audience payers want to beat. Selling *fairly* (cosmetics, convenience, generous value) usually out-earns selling *aggressively* because it protects retention and the flywheel.

## Study comparable titles' economies

Before designing a catalog, study how 2–3 successful games *in your genre* monetize — they've tuned their economy against millions of players. Note: what they sell (cosmetics vs. progression vs. convenience), their starter/first-time offer, their price points, how they run sales and limited-time offers, and whether they use a subscription/battle-pass. Match on genre and audience; a cosmetic-led model that works for one loop may earn nothing in another. Summarize the pattern back to the creator, then adapt — don't clone an economy built for a different loop.

## What to sell (a menu, pick what fits the loop)

| Category | Examples | Notes |
|---|---|---|
| **Consumables** | Extra lives/continues, boosts, currency packs, timer skips | Repeatable revenue; the workhorse of most economies |
| **Cosmetics** | Skins, themes, trails, emotes | Zero balance impact — safe in competitive games; identity/self-expression sells |
| **Convenience** | Auto-collect, extra slots, remove friction | Respects the player's time; low pay-to-win risk |
| **Progression** | Chapter/level-pack unlocks, characters | Fine in solo games; risky in competitive |
| **Bundles / starter packs** | Cheap high-value first offer, themed bundles | Starter pack converts first-time buyers; bundles raise ARPU |
| **Subscriptions** | Recurring perks, ad-removal, monthly currency | Recurring revenue; RUN offers CORE/PLUS/PRIME/ULTIMATE tiers |

## The first purchase: sell it for real money

**A currency price is a wall for a first-time buyer.** A player with no gems who taps a 100-gem item has to buy a whole gem pack first — a bigger, vaguer decision than the item they wanted — and almost none complete it. In games reviewed across RUN that priced first items in RUN Bits, nearly every first purchase attempt ended there, including on well-chosen items.

So make the first purchase a **direct purchase**: the item is priced in real money and the player buys exactly that, in one checkout.

- **Price it at $0.99–$4.99** (`tier_099`–`tier_499`) and make it obviously generous: a starter bundle, a permanent unlock, a first-purchase double.
- **Sell something permanent.** Permanent boosts (a currency multiplier, faster game speed, an extra slot) and cosmetics are the easiest first buys; a small consumable isn't worth opening a wallet for.
- **Show it after the loop has clicked** — after the first upgrade or the first boss, not before the player knows what the currency is worth. A 24-hour timer on a one-time starter offer is fine; fake scarcity isn't.
- **Show it only to non-payers** (`hasUserMadePurchase()`), and give the first purchase a visible bonus.
- After that first purchase, premium-currency prices work well for repeat spends. Always show the item, price and balance, and send a short player to your own gem-pack screen.

## How to charge

**RUN Bits is deprecated.** Never write new code with `iap.spendCurrency`, `iap.getHardCurrencyBalance`, `iap.openStore`, `iap.getCurrencyIcon`, a shop `bucks` price, or a recipe `wallet` input. They still work in existing games; when you touch one of those games, offer to move it to game currencies. Everything below uses the game's own currencies.

**1. Direct purchase (real money)** — a normal shop item whose price pins a platform price tier. No store dashboards, no SKUs: RUN's price ladder is pre-provisioned on web, iOS, Android and Steam, and sandboxed in Playground.

```json
{
  "itemId": "starter_pack",
  "price": { "type": "direct_purchase", "value": "tier_199" },
  "entitlements": [{ "entitlementId": "starter_pack", "quantity": 1, "consumable": false }]
}
```

Upload it with the rest of `rundot/shop.config.json` (`rundot game upload-server-config` or `rundot deploy`), point a tag at it, and buy it with `shop.purchase(itemId, idempotencyKey)` as below. `value` is a tier id (`tier_099` … `tier_9999`), never a dollar amount; `iap.listDirectPurchaseSkus()` lists your active real-money items.

**2. Game currencies** — declare the game's currencies in `rundot/currencies.config.json`. Usually one free currency the game hands out and, if it sells one, one premium currency.

```json
{
  "coins": { "displayName": "Coins", "icon": "assets/currencies/coins.png" },
  "gems":  { "displayName": "Gems",  "icon": "assets/currencies/gems.png", "premium": true }
}
```

- **Premium** (`"premium": true`): real-money shop purchases mint it; `currency.grant` can't. To give some away (a login calendar, achievement tiers, a quest payout), declare a reward rule in `rundot/rewards.config.json` and claim it with `rewards.claim`; the server pays it and upload prints the most each player can get (SDK docs: `api/REWARDS.md`). Sell it as packs: `direct_purchase` items that grant it as a consumable entitlement, `{ "entitlementId": "gems", "quantity": 100, "consumable": true }`.
- **Free** (the default): the game grants it with `currency.grant('coins', 50, 'level-12-clear')`. The key comes from the event, so a retry never grants twice. Grant at checkpoints, not per pickup. A player can forge a client-grantable currency, so never rank, trade or pay out on it; mark such a currency `serverGrantOnly` and grant it from room code instead.
- **Price items in either** with `{ "type": "game_currency", "value": "250", "currencyId": "coins" }`. The icon is a file in your own bundle; render it next to every price and balance.

**3. Buy from the shop (`RundotGameAPI.shop`)** — define items, collections and sales in `rundot/shop.config.json`, upload it, and purchase by id with an idempotency key.

```typescript
const idempotencyKey = crypto.randomUUID();          // one per intended purchase; reuse it on retry
try {
  const result = await RundotGameAPI.shop.purchase('red_hat', idempotencyKey);
  if (result.success) grantEntitlements(result.order);
} catch (err) {
  if ((err as { code?: string }).code === 'insufficient_currency') showGemPacks();
}
```

- **`result.success` is the grant gate.** A dismissed real-money checkout resolves `{ success: false, cancelled: true, order: null }`. That is a player choice, not a failure — handle it quietly. TypeScript won't let you read `result.order` until you've checked `success`.
- A short balance rejects with `insufficient_currency` (`currencyId`, `deficit`, `balance`). No store opens: show your own pack screen, then let the player retry.
- The catalog is server config — each upload is an immutable version pinned by `configId`. If the catalog changed since the client fetched it, `purchase` rejects with a stale-catalog error: re-fetch `getCatalog()` and retry (the helper does this).
- For sinks outside the shop (a continue, a hint), spend directly: `currency.spend('gems', 5, 'continue-' + runId)`.
- Read balances with `currency.getBalance(id)` and keep the HUD fresh with `currency.onBalanceChanged`.

**Subscriptions (`RundotGameAPI.iap`)** — `getSubscriptions()`, `purchaseSubscription(tier, interval)`, and gate content with `isUserSubscribed(tier)` (respects tier hierarchy). Tiers low→high: LITE (weekly only), CORE, PLUS, PRIME, ULTIMATE; intervals `'weekly' | 'monthly' | 'annual'`.

## Design principles

- **Sell value, not unfair power.** Especially in competitive games, keep purchases cosmetic/convenience so non-payers still enjoy the game.
- **Make the first purchase trivial to say yes to.** A cheap, obviously-generous starter pack (once per player), sold as a direct purchase, is the single highest-leverage offer. Use `hasUserMadePurchase()` to show it only to non-payers.
- **Don't underprice.** Most creators price too low. Match a successful comparable game rather than discounting, and fill the middle of the range ($10–$20): it's where a healthy economy earns most, rather than one rare big pack.
- **Give buyers a reason to buy again** — limited-time offers, packs that grow with progress, or something that renews.
- **Serve whales too.** Have at least one high-value bundle worth a big spend — most revenue comes from a few players.
- **Always show the price and the balance** before the player buys, with the currency's icon.
- **Anchor and discount honestly.** Show original vs. sale price; use limited-time offers to create urgency — but don't fake scarcity.
- **Never nickel-and-dime.** An economy that feels stingy or manipulative kills retention and the flywheel it feeds.

## Instrument every SKU

The platform tracks server-side `shop_purchase` / `shop_purchase_failed` / `shop_refund` automatically. Use the standard client-side purchase funnel from `rundot-analytics`:

- `shop_opened` → `item_selected` → `checkout_started` → `purchase_complete`, with funnel name `purchase` and order `2`. Record `purchase_failed` with `item_id`, a readable `reason` (`insufficient`, `cancelled`, `error`) and the player's balance in that currency — without the reason, every failed first purchase looks the same.
- Call `trackShopOpened(source)` when the storefront opens and `trackItemViewed(item)` when an item detail view opens; `buyItem` records checkout start and its outcome.
- Track first-purchase conversion, ARPDAU, ARPPU, and payer %. Watch that monetization changes don't dent retention.

## Drop-in helper

`purchase.ts` wraps shop purchases with an idempotency key, stale-catalog re-fetch/retry, `insufficient_currency` handling, and analytics funnel events. Copy it in and adapt item ids.

## Checklist

```
- [ ] Retention beats the typical RUN game on its platforms before monetizing hard
- [ ] Currencies declared in rundot/currencies.config.json; the one sold for money is premium
- [ ] No RUN Bits in new code: no spendCurrency/openStore/getHardCurrencyBalance, no bucks prices, no recipe wallet inputs
- [ ] The first purchase is a direct purchase ($0.99–$4.99), permanent or generous, shown after the loop clicks
- [ ] Catalog fits the loop (consumables/cosmetics/convenience/progression as appropriate)
- [ ] No pay-to-win in competitive modes — power sold fairly or not at all
- [ ] A cheap, generous first-time starter pack exists (shown to non-payers)
- [ ] At least one high-value bundle for big spenders
- [ ] Price, balance and currency icon shown in the shop UI; insufficient_currency opens the game's own pack screen
- [ ] Shop purchases use an idempotencyKey and handle stale-catalog retry; grants use event-derived keys
- [ ] Store funnel events fire; ARPDAU/ARPPU/payer% + retention tracked
```

## Anti-patterns

- ❌ Pay-to-win in a competitive game — sells short-term, poisons the fun payers came for.
- ❌ Only expensive bundles, no cheap first-purchase on-ramp — most players never convert.
- ❌ A first offer priced in a premium currency — an empty wallet turns it into "buy a whole pack first," and almost nobody does.
- ❌ New code on RUN Bits (`spendCurrency`, `openStore`, `bucks` prices, recipe `wallet` inputs) — deprecated; use game currencies.
- ❌ Granting a premium currency with `currency.grant`: it throws. Give it away through a reward rule in `rundot/rewards.config.json`.
- ❌ Ranking, trading or paying out on a free currency the client can grant — players can forge it.
- ❌ Showing the starter offer before the player knows what the currency is worth.
- ❌ No high-value offer — leaving whale revenue on the table.
- ❌ Showing an error for a cancelled purchase, or branching on unstable error strings instead of `code`.
- ❌ Skipping the idempotencyKey / stale-catalog retry — double charges or failed buys.
- ❌ A stingy, manipulative economy that trades retention for a short revenue bump.

## Resources

- `rundot-marketing-ua-analysis` — the growth flywheel IAP revenue funds; LTV > CPI, benchmark D7–D14 ROAS for IAP.
- `rundot-retention` — players only spend on games they return to.
- `rundot-analytics` — SKU-level funnels, ARPPU, payer conversion.
- `rundot-monetization-ads` — the other half; ads + IAP (hybrid) is common in casual.
- SDK docs (`rundot/docs/`): `CURRENCY.md` (`currencies.config.json`, `currency.getBalance/grant/spend/onBalanceChanged`), `SHOP.md` (`game_currency` and `direct_purchase` prices, `getCatalog`, `purchase`, `purchaseCollectionItem`), `PURCHASES.md` (`hasUserMadePurchase`, `listDirectPurchaseSkus`, subscriptions, and the deprecated RUN Bits methods).
