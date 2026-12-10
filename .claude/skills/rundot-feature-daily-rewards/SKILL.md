---
name: rundot-feature-daily-rewards
description: "Add daily login rewards to a RUN game: a forgiving finite reward track (no streak reset) that the server pays as a calendar reward rule, premium currency included, with a claim popup, badge, and a come-back reminder notification. Ships copy-in TypeScript templates extracted from a shipped RUN game plus an AI-first integration guide. Use when a creator wants daily rewards, a login bonus, streak rewards, a reward calendar, or come-back-every-day mechanics."
---

# Add daily login rewards to a RUN game

Copy-in implementation extracted from a shipped RUN game. The authoritative
integration guide is `systems/daily-rewards/README.md` — read it top to bottom
before writing code. It derives every game-specific decision (the reward
track, what a reward grants, when the popup opens) from the host game's own
code, so you should not need to ask the developer questions.

## What's in this skill

| Path | What |
|---|---|
| `systems/daily-rewards/README.md` | Full integration guide: wiring steps, config reference, derive-from-host table, verification checklist |
| `systems/daily-rewards/dailyRewards.ts` | Track core: reads the calendar rule's status, claims it, reminder scheduling |
| `systems/daily-rewards/dailyRewardsScreen.ts` | Reference vanilla-DOM popup: tile grid + live countdown |
| `systems/daily-rewards/dailyRewards.html` | Popup markup shell to paste into the host's `index.html` |
| `systems/daily-rewards/dailyRewards.css` | Reference styling, themed through neutral custom properties |
| `shared/serverTime.ts` | Trusted clock for the countdown — copy alongside; imported as `../../shared/serverTime` |
| `references/run-sdk-notes.md` | Distilled RUN SDK facts (init, lifecycles, storage limits, error posture) |

## The server pays the calendar

The track is a `calendar` rule in `rundot/rewards.config.json`, paid by the
server with `RundotGameAPI.rewards.claim`. The server keeps each player's
progress and decides when a claim is due, so the game has no save field and no
day logic for claims. `shared/serverTime.ts` drives the countdown only.

```json
{
  "$schema": "../node_modules/@series-inc/rundot-game-sdk/schemas/rewards.config.json",
  "login": {
    "kind": "calendar",
    "days": [{ "gems": 25 }, { "gems": 25 }, {}, { "gems": 25 }, { "gems": 25 }, { "gems": 25 }, {}],
    "missedDay": "continue",
    "afterLastDay": "stop"
  }
}
```

- Any declared currency can be paid, premium included. Declare it in
  `rundot/currencies.config.json`. Never use RUN Bits.
- Don't grant the reward with `currency.grant`, and don't keep claim state in
  the save. A `{}` day pays no currency; use it for permanent bonuses the game
  re-derives from `forEachClaimed`, recomputed through `onClaimedChange`.
- **Handle `rewards_unavailable`.** Older RUN app versions can't pay rewards.
  `dailyRewards.refresh()` then leaves `isAvailable()` false: hide the feature.
- Moving an existing client-side calendar onto the rule starts every player
  again. Use a new reward id and remove the old payout in the same release.
  Keep the old claimed-count save field read-only and pass it as
  `legacyClaimedCount`, so bonuses a player already earned stay applied.
- Full reference: `rundot/docs/rundot-developer-platform/api/REWARDS.md`
  (legacy installs: `.rundot/docs/`).

## How to integrate (summary — the README is authoritative)

1. Read `systems/daily-rewards/README.md` fully, then `references/run-sdk-notes.md`.
2. Inventory the host game: rendering/UI approach, where
   the entry's static SDK `/api` import and host-readiness check, whether a
   per-frame `update(dt)` loop exists, and any persistence to integrate with.
3. Copy the templates into the host (suggested home:
   `src/helpers/daily-rewards/`), keeping file names. If the host is plain
   JavaScript, strip the type annotations while copying — the runtime code is
   identical.
4. Adapt every `ADAPT:` comment; game-specific content goes in the
   `create...(config)` factory config, machinery below it should not change.
5. Wire per the README's numbered steps, then run its verification checklist —
   actually play the track with `RundotGameAPI.rewards.advanceTime?.(ms)` in
   mock mode, don't just confirm it compiles.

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
  Reward claims are gated by the server.

## Related skills

Needs no save system: the server keeps the progress. Ships its own reminder;
coexists with `rundot-feature-notifications` via custom-id dedupe. Daily
quests share the same day-rollover primitive: `rundot-feature-daily-quests`.
