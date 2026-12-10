# Reading the load and tutorial funnel

`scripts/funnel_drops.mjs` prints the numbers. This file is how to judge them and what to do next.

## What a big drop looks like

From shipped games, per step, players kept from the step before:

| Step kind | Healthy | Look at it | Mega mistake |
|---|---|---|---|
| Load: `load_started` to `load_finished` | 95%+ | under 93% | under 85% |
| `load_finished` to `first_tap` | 93%+ | under 93% | under 85% |
| First tutorial step (first thing done by hand) | 90%+ | under 88% | under 75% (Game D: 73%, 16 of 59 never did it) |
| Each later guided step | 92-99% | under 88% | under 75% |
| First goal after the tutorial | 80%+ | under 75% | under 65% (Game E: 60% reached the second dump) |
| Whole tutorial, start to done | 70-80% | under 65% | under 50% (Game A first track: 52-54%) |

Load time: median load time (a duration field on `load_finished`) under 3 s is fine; over 5 s on Android is a problem on its own.

These are not laws. A drop of 10 points at one step is worth more attention than 3 points at five steps, because one cause explains it.

## Order of suspicion

When a step is red, check causes in this order. The early ones are cheap and common.

1. **Is the number real?** Step 1 fires on every launch (G2). The step fires on a claim, not the act (G3). The step can be skipped. The list changed between builds (G4). Under 30 players (G7). Web and app blended (G5).
2. **Is the game broken there?** `error_signatures_7d`, `crash_sessions_7d`. Play the step with real taps on a new save at phone size.
3. **Is it slow there?** Frame rate by player for those who stopped at this step, load time before it. Game B's "tutorial" loss was frame rate: half of the players who left before the first goal were under 33 fps.
4. **Can the player see what to do?** One instruction, a highlight on the target, the target on screen, the label matches (F1, F2). Look at a screenshot of that step at 360 px wide.
5. **Does the step wait?** A timer, income, or a price the player cannot pay (F3, F5).
6. **Is something in the way?** A popup, toast, ad or prompt over the step (F7, F8).

Then state the finding as: step, players before and after, the cause you confirmed (or "cause not confirmed"), and the fix.

## Reports any game owner can pull

```
rundot analytics queries                                   # the full list
rundot analytics export funnel_steps_30d --game-id <id> --output f.csv          # players per step, platform, build
rundot analytics export funnel_steps_30d --game-id <id> --format json           # ordered transitions in one session
rundot analytics export top_custom_events_30d --game-id <id>                    # players per event name
rundot analytics export custom_event_metrics_30d --game-id <id>                 # percentiles of numeric fields (boot ms, fps)
rundot analytics export error_signatures_7d --game-id <id>
rundot analytics export crash_device_environment_30d --game-id <id>             # crashes by device memory
rundot analytics export session_end_summary_30d --game-id <id>                  # where sessions end
rundot analytics export retention_by_platform_30d --game-id <id>
rundot analytics export experiment_exposures_30d --game-id <id>                 # is each test splitting as set?
```

Limits to know:
- `funnel_steps_30d` is empty unless the game calls `trackFunnelStep`.
- `custom_event_metrics_30d` lists only numeric fields, and only p50 and up. An event with no numeric field is not in it. It cannot show the slow tail of frame rate.
- CSV funnel rows are per build. Summed over builds a player on two builds counts twice; use `--version` for one build.
- The JSON transitions count the next step in the same host session only. Good for steps seconds apart; wrong for steps a day apart.
- Data includes the owner's own play. With under 50 players your own test sessions move the numbers.

## What these reports cannot answer

Per experiment arm, `experiment_variant_kpis_30d` gives players, D1 and session length, but not the funnel.


They cannot join a player's frame rate to the step where that player stopped, or split a funnel by ad campaign. Add the fields to the step events themselves instead (for example send `fps` and `device_gb` on each tutorial step event); then `custom_event_metrics_30d` shows the percentiles per step event.

## When there is no data yet

A new game has no funnel. Do the static scan, the boot check and a driven tutorial test, add the telemetry, ship, and read after the first 100 players per platform. Say in the report that the funnel part was not possible and why.
