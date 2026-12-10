---
name: rundot-game-checkup
description: Pre-release health check for a RUN game. Scans the project for known mistakes, boots the build at phone size, and reads the load and tutorial funnel to find where new players leave. Use before a deploy or public release, or when asked why players quit early, why D1 or tutorial completion is low, to check a game, or whether it is ready to ship.
---

# RUN game checkup

A new game on RUN loses most of its players in the first two minutes, and nearly always for a reason that was already hit once on another game. This skill is the list of those reasons and three scripts that look for them. It was built from five shipped RUN games.

It answers three questions, in this order:

1. **Is the project set up so it cannot fail in a known way?** (static scan)
2. **Does the build boot and run on a phone-size screen?** (boot check)
3. **Where do real new players stop?** (funnel read: load, then tutorial, then the first goal after it)

Do all three unless the user rules one out. A funnel drop is often a boot or frame-rate problem, and a clean scan means little if the live build is not the build that was scanned.

## What you need

- The game's project folder (source, build output, `game.config.prod.json`).
- `node` for the scan and the funnel read. `playwright` for the boot check (run from a folder that has it, or set `PLAYWRIGHT_FROM`). If it is not installed, ask before installing it (`npm i -D playwright` and `npx playwright install chromium` in a scratch folder), or skip the boot check.
- `<skill>` below is the folder this SKILL.md is in.
- The `rundot` CLI, logged in as an owner or editor of the game, for the funnel read. Game id: in `game.config.prod.json`, or `rundot list-games`.

If one of these is missing, do the parts you can and say which part was not done and why. Do not report a part as passed when it did not run.

## Step 0. Which build is which

```
rundot game info --game-id <id>        # versions on the private, review and public tags
```

Write down three things before anything else: the version that is public, the version that is private or in review, and whether the local build folder is one of them or something newer. Every later finding belongs to one of those builds, and "is my fix live" is the question people get wrong most often. If the local build is already the public one, say so: there is no "next build" to check yet, only the live one.

## Step 1. Static scan

```
rundot predeploy --json                      # the platform's own checks, run them first (add --dist-dir <folder> when game.config sets relativePathToDistFolder to something other than dist)
node <skill>/scripts/static_scan.mjs <projectDir> --fetch
```

`predeploy` already checks the viewport tag, blocked dialogs, the build folder, the thumbnail and `maxDpr`; the scan does not repeat them. `--fetch` runs `git fetch` so a stale checkout is caught (it updates remote refs in `.git` and does not touch the working tree; leave it off if you were told not to touch the repo at all). The scan is text matching: each finding names a file and line. **Open each cited line before you repeat a finding.** Drop a finding when the code handles the case another way, and say you dropped it. The scan cannot see design mistakes. After it, check the items with no scan id in `references/footguns.md` sections C (saves), F (tutorial) and H (ads and purchases). Keep this short: one search per item is enough to say "handled at file:line" or "not found".

| Item | Search the code for |
|---|---|
| C2 failed read must not overwrite the cloud save | where the first cloud read is caught; what the code does on failure |
| C4 timers kept only in memory | each countdown or growth timer: is its start time in the save object? |
| F3 steps that wait on money | tutorial step conditions that compare cash to a price; is the cost given? |
| F7 no ads in the tutorial | the guard before each ad call and each offer popup |
| F8 popups over the tutorial | where popups, toasts and prompts open; do they wait for tutorial done? |
| G2 step 1 on every launch | the first funnel step: is it sent only for a new save? |
| G3 step on the act | each funnel step call: is it at the action or at a later claim? |

## Step 2. Boot check

```
node <skill>/scripts/boot_check.mjs <distDir> --hook=__mygame --out=<outDir>
node <skill>/scripts/boot_check.mjs <share-or-public-url> --compare=<distDir>
```

Run it on the local build before deploy, and on the live URL after.

- `--hook` is the game's `window.__name` test hook. Many games set it in dev builds only: search the build folder for the name first, and leave the flag off if it is not there.
- `--compare=<distDir>` on a live URL answers "is the live build the one in my build folder?" by matching bundle file names. The deploy command does not build, and a public release waits in review, so this is not a given. If file names carry no hash, use `--marker="<text>"` with a string that is new in this build and shown in the UI (take it from the diff, not from a commit message).
- Numbers from a local run (ready time, bytes) describe this machine. Use them to compare two builds, not to judge load time for players. Real load time is in Step 3.

Then **look at the screenshots** in the out folder. The numbers pass on a blank or half-drawn screen. Check: a loading screen or the game is visible, nothing is cut off at 360 px wide, the first instruction can be read at phone size.

The check runs on a desktop CPU. Its slowed-CPU frame rate is a rough stand-in for a weak phone, and it works only on a local build. It does not replace one run on a real Android phone inside the RUN app; if no phone was used, say so.

For the tutorial, a boot check is not enough. If the project has a driven test that plays the tutorial with real taps as a new player, run it. If it has none, say that this is the largest gap: tutorial bugs are the ones a driven test finds at once and a code read does not.

## Step 3. Funnel read

```
node <skill>/scripts/funnel_drops.mjs --game-id <id> --dir <outDir> [--platform android] [--version 1.4.0]
```

It pulls seven reports with `rundot analytics export`, one at a time (about two minutes in all; exports share a platform-wide limit, so do not run two pulls at once) and prints traffic and retention, the player funnel per platform with a by-build line under each flagged row, load completion and load time, frame rate, top errors, and a summary of red and warn rows. `--no-fetch` reads the files again without pulling.

Before you call any row a problem, read `references/funnel-read.md`. The short form:

- First ask which build the row is from. The default sums all builds of 30 days. On a game with low traffic most players are on old builds, and a red row can be a problem that was fixed three builds ago. Read the "by build" line; say in the report which build each number is from and whether the newest build has enough players to judge.
- Then ask if the number is real: step 1 firing on every launch, a step that fires on a later claim, a changed step list, fewer than 30 players, web and app blended. The script marks some of these; check the rest in the code.
- Then find the cause in this order: broken, slow, cannot see what to do, the step waits on a timer or money, something covers it.
- The largest loss is often the first goal **after** the tutorial. If the funnel stops at "tutorial done", say the game is blind past that point.

If the script says no funnel steps are recorded, that is itself the top finding: the developer cannot see a mega mistake if one exists. Point them to the rundot-analytics skill: the boot triad (`load_started`, `load_finished`, `first_tap`) and a once-per-player `ftue` funnel with `trackFunnelStepOnce`. Load events are different: the event reports list only the 25 most frequent events, so `load_finished` or `first_tap` can be absent from the report and still be sent. Search the code before you call them missing, and use the stand-in line the script prints.

These reports cannot split a funnel by experiment arm or by the build a player started on. When a finding depends on that, say it could not be read from here. For D1 per experiment arm, `rundot analytics export experiment_variant_kpis_30d` has it.

A game with no players yet has no funnel. Say so, and make the telemetry check the deliverable for this step.

## Report

Lead with what will lose the most players, not with the order of the steps. Use this shape:

```
# Checkup: <game>, <date>
Builds: public <v>, private/review <v>, local build folder <same as ... | newer, not deployed>

## Fix before release
1. <problem in one sentence>. Evidence: <file:line, or step and player counts, or screenshot name>. Fix: <what to change>.

## Look at
- <same shape, lower cost if ignored>

## Funnel (platform, dates, players)
<the step table for the main platform, the largest drop named, cause confirmed or "cause not confirmed">

## Not checked
- <each part that did not run, and why: no phone, no rundot login, no driven tutorial test, no players yet>

## Passed
- <one line each>
```

Rules for the report:
- Every problem has evidence the reader can open. A scan finding you did not open is not evidence.
- Give counts with every percentage ("keeps 60%, 187 to 113 players").
- Keep "built", "deployed private" and "public" apart. Do not say a fix is live because it was deployed.
- "Not checked" is required, even when empty. Real ad, real purchase, real phone and old-save load are the usual entries.
- Do not start fixes unless asked. The user asked for a check; list the fixes, most valuable first.

## Reference files

- `references/footguns.md`: the full list, with where each happened and the scan id. Read the sections that match what you found, and sections C, F, H always.
- `references/funnel-read.md`: thresholds, order of suspicion, the CLI reports and their limits.
- The rundot-analytics skill: the events a game must send and drop-in code. Read when the game does not send them.
