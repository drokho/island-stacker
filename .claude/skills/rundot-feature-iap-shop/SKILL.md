---
name: rundot-feature-iap-shop
description: Add an in-game IAP shop to a RUN game — game-owned currencies, real-money currency packs and bundles, items priced in a game currency, ownership counts and requires-gating, bonus re-derivation, limited-time and rotating offers, and a no-ads subscription. Ships copy-in TypeScript templates extracted from a shipped RUN game plus an AI-first integration guide. Use when a creator wants a shop UI, in-app purchases, gem packs, bundles, starter packs, special offers, or a subscription.
---

# Add an IAP shop to a RUN game

Copy-in implementation extracted from a shipped RUN game. The authoritative
integration guide is `systems/iap-shop/README.md` — read it top to bottom
before writing code. It derives every game-specific decision (catalog, prices,
ownership model, offer cadence) from the host game's own code, so you should
not need to ask the developer questions.

## What's in this skill

| Path | What |
|---|---|
| `systems/iap-shop/README.md` | Full integration guide: wiring steps, config reference, derive-from-host table, verification checklist |
| `systems/iap-shop/iapShop.ts` | Shop core: catalog, purchase pipeline, ownership, offers. Its money layer is RUN Bits; replace it (see below) |
| `systems/iap-shop/subscription.ts` | Platform subscription wrapper (the platform owns the state; never persist it) |
| `systems/iap-shop/shopScreen.ts` | Reference vanilla-DOM storefront — use as-is, or as the spec for the host's UI |
| `systems/iap-shop/shop.css` | Reference styling, themed entirely through `--shop-*` custom properties |
| `shared/serverTime.ts` | Trusted clock for limited-time offers — copy alongside; imported as `../../shared/serverTime` |
| `references/run-sdk-notes.md` | Distilled RUN SDK facts (init, lifecycles, storage limits, error posture) |

## Use game currencies, not RUN Bits (overrides the template)

The templates and their README were extracted from a game that charged in
RUN Bits (`iap.spendCurrency`, `iap.getHardCurrencyBalance`, `iap.openStore`,
`iap.getCurrencyIcon`, `costRB` prices). RUN Bits is deprecated: never ship
those calls in a new integration. Keep the template's UX and catalog
machinery (bundles, packs, `requires` gating, bonus re-derivation, offers,
subscription) and replace only the money layer:

1. **Declare currencies** in `rundot/currencies.config.json`. The currency the
   packs sell is premium:
   `{ "gems": { "displayName": "Gems", "icon": "assets/currencies/gems.png", "premium": true } }`.
   Add a free currency (for example `coins`) only if the game also hands one out.
2. **Move the catalog to `rundot/shop.config.json`.** Each bundle, pack and offer
   becomes a shop item with the same `itemId`.
   - Currency packs, the starter offer and other bundles bought with money:
     `"price": { "type": "direct_purchase", "value": "tier_499" }` (the old
     anchor was 100 RB ≈ $1, so `costRB: 400` maps to `tier_399`). A pack grants
     the currency: `{ "entitlementId": "gems", "quantity": 250, "consumable": true }`.
   - Items bought with the currency:
     `"price": { "type": "game_currency", "value": "300", "currencyId": "gems" }`.
   - Permanent unlocks grant a non-consumable entitlement (`"consumable": false`).
3. **Purchase pipeline:** replace the balance check, `openStore` and
   `spendCurrency` with `RundotGameAPI.shop.purchase(item.id, idempotencyKey)`
   (one key per intended purchase, reused on retry). Apply grants only when
   `result.success` is true; a `{ success: false, cancelled: true }` result is a
   quiet cancel. A rejection with `code === 'insufficient_currency'` means the
   player is short: scroll to the packs. No store opens on its own.
4. **Balance and icon:** cache `RundotGameAPI.currency.getBalance('gems')` and keep
   it fresh with `currency.onBalanceChanged`. Draw the icon from the file declared
   in `currencies.config.json`, not `getCurrencyIcon`. Never add purchased
   currency to the save blob; the server holds the balance.
5. **Ownership:** read durable unlocks with `RundotGameAPI.entitlements.getQuantity`
   (or `listEntitlements`) instead of trusting `save.iapOwned` alone, so a
   purchase survives a crash before the save flushes.
6. Upload with `rundot deploy` (or `rundot game upload-server-config`). The
   upload fails, naming the JSON path, on an undeclared currency, a currency
   entitlement that is not consumable, or a premium currency granted by an item
   not priced in real money.

Details: `rundot/docs/` in the host game (`CURRENCY.md`, `SHOP.md`), and
`rundot-monetization-iap` for pricing.

## How to integrate (summary — the README is authoritative)

1. Read `systems/iap-shop/README.md` fully, then `references/run-sdk-notes.md`.
   Where they describe RUN Bits, the section above wins.
2. Inventory the host game: rendering/UI approach, where
   the entry's static SDK `/api` import and host-readiness check, whether a
   per-frame `update(dt)` loop exists, and any persistence to integrate with.
3. Copy the templates into the host (suggested home: `src/helpers/iap-shop/`),
   keeping file names. If the host is plain JavaScript, strip the type
   annotations while copying — the runtime code is identical.
4. Adapt every `ADAPT:` comment; game-specific content goes in the
   `create...(config)` factory config, machinery below it should not change.
5. Wire per the README's numbered steps, then run its verification checklist —
   actually exercise a purchase in mock mode, don't just confirm it compiles.

## Global RUN rules (always apply)

- Every `RundotGameAPI` call can reject, and an unhandled rejection crashes
  the game — keep the template's try/catch posture in code you add.
- The SDK initializes automatically when its `/api` module loads. Static and
  dynamic imports wait for module evaluation, but the SDK can catch init errors.
  Check public `RundotGameAPI.context` before `getProfile()`. Call `getProfile()`
  inside try/catch when work needs a valid cached profile. Keep a graceful fallback
  when the host is unavailable.
- Degrade gracefully outside the RUN host: local dev uses deterministic SDK
  mocks; follow the feature README for expected behavior, and treat unexpected
  `null`/failure as "unknown", never as an error state.
- Persist aggressively on `lifecycles.onPause`, which RUN sends every time the
  player leaves (older RUN versions never send `onSleep`); never rely on
  `onQuit` firing. Don't fire other fresh SDK RPCs (e.g. scheduling
  notifications) from `onSleep`/`onQuit` — a hard close tears down the runtime
  before the RPC lands; do that work while the app is alive.
- Anything time-gated uses `shared/serverTime.ts`, never the device clock.

## Related skills

Pricing strategy and what to sell: `rundot-monetization-iap`. State persists in a
save blob: `rundot-feature-save` (any persistence works). Rewarded ads can
fall back to this shop's currency: `rundot-feature-ads`.
