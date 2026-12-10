---
name: rundot-feature-ads
description: Add rewarded ads to a RUN game — a three-path grant flow (watch ad, subscriber-instant, game-currency fallback on no-ads platforms), a shared daily cap on a trusted clock, and watch-ladder milestone rewards. Ships copy-in TypeScript templates extracted from a shipped RUN game plus an AI-first integration guide. Use when a creator wants rewarded ads, watch-an-ad-for-a-reward, an ad rewards ladder, or ad boosts.
---

# Add rewarded ads to a RUN game

Copy-in implementation extracted from a shipped RUN game. The authoritative
integration guide is `systems/ads/README.md` — read it top to bottom before
writing code. It derives every game-specific decision (which placements grant
what, the daily cap, the ladder rewards) from the host game's own code, so you
should not need to ask the developer questions.

## What's in this skill

| Path | What |
|---|---|
| `systems/ads/README.md` | Full integration guide: wiring steps, config reference, derive-from-host table, verification checklist |
| `systems/ads/ads.ts` | Ads core: the single `grantReward` chokepoint, three-path grant flow, shared daily cap. Its default no-ads fallback charges RUN Bits; always inject `fallbackSpend` (see below) |
| `systems/ads/adRewardsLadder.ts` | Sequential "watch N ads → claim a milestone" progression track |
| `systems/ads/adRewardsScreen.ts` | Reference vanilla-DOM ladder screen: watch button + reward rows |
| `systems/ads/ads.css` | Reference styling, themed through neutral custom properties |
| `shared/serverTime.ts` | Trusted clock for the daily cap — copy alongside; imported as `../../shared/serverTime` |
| `references/run-sdk-notes.md` | Distilled RUN SDK facts (init, lifecycles, storage limits, error posture) |

## No RUN Bits (overrides the template)

The template's default no-ads fallback (`defaultFallbackSpend`) charges RUN Bits
with `iap.spendCurrency`. RUN Bits is deprecated: never let that default run.

- **Rewards that are a currency** are granted with
  `RundotGameAPI.currency.grant(currencyId, amount, idempotencyKey)` inside
  `onReward`, on a free currency declared in `rundot/currencies.config.json`.
  Build the key from the placement and an id for that grant (for example
  `ad-gameover-${runId}`), so a retry never pays twice. A premium currency
  cannot be granted by the game; reward a free one.
- **No-ads platforms** (`capabilities.ads === false`, for example Steam): charge
  a small price in the game's free currency instead of RUN Bits. Always inject:

  ```ts
  fallbackSpend: async ({ productId, costRB }) => {
      // One key per fallback attempt, reused on retry: a retried spend never charges twice.
      const key = `${productId}-${crypto.randomUUID()}`;
      for (let attempt = 0; attempt < 3; attempt++) {
          try {
              await RundotGameAPI.currency.spend('coins', costRB, key);
              return { status: 'purchased' };
          } catch (e: any) {
              const code = String((e && e.code) || e);
              if (code === 'insufficient_currency' || attempt === 2) {
                  return { status: 'failed', error: code.slice(0, 200) };
              }
          }
      }
      return { status: 'failed', error: 'unreachable' };
  },
  fallbackCostRB: 25,   // ADAPT: amount of the free currency, not RUN Bits
  ```

  `costRB` is just the amount here. Pick a price around a tenth of what one
  short session earns: a friction token in place of a 30-second ad, still
  self-limiting, so the daily-cap exemption stays sound. A player who is short
  gets `onFailed` and keeps playing.
- **A game with no currency to charge:** hide the placements on no-ads
  platforms (check `capabilities.ads === false`) rather than grant for free.
  A free grant there would skip the daily cap, which only counts watches.

## How to integrate (summary — the README is authoritative)

1. Read `systems/ads/README.md` fully, then `references/run-sdk-notes.md`.
   Where they describe a RUN Bits fallback, the section above wins.
2. Inventory the host game: rendering/UI approach, where
   the entry's static SDK `/api` import and host-readiness check, whether a
   per-frame `update(dt)` loop exists, and any persistence to integrate with.
3. Copy the templates into the host (suggested home: `src/helpers/ads/`),
   keeping file names. If the host is plain JavaScript, strip the type
   annotations while copying — the runtime code is identical.
4. Adapt every `ADAPT:` comment; game-specific content goes in the
   `create...(config)` factory config, machinery below it should not change.
5. Wire per the README's numbered steps, then run its verification checklist —
   actually exercise all three grant paths, don't just confirm it compiles.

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

Subscription status and the fallback spend are injected functions —
`rundot-feature-iap-shop` provides the subscription check (optional; ads works
alone). Currencies: `rundot-monetization-iap`. State
persists in a save blob: `rundot-feature-save`.
