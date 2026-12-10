---
name: rundot-analytics
description: >-
  Instrument a RUN.game title with telemetry, funnels, crash/error capture, and
  A/B experiment exposure through the RUN SDK analytics API. Use when adding or
  auditing analytics, tracking events, building conversion funnels (login, FTUE,
  purchase), capturing crashes/errors, wiring experiments/feature flags, or when
  the user mentions analytics, telemetry, events, tracking, funnels, or metrics.
---

# RUN.game Analytics & Telemetry

Give a RUN game the telemetry it needs to be understood and improved: what players do, where they drop off, what breaks, and which experiment variants win. This skill enforces a **standard event taxonomy** and ships a **ready-to-paste wrapper** so data is consistent and queryable across every title.

**Tell the creator up front: this is ~15 minutes of work, not a project.** The wrapper is drop-in, the calls are one-liners at moments the code already knows about (level start, first tap, run finished), and there's nothing to design. Never present instrumentation as a half-day or a big lift — creators defer "big" tasks, and deferring this one blinds every later decision. Small caveat, honestly stated: a *fully* granular FTUE funnel on a complex game can take longer, but the required coverage below is minutes.

## Coaching approach — ask, teach, reveal blind spots

Don't just wire up events silently. Use this as a chance to teach the creator *what to measure and why*, and to surface questions they haven't thought to ask. Instrumentation only pays off if they know what decisions the data will drive.

Ask as you go (a couple at a time, not all at once):

- What's the one question about your players you most wish you could answer right now?
- What does a "good" session look like to you — and how would you know if it happened?
- Where do you *think* players drop off? (Then: the funnel will tell us if you're right.)
- If the game crashed for 10% of players, would you currently know? How?
- When you change something, how will you tell if it made the game better or worse?

Teach the why: events are worthless unless someone reads them and acts. A crash you can't see is churn you can't explain. A funnel is how you find the exact beat that's losing players instead of guessing. Name the blind spot most first-timers miss — *they ship with no crash capture and no FTUE funnel, then wonder why D1 is low with no way to investigate.*

## Step 0 — Check what already exists first

Many RUN templates ship basic analytics. Do NOT duplicate them. Before writing anything:

1. Look for an `src/analytics/` folder or any `recordCustomEvent` / `trackFunnelStep` calls.
2. If present, **audit** it against the [coverage checklist](#required-coverage) and fill gaps. Keep the existing wrapper/naming conventions.
3. If absent, drop in [`analytics.ts`](analytics.ts) and wire the required coverage.

## The RUN analytics primitives

```typescript
import RundotGameAPI from '@series-inc/rundot-game-sdk/api'

// Structured, queryable telemetry (fire-and-forget — never rejects fatally, but swallow anyway)
RundotGameAPI.analytics.recordCustomEvent('level_complete', { level: 5, score: 1200 })
RundotGameAPI.analytics.trackFunnelStep(2, 'tutorial_movement', 'ftue', 1)

// Debug/support logs — flat STRINGS, NOT queryable fields
RundotGameAPI.log('scene ready', { level: 1 })
RundotGameAPI.error('asset failed', err)

// Experiment/flag resolution (see event-catalog.md) — exposure auto-recorded
const { values } = await RundotGameAPI.liveops.getConfigAsync()
```

**The one rule that matters most:** `log`/`error` produce flattened strings for humans debugging; `recordCustomEvent` produces structured fields you can filter and aggregate in dashboards. For anything you want to **query** (including crashes), use `recordCustomEvent`. For a crash you also want visible in mobile support logs, fire **both**.

Custom events only surface in *dashboards* after the RUN Operators team is told the event name exists — note this to the user when defining new events. The **CLI needs no such step**: `rundot analytics export custom_event_metrics_30d` returns a unique-player count for each event, platform, and build. Use one value per group. It also returns p50/p75/p90/p95/p99 for numeric parameters. Rows with `row_kind=event` report event occurrences. Rows with `row_kind=parameter` report numeric samples and appear first. Two rules make a param readable: send it **flat and numeric** (`load_ms: 200`, never `timings: { load_ms: 200 }` — a nested object cannot be measured), and expect the export to be **capped** (top 25 events, 20 params each, 10 most recent versions; `rundot analytics queries` prints the current caps). That is why numeric payload values (`load_ms`, `retry_count`, `score`) are worth sending — a string param can be counted, but only a numeric one can be measured.

## Required coverage

Every title should be emitting these. Audit for each; add what's missing.

```
- [ ] session_start           — once per session (app opened / became playable)
- [ ] session_end             — onSleep/onPause/onQuit, exact keys screen / trigger / duration_seconds
- [ ] tutorial_complete       — exact name, once per player, when the first loop is learned
- [ ] login / auth funnel     — funnel 'auth', if the game has any gated entry
- [ ] ftue funnel             — funnel 'ftue', granular + linear + once-ever (see FTUE below)
- [ ] core gameplay actions   — level_start / level_complete / level_failed, key verbs
- [ ] progression milestones  — first_win, level unlocks, big-number thresholds
- [ ] monetization events     — ad_offer_shown/ad_shown/ad_reward, purchase funnel + purchase_complete + purchase_failed with a readable reason
- [ ] error_occurred          — try/catch failures + window error + unhandledrejection
- [ ] experiment exposure     — auto-recorded by liveops.getConfigAsync (see Experiments)
```

Full names, payload fields, and funnel step tables are in [event-catalog.md](event-catalog.md). Use it as the source of truth so games stay comparable.

## Naming rules (non-negotiable)

- Event and funnel names are **stable `snake_case`** (`boss_defeated`, never `Event1` or `bossDefeated`). Renaming later breaks historical queries.
- Payload keys are `snake_case`. Send IDs, not blobs (`level_id: 'w3_l2'`, not the whole level object).
- Funnel **step numbers are fixed** once shipped. `funnelOrder` positions a funnel in the overall journey (auth=0, ftue=1, purchase=2…) and must be consistent across all steps of that funnel.

## Instrumentation patterns

Use the helpers in [`analytics.ts`](analytics.ts) rather than calling the SDK ad hoc — it swallows fire-and-forget rejections and centralizes naming.

**Wrap the SDK once:**
```typescript
import { trackEvent, trackFunnel } from './analytics/analytics'

trackEvent('wave_cleared', { wave: 4, remaining_hp: 12 })
trackFunnel(3, 'checkout_started', 'purchase', 2, { item_id: 'gold_100' })
```

**Crashes & errors — install once at startup, and wrap risky calls:**
```typescript
import { installErrorCapture, trackError } from './analytics/analytics'

installErrorCapture() // window 'error' + 'unhandledrejection' → error_occurred

try {
  await pack.loadMesh('boss')
} catch (err) {
  trackError('load_boss_mesh', err) // logs via error() AND records error_occurred
}
```

**The boot triad — the first three events of every game:** before anything else, fire `load_started` (the literal first call the game makes), `load_finished`, and `first_tap` (first player input). These should land within seconds of each other for every session. Their value is diagnostic: if something is broken at load — a crash, an asset stall, a platform regression — the gap between these steps is the only place you'll see it. A game whose sessions suddenly shorten to a few seconds with no boot triad is un-diagnosable; with it, you can tell "never loaded" from "loaded and bounced" in one export.

**A funnel must be registered, and boot-only doesn't count:** raw events firing is not the same as a funnel existing — steps only show up as a funnel when they're wired through `trackFunnelStep` with a shared funnel name and fixed step numbers. Two common failure modes to audit for:
- **Events without a funnel:** `ftue_*` / `first_*` / `run_*` events fire as `recordCustomEvent` but no funnel is defined over them. The fix is cheap — register funnel steps over events that already exist; no new instrumentation needed. This single change unblocks diagnosis.
- **Boot-only funnel:** a funnel whose only step is `game_loaded`. It can prove 100% of sessions loaded and nothing else — no first action, no first completion, no drop-off. Every funnel needs **≥3 steps** minimum: loaded → first action → first completion (e.g. `game_loaded → run_started → run_finished`).

**FTUE / login funnels — granular, linear, once-ever:** the FTUE funnel is the most important funnel in a new game. Instrument it so it reads as a clean funnel:

- **Granular:** every discrete beat is its own step — each tutorial text shown AND dismissed, first enemy spawns AND dies, first reward, first tap. Do not collapse "the tutorial" into one step. Expect 15–40+ steps, not a handful.
- **Linear:** fixed order, numbered sequentially, no branches. Step N+1 only after step N.
- **Once-ever:** each step fires the first time it happens and never again, or reinstalls/replays pollute the funnel.

Use `trackFunnelStepOnce`, which persists marks in `RundotGameAPI.appStorage` (per-player, server-backed; `localStorage` is not available in the game iframe). Correct instrumentation yields **monotonically decreasing** step counts.
```typescript
import { trackFunnelStepOnce } from './analytics/analytics'

trackFunnelStepOnce(1, 'ftue_load_complete', 'ftue', 'ftue_load', 1)
trackFunnelStepOnce(2, 'ftue_tutorial_01_shown', 'ftue', 'ftue_tut01_shown', 1)
trackFunnelStepOnce(3, 'ftue_tutorial_01_dismissed', 'ftue', 'ftue_tut01_dismissed', 1)
trackFunnelStepOnce(4, 'ftue_first_enemy_spawned', 'ftue', 'ftue_enemy_spawn', 1)
trackFunnelStepOnce(5, 'ftue_first_enemy_defeated', 'ftue', 'ftue_enemy_dead', 1)
```

**Flush on background:** batch nothing critical mid-frame; lifecycle hooks are the safe flush point.
```typescript
const endSession = (trigger: 'sleep' | 'pause' | 'quit') =>
  trackEvent('session_end', {
    screen: currentScreen,
    trigger,
    duration_seconds: Math.round((Date.now() - sessionStartedAt) / 1000),
  })
RundotGameAPI.lifecycles.onSleep(() => endSession('sleep'))
RundotGameAPI.lifecycles.onPause(() => endSession('pause')) // older RUN versions never send onSleep
RundotGameAPI.lifecycles.onQuit(() => endSession('quit'))
```

**RUN standard events use exact names.** `tutorial_complete` (once per player, when the first loop is learned) and `session_end` with exactly `screen`, `trigger` and `duration_seconds`. RUN reads both by name, so `tutorial_completed` or a payload-less `session_end` is the same as not sending them. See the standard-events table in [event-catalog.md](event-catalog.md#run-standard-events--exact-names-no-variants).

## Experiments & feature flags

Creator A/B tests run on **LiveOps**: `liveops.getConfigAsync()` resolves config values with deterministic experiment `assignments`, and the platform records `liveops_experiment_exposure` **automatically** when an assignment resolves — never fire your own exposure event.
```typescript
const { values, assignments } = await RundotGameAPI.liveops.getConfigAsync()
// `values` already includes assigned variant values; exposure is auto-recorded.
```
(`RundotGameAPI.getExperiment` is deprecated, platform-managed-only — don't wire it into new games.)

`getFeatureFlag` / `getFeatureGate` return plain booleans — build a fallback for when a flag is rolled off. Details and the exposure event schema are in [event-catalog.md](event-catalog.md).

## Read analytics reports

Use the catalog to select a named measure. Use the report's source, population,
UTC dates, platform basis, units and availability when you describe a result.

```bash
rundot analytics queries --json
rundot analytics overview --game-id <id> --output overview.html
rundot analytics export daily_activity_30d --game-id <id> --format json
rundot analytics export funnel_steps_30d --game-id <id> --format json
rundot analytics export dashboard_summary --game-id <id>
rundot analytics export funnel_steps_30d --game-id <id> --since 2026-11-13 --until 2026-11-20
rundot analytics export retention_by_platform_rollup_v1 --game-id <id>
rundot analytics export campaign_retention_30d --game-id <id>
```

Use version 2 for platform-level activity and ordered funnel conversion.
Show platform groups where the source can assign them. Keep unknown platform
visible. Use the provided all-platform unique count. A player can count once
in each platform group and once in the overall count.

The overview uses the same version 2 daily activity as the JSON export. It
excludes confirmed crawler hosts and players, and it excludes the owner.
Each recorded game session id counts once. Resumed starts have their own ids. Session duration covers that recorded segment. Version 1 activity can include crawlers. In version 2, an unavailable value
has a reason. A measured zero remains zero.

Choose the retention export by question.

| Question | Export | Numerator and denominator |
|---|---|---|
| What does the dashboard show? | `dashboard_summary` version 1, owner only | Use `retained_players` and `cohort_players` with the published fraction, `since_day` and `through_day`. |
| Did people return to this game? | `retention_by_platform_rollup_v1` | Use `retained_players` and `cohort_players` with the published `rate_pct` and the same horizon's cohort dates. |
| What did the legacy live scan show? | `retention_by_platform_30d` version 1 | Use `retained_dN` and `dN_cohort_players` with `dN_rate_pct` and the same horizon's cohort dates. |
| Did players in this campaign return to the game? | `campaign_retention_30d` version 1 | Use `retained_d1` and `cohort_players` with `d1_rate_pct`, `d1_cohort_since_day` and `d1_cohort_through_day`. |

Follow the catalog's cohort and return rule. A game return, a return to RUN,
and a paid campaign game return describe different measures. Report the named
rate and its sample size. Report unavailable when the selected export does
not provide a usable rate. Ask for the intended cohort or return when the
question leaves it unclear.

Each account can make 30 `rundot analytics export` requests per 60-second window across its games.
`rundot analytics queries` has a separate limit of 10 requests per 60-second window.
Run exports in sequence. If HTTP 429 includes `Retry after N seconds.`, wait that long and
run the failed command again. If the CLI shows no delay, stop the batch and try again later.

Version 1 funnel rows report counts and conversion by platform and game build. Check each group for a drop. Use the date support column in `rundot analytics queries`. Dates are UTC and the end date is exclusive. An explicit range can span up to 90 days. Omit both flags for the usual window.

For `crash_sessions_7d`, `error_breakdown_7d`, `error_signatures_7d`, and `platform_job_health_7d`, the start date must be on or after the current UTC date minus seven days. This limit also applies to the start date calculated from `--until` alone. The API returns HTTP 400 if the start date is too early.

Version 1 of `funnel_steps_30d` exports `funnel_name`, `step_number`, `step_name`, `event_count`, `unique_sessions`, `unique_players`, `previous_step_sessions`, `step_conversion_pct`, `platform`, and `game_version`.
Each observed step name has its own row. The conversion denominator counts distinct sessions across all names at the previous step number in the same group.

**Choose the source before comparing values.** `dashboard_summary` adds one
published query to the 24 existing diagnostic queries. It uses the same summary
service as the dashboard. It supports games. An editor's legacy export access
does not grant access to it. Missing and unowned content return HTTP 404.
The audience row uses the published distinct-player window. Do not sum daily
unique players to reproduce that value.

The published CSV has this fixed 21-column header:

```csv
content_id,metric,definition_version,period,value,unit,availability,reason,population,since_day,through_day,horizon_days,retained_players,cohort_players,source,read_at,assessment_purpose,assessment_state,target_pct,source_observed_at,source_observation_reason
```

Metrics include `audience.players`, `activity.daily_players`, `retention.dN`,
and `tile.KEY`. `source=published-rollups` identifies published data.
`read_at` is the request read time. Measured retention rows and D1/D3 tiles
include the oldest contributing rollup write time with
`source_observation_reason=oldest-rollup-computed-at`. It is a rollup timestamp.
The underlying warehouse revision is unknown. Audience, activity, and older
rollups without the timestamp use `source_observation_reason=not-recorded`. Dates are inclusive UTC days. Each
retention row carries its horizon, numerator, denominator, and dates. Unavailable values
are empty cells with a reason, such as `not-covered`, `not-computed`, or
`empty-cohort`. A measured zero remains zero. Tile assessment fields describe
creator-program eligibility. No historical read-as-of option is added.

**Five warehouse exports exclude the game owner:** `daily_activity_30d`,
`platform_mix_30d`, `version_mix_30d`, `retention_by_platform_30d`, and
`campaign_retention_30d`. The check matches profile and raw user IDs before
aggregation. Anonymous sessions and eligible collaborators remain. The three
activity queries use the last 30 closed UTC days.

Use `retention_by_platform_rollup_v1` for the dashboard basis. It returns one
row per cohort platform and horizon. The all-platform row includes every
platform. `other` is the measured residual outside the supported platform
list. Missing historical platform counts are unavailable. The method is first
seen in a 90-day game-session scan with the owner excluded, and a same-game
return on exact UTC day N on any platform.

The independent live diagnostic `retention_by_platform_30d` gives D1, D7, and
D30 separate denominators:
`d1_cohort_players`, `d7_cohort_players`, and `d30_cohort_players`. Pair these
with `retained_dN`, `dN_rate_pct`, `dN_cohort_since_day`, and
`dN_cohort_through_day`. Each horizon uses the configured closed-cohort span.
D30 no longer has an independent 14-day default. Deprecated `cohort_players`
retains the old shared D1/D7 clock window. Its dates are
`legacy_cohort_since_day` and `legacy_cohort_through_day`.

`campaign_retention_30d` retains `campaign_name`, `cohort_players`,
`retained_d1`, `d1_rate_pct`, `min_cohort_day`, `max_cohort_day`, and
`below_floor`. It adds `attribution_status` and explicit D1 window dates.
Matching includes normalized document names, mobile leg names, and provider
IDs. Only global first acquisition qualifies. The game cohort starts on the
first game day on or after flight. D1 is a return on the next UTC day.
Status `ok` permits counts. `join-key-collision`, `no-flight-date`, and
`window-truncated` leave counts, rates, and `below_floor` unavailable.
An available cohort below 100 players has `below_floor=true`.

The version 1 CSVs for these five warehouse queries include `measurement_source=live-warehouse`,
`warehouse_observed_at`, `rollup_coverage_through_day`, and
`rollup_coverage_scope=legacy-d1-d7-curve`. `warehouse_observed_at` records
the request's observation time. The activity queries also include
`activity_since_day` and `activity_through_day`; their rollup stamp is null.
Retention queries read the nullable legacy curve stamp. This stamp covers the
legacy curve only. It does not prove per-horizon
publication. Reader dates can use a clock fallback. A live query can differ from
a published dashboard value with the same dates.

**Units:** published summary rates are fractions (`0.25` = 25%). Warehouse
`*_pct` rates and `target_pct` use percentage points (`25` = 25%). Campaign
API and marketing CSV rates are fractions. ROAS is a revenue/spend ratio.
Compare the source, population, dates, observation time, coverage, and units.
Do not divide lifetime marketing spend by a windowed `retained_d1` count and
call it cost per retained player. That calculation requires aligned campaign
spend, population, and dates.

**How to read it:**
- **Know which build was live.** Exports are a time window, not a live snapshot of today's code. Cross-check campaign dates, last `rundot deploy`, and the creator profile check-in log. The step counts that matter for a diagnosis are from sessions on the build *after* the fix — until then, you're mostly looking at the old broken experience.
- **Fixes lag in the data.** If a funnel or retention fix shipped recently, assume metrics are stale until fresh traffic accumulates (~50 sessions on the changed funnel is a reasonable re-check threshold; retention needs longer). Don't recommend pivots or scale-up off pre-fix numbers alone.
- Filter rows where `funnel_name` is `ftue` (or `onboarding` if the game uses a separate granular funnel).
- Use version 2 `previous_step_sessions`, `converted_sessions` and
  `step_conversion_pct` from the same funnel transition and platform.
- Check the step names and build window before judging a drop.
- Version 1 divides adjacent step counts. Describe those values as count ratios.
  They can exceed 100% when the step populations differ.
- Use `retention_by_platform_rollup_v1` to check published D1 by cohort platform.

Summarize the transition, platform, sample size and largest measured drop.
Route product fixes to `rundot-ftue-onboarding` and instrumentation fixes here.

## After deploying instrumentation — verify events actually arrive

Shipping the code is not the finish line; events only exist once a real session on the **live public build** fires them. A depressingly common failure chain: the agent claims it deployed → it actually deployed privately (or not at all) → nobody plays the new build → the new steps never appear → the creator waits days for data that will never come. Close the loop the same day:

1. **Confirm the deploy is public** — check the live game page, not the deploy log or the agent's word.
2. **Play one session on the live build yourself** so every new event and funnel step fires at least once.
3. Check event delivery for the test session. When the UTC day of warehouse receipt closes, export
   `rundot analytics export funnel_steps_30d --game-id <id> --format json`
   and confirm the new steps appear.

## Audit workflow

When asked to review a game's analytics:

```
- [ ] Export funnel_steps_30d with --format json and retention_by_platform_rollup_v1 as CSV
- [ ] Note which build/deploy was live when the bulk of that data was collected; flag if a fix shipped after that window
- [ ] Locate existing analytics wrapper / raw SDK calls
- [ ] Map current events against event-catalog.md; list gaps
- [ ] Flag non-snake_case, unstable, or blob-payload events
- [ ] Verify the FTUE funnel is granular, linear, and recorded once per player
- [ ] Check each measured transition against its own earlier-step session count
- [ ] Confirm error_occurred covers try/catch + window + unhandledrejection
- [ ] Confirm experiments read via liveops.getConfigAsync (exposure is auto-recorded)
- [ ] Confirm session_start + lifecycle flush exist
- [ ] Report findings; apply fixes reusing the existing wrapper
```

## Anti-patterns

- ❌ Reading funnel_steps_30d without checking whether a recent fix has had time to accumulate new sessions — old exports describe the old build.
- ❌ Putting queryable data only in `log()` strings — it can't be aggregated. Use `recordCustomEvent`.
- ❌ Renaming/renumbering events or funnel steps after launch — breaks trend data.
- ❌ Firing FTUE/login funnel steps on every play — inflates the funnel; dedup once-ever.
- ❌ Collapsing the FTUE into a few coarse steps — you lose the ability to see *which* beat loses players. Instrument every beat.
- ❌ A boot-only funnel (single `game_loaded` step) — it can only prove the app loaded. Minimum 3 steps: loaded → first action → first completion.
- ❌ Firing rich raw events but never registering a funnel over them — the data exists but drop-off is invisible. Register funnels over events that already fire before adding new instrumentation.
- ❌ Declaring instrumentation "done" at deploy time without playing a live session and confirming the new steps appear in an export — private/failed deploys fire nothing, and agents sometimes report deploys that didn't happen.
- ❌ Awaiting analytics in the game loop or `.catch()`-ing manually everywhere — use the swallowing wrapper.
- ❌ Sending whole objects as payloads — send IDs and scalars.
- ❌ A near-miss standard name (`tutorial_completed`, `tutorialComplete`) or a `session_end` without `screen`, `trigger`, `duration_seconds` — RUN can't see it.
- ❌ Logging only successes — a purchase failure without a reason, or a run that ended with no event, hides exactly where players are lost.
- ❌ Numeric codes in payloads (`reason_code: 2`) — use readable strings.
- ❌ Reading an experiment without recording exposure — you can't measure impact.

## Resources

- [event-catalog.md](event-catalog.md) — standard event names, payloads, and funnel step tables.
- [analytics.ts](analytics.ts) — drop-in wrapper (`trackEvent`, `trackFunnel`, `trackFunnelStepOnce`, `trackError`, `installErrorCapture`).
- `rundot-marketing-social` — once instrumented, always run `rundot socials prepare` to drive free sessions and populate the funnels you're measuring.
