# Daily Rewards: forgiving login calendar

A finite, ordered reward track ("day 1 … day N") claimed one per day, with a popup calendar UI, countdown to the next claim, menu badge, and an optional come-back-tomorrow notification.

Its defining design choice is **miss-day forgiveness**: missing a day never resets progress. The next claim is always the next unclaimed slot, no matter how many days passed. The only rule is "one claim per day". No streaks means no streak-reset punishment, nothing to explain in an apologetic tooltip, and returning players are greeted with a reward instead of a wiped calendar. When every slot is claimed the track is finished forever.

**The server owns the track.** It is a `calendar` rule in `rundot/rewards.config.json`. The server decides whether today's claim is due, pays the currency, and keeps each player's progress, so the game has no save field and no day logic for claims. Because the server pays, the track can give premium currency. See the SDK docs' Rewards API (`rundot-developer-platform/api/REWARDS.md`).

## Files

| File | Copy to host? | Purpose |
|---|---|---|
| `dailyRewards.ts` | yes (e.g. `src/helpers/daily-rewards/`) | `createDailyRewards(config)`: reads the rule's status, claims, maps progress onto display defs |
| `dailyRewardsScreen.ts` | yes, if the host is a DOM game | reference popup UI: tiles, countdown, 1s ticker, badge helper |
| `dailyRewards.css` | yes, with the screen | tile grid + claim states, themed via CSS custom properties |
| `dailyRewards.html` | paste into host `index.html` | dialog/backdrop/grid/countdown markup snippet |
| `README.md` | no | this guide |

**Dependencies:** `shared/serverTime.ts` (copy it alongside; the templates import it as `'../../shared/serverTime'`; fix the `ADAPT:` import paths if the host layout differs). It drives the countdown only; the server decides every claim. No save system is needed. TypeScript; if the host game is plain JavaScript, strip the type annotations while copying.

## Quick integration

### 1. Declare the calendar

The currencies it pays go in `rundot/currencies.config.json` (see the SDK's Currency API). The track goes in `rundot/rewards.config.json`:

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

- `"missedDay": "continue"` is the forgiving track: a missed day never resets it.
- `"afterLastDay": "stop"` finishes it forever after the last day. Use `"repeat"` only for a looping calendar, and then don't derive permanent bonuses from it (the claimed count restarts).
- `{}` is a day that pays no currency, such as a permanent bonus the game derives itself (step 2, Patterns).
- Any currency can be paid, premium included. Upload prints the most each currency can pay one player.

### 2. Describe the track and create the system (new file, e.g. `src/dailyRewardsConfig.ts`)

`createDailyRewards` is generic over the reward-def type. The defs are for display only: one per day, in the order of `days`.

```ts
import { createDailyRewards, type RewardDef } from './helpers/daily-rewards/dailyRewards';
import { game } from './game';                    // ADAPT: however the host exposes shared state

// ADAPT: one display def per calendar day, matching `days` in
// rundot/rewards.config.json. The server pays from the config; these only
// drive the tiles. Derive types and amounts from the host's own economy
// (see "Derive from the host game").
export interface GameReward extends RewardDef {
    day: number;
    type: 'gems' | 'dmgBonus' | 'coinBonus';
    amount: number;
}

export const DAILY_REWARDS: GameReward[] = [
    { day: 1, type: 'gems', amount: 25 },
    { day: 2, type: 'gems', amount: 25 },
    { day: 3, type: 'dmgBonus', amount: 0.10, milestone: true },   // permanent; `{}` in days
    { day: 4, type: 'gems', amount: 25 },
    { day: 5, type: 'gems', amount: 25 },
    { day: 6, type: 'gems', amount: 25 },
    { day: 7, type: 'coinBonus', amount: 0.10, milestone: true },  // permanent; `{}` in days
];

export const dailyRewards = createDailyRewards({
    rewardId: 'login',                            // ADAPT: the calendar's reward id
    rewards: DAILY_REWARDS,
    // ADAPT: unlock gate. A light progression stat keeps day-1 players
    // focused on the core loop. Omit for always-unlocked.
    isUnlocked: () => (game.save.stats.gamesPlayed || 0) >= 4,
    // ADAPT: re-derive permanents whenever the server's claimed count changes.
    onClaimedChange: () => game.computeBonuses(),
    // ADAPT: copy, or omit the whole block to disable the reminder.
    notification: {
        title: 'Daily Reward Ready',
        body: 'Your next reward is waiting. Come back and claim it!',
    },
});
```

### 3. Boot wiring

```ts
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { refreshServerTime } from './helpers/shared/serverTime';
import { dailyRewards } from './dailyRewardsConfig';

await Promise.all([refreshServerTime(), dailyRewards.refresh()]);
game.computeBonuses();                            // ADAPT: onClaimedChange re-runs it when the count arrives

// Older app versions can't pay rewards: hide the menu entry while
// !dailyRewards.isAvailable().

// The reminder is stale noise if the player is already back with a claimable
// (or finished) calendar: clear it. Runs while the app is alive, never in
// onSleep/onQuit.
if (dailyRewards.canClaimNow() || dailyRewards.isComplete()) {
    void dailyRewards.cancelReminder();
}

// Re-read on resume, so a device that slept past midnight sees the rollover.
try {
    RundotGameAPI.lifecycles.onResume(() => {
        void Promise.all([refreshServerTime(), dailyRewards.refresh()]);
    });
} catch (e) { /* mock mode */ }
```

### 4. Popup wiring (DOM games)

Paste `dailyRewards.html` into `index.html`, include `dailyRewards.css`, then:

```ts
import { openDailyRewards, closeDailyRewards, dailyRewardsBadgeVisible }
    from './helpers/daily-rewards/dailyRewardsScreen';

const dialogEl = document.getElementById('daily-rewards-dialog');

// ADAPT: the host's menu button for daily rewards. Hide it while
// !dailyRewards.isAvailable() || !dailyRewards.isUnlocked().
btnDailyRewards.addEventListener('click', async () => {
    // Re-read on EVERY open, not just boot.
    await Promise.all([refreshServerTime(), dailyRewards.refresh()]);
    openDailyRewards(dialogEl, dailyRewards, {
        onClaim: runClaimPipeline,               // step 5
        onClaimFailed: showClaimFailed,          // step 5
        renderTileContent(tile, def) {
            // ADAPT: reward-type-specific icon + amount markup. Default (omit
            // this) renders def.label or '+'+def.amount as plain text.
            const amt = document.createElement('div');
            amt.className = 'day-amt';
            amt.textContent = def.type === 'gems' ? '+' + def.amount
                : '+' + Math.round(def.amount * 100) + '%';
            tile.appendChild(amt);
        },
    });
});

document.getElementById('daily-close')
    .addEventListener('click', () => closeDailyRewards(dialogEl));
```

`closeDailyRewards` also stops the 1s countdown ticker. Make sure every path that hides the dialog goes through it.

### 5. The claim pipeline

The tile tap calls `claimNext()`, which asks the server to pay and re-reads the status. The server has already paid the currency and fired `currency.onBalanceChanged`. Everything else is the host's job:

```ts
import type { RewardClaimResult } from '@series-inc/rundot-game-sdk';

function runClaimPipeline(def: GameReward, index: number, result: RewardClaimResult): void {
    updateMenuBadge();                // ADAPT: refresh the menu badge
    // ADAPT: toast what the server paid, not what the def says.
    const gems = result.granted.gems;
    showToast(gems ? '+' + gems + ' gems' : '+' + Math.round(def.amount * 100) + '% forever!');
    void dailyRewards.scheduleReminder();  // tomorrow's nudge (no-op if not configured)
}

function showClaimFailed(code: string): void {
    // ADAPT: `currency_max_balance` means the player must spend first.
    // Other codes (already claimed, rate limited, offline): the tiles
    // re-render from the server; a quiet "try again" is enough.
    if (code === 'currency_max_balance') showToast('Spend some gems first!');
}
```

There is nothing to persist: the server keeps the progress.

### 6. Menu badge

Wherever the host refreshes its menu (boot, screen changes, after claims):

```ts
badgeEl.classList.toggle('hidden', !dailyRewardsBadgeVisible(dailyRewards));
```

## Config reference

| Key | Required | Purpose |
|---|---|---|
| `rewardId` | yes | the calendar rule's reward id in `rundot/rewards.config.json` |
| `rewards` | yes | display defs, one per calendar day, in the order of `days`. Only array positions and the optional `milestone: true` flag (UI: full-width tile) are read by the template |
| `isUnlocked` | no | `() => boolean` feature gate; default always unlocked |
| `onClaimedChange` | no | `() => void`, run when the claimed count changes (a `refresh()` or a claim); pass the bonus recompute |
| `notification` | no | `{title, body, id?}` enables `scheduleReminder()`; `id` defaults to `'daily_reward'` |

Factory API: `rewards`, `refresh()`, `isAvailable()`, `isUnlocked()`, `isComplete()`, `canClaimNow()`, `nextIndex()`, `claimNext()` (async; resolves `{ def, index, result }` or null), `lastClaimError()`, `forEachClaimed(fn)`, `msUntilNextClaim()`, `scheduleReminder()`, `cancelReminder()`, all documented in `dailyRewards.ts` JSDoc. Exported types: `DailyRewardsConfig`, `DailyRewards`, `DailyRewardClaim`, `RewardDef`. Apart from `refresh()` and `claimNext()`, the API is pure reads of the last status (no DOM), so any UI can consume it.

## Patterns

### Permanent bonuses: re-derive, don't store

Milestone rewards like "+10% damage forever" are **not** stored as flags when claimed. Their day in `days` is `{}`; the game's bonus recompute derives them from the server's claimed count every time:

```ts
function computeBonuses(game: Game): void {   // Game = the host's own state type
    let dmgMult = 1, coinGainMult = 1;
    dailyRewards.forEachClaimed((def) => {
        if (def.type === 'dmgBonus')  dmgMult      += def.amount;
        if (def.type === 'coinBonus') coinGainMult += def.amount;
    });
    // ... fold in the game's other bonus sources, assign to live stats
}
```

Why: the server's progress stays the single source of truth, nothing in the save can drift from it, and rebalancing a milestone's amount applies to every player on next boot. Pass the recompute as `onClaimedChange`: it runs whenever the claimed count changes, so a boot read that failed catches up on the next `refresh()` (resume, popup open). `forEachClaimed` sees nothing until a `refresh()` has landed. This needs `"afterLastDay": "stop"`: a `repeat` calendar's claimed count starts over.

### Testing the whole track in seconds

In local dev (mock mode) the SDK runs the same calendar from `rundot/rewards.config.json`, and mock time can be moved forward:

```ts
const DAY_MS = 24 * 60 * 60 * 1000;
RundotGameAPI.rewards.advanceTime?.(DAY_MS);   // mock only; absent on real hosts
await dailyRewards.refresh();
```

Claim, advance a day, refresh, and repeat to play the whole track. Mock progress lives in memory and resets on reload. The countdown reads the real clock, so after `advanceTime` it is off by the time advanced; it is display only.

### Unlock gating

Gate the whole feature behind a light progression stat via `isUnlocked` (for example, `gamesPlayed >= 4`) so first-session players see the core loop before the metagame. Hide the menu entry while locked; the engine refuses claims while locked (`canClaimNow()` is false), so a stray UI path can't claim early. The gate is client-side; the server pays any claim the rule allows.

## Derive from the host game (do not ask the user)

| Decision | How to derive it |
|---|---|
| Reward types & amounts | use the host's **existing** currencies and bonus systems: grep for currency declarations in `rundot/currencies.config.json` and what gameplay awards per session. Pick modest amounts consistent with that economy (for example, ~25 gems/day when a game session awards a comparable amount, or milestones worth +10% on an existing multiplier). A premium currency is fine. Don't invent new currencies or bonus types for this system |
| Track length & milestones | 7 slots with milestones mid-track and at the end is the shipped shape; keep it unless the host's economy suggests otherwise. Mark the big ones `milestone: true` |
| Where the state lives | on the server. Nothing goes in the save |
| Where to wire boot | the host's boot path; add `refreshServerTime()` and `dailyRewards.refresh()` there and on its resume/awake hook |
| Unlock stat | an existing progression counter (games played, level reached). If the host tracks nothing suitable, default to always-unlocked rather than adding a stat just for this |
| Menu badge | if the host has a menu/nav with badge affordances, drive one from `dailyRewardsBadgeVisible()`; if not, skip it. Don't build a menu system for a badge |
| Notification copy | match the game's voice (title/body in step 2); omit the block if the game sends no notifications |

## SDK notes & anti-cheat

- **The server decides.** Each claim is checked against the player's server-side progress and the server clock, so editing the save or winding the device clock pays nothing extra. The upload output states the most the calendar can pay one player.
- **Accounting days.** A "day" is the player's local date. The server keeps one time zone per player and accepts a change at most once every 7 days, and a player's days never go backwards, so shifting the device time zone gains at most a day or two, ever.
- **`rewards_unavailable`.** Older RUN app versions can't pay rewards: `refresh()` then leaves `isAvailable()` false for the session. Hide the feature; don't fall back to `currency.grant`.
- **Claim errors** pay nothing and leave the day open; `lastClaimError()` has the code. `currency_max_balance` means the player is at the currency's `maxBalance` and must spend below it first.
- **Moving an existing calendar onto the server.** Server progress starts empty, so every player starts the track again and the server pays its currency from day 1. Use a new reward id and remove the old payout in the same release. Keep the old claimed-count save field, stop writing it, and pass it as `legacyClaimedCount: () => save.dailyRewards?.claimed ?? 0` (ADAPT the path), so permanent bonuses a player already earned stay applied: `forEachClaimed()` covers at least that many slots.
- **Notifications:** cancel-first dedupe on one custom id (`daily_reward`), cancel at boot when the player is already back with a claimable/finished calendar, and schedule only while the app is alive: **never from `onSleep`/`onQuit`** (a hard close kills the RPC mid-flight). Every notification call is try/catch'd; in mock mode they silently no-op.
- **Never `|0` an epoch-ms timestamp.** Bitwise ops truncate to 32 bits and epoch ms (~1.75e12) overflows int32 into garbage.

## UI adaptation

The reference UI (`dailyRewardsScreen.ts` + `.css` + `.html`) is plain DOM. For a React/canvas/framework host, treat it as the spec and consume the state API directly:

- **Tiles:** for each `sys.rewards[i]`: `claimed` when `i < claimedCount` (`claimedCount = nextIndex() === -1 ? rewards.length : nextIndex()`), `claimable` when `i === claimedCount && canClaimNow()` (at most one tile, the only interactive one: `role="button"`, keyboard-activatable), else `locked`. Render `milestone` defs bigger/full-width.
- **Countdown row:** three states: `isComplete()` → celebration copy; `canClaimNow()` → "tap to claim" CTA; else "Next reward in " + `formatCountdown(msUntilNextClaim())`.
- **Ticker:** re-check once per second while visible; only rebuild the tile tree when `canClaimNow()` *changes* (rebuilding every tick invalidates the claimable tile mid-tap; in React, keying tiles by index and memoizing on `[claimedCount, canClaim]` gets this for free). Always stop the ticker when the view closes.
- **Claim:** `await claimNext()`; ignore taps while one is in flight. On a result, run the host pipeline (step 5) and refresh; on null, read `lastClaimError()`.
- **Badge:** `canClaimNow()`.

## Verification checklist

1. Fresh player: feature locked until the unlock condition; menu entry hidden, `canClaimNow()` false.
2. Unlock, open the popup: tile 1 pulses (and is the **only** focusable tile), countdown row shows the CTA copy, menu badge visible.
3. Claim: the server pays once (`currency.getBalance` moves), tile flips to claimed, countdown switches to "Next reward in …", badge clears, the state survives a reload (mock mode: until the reload resets mock progress), reminder scheduled.
4. Same-day re-open: nothing claimable; countdown ticks down 1s at a time without the tiles re-rendering (click-hold a tile: it must not vanish under the pointer). Double-tapping a claimable tile pays once.
5. With `RundotGameAPI.rewards.advanceTime?.(DAY_MS)` and `refresh()`, run the **entire track**: each day flips the popup to claimable, milestones apply, permanents re-derive, and the final claim lands the complete state ("All rewards claimed", no badge, `scheduleReminder()` no-ops).
6. Skip days (advance 3 days without claiming): the next claim is still the next unclaimed slot; progress never resets.
7. Wind the device clock forward a day while the app is running: nothing new is claimable (the server decides).
8. Boot with a claimable reward after a claim scheduled a reminder: the reminder is cancelled.
9. On a host without rewards (`rewards.list()` rejects with `rewards_unavailable`), the menu entry is hidden and nothing throws.
