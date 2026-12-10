# Footguns: mistakes already made once on RUN games

Each entry: what goes wrong, where it happened, how to check, the fix. "Scan" names the `static_scan.mjs` finding id when the scanner looks for it. Entries with no scan id need a person or a driven test.

Source: five shipped RUN games, named Game A to Game E here. Numbers are from those games; treat them as examples, not limits.

## Contents
- A. Build and release
- B. Load and boot
- C. Saves
- D. Frame rate and memory
- E. Layout and touch inside the RUN app
- F. Tutorial
- G. Analytics
- H. Ads and purchases
- I. Tests that lie

## A. Build and release

**A1. `rundot deploy` does not build.** It uploads the build folder as it is. Game A shipped a stale build without the tutorial fix; the owner tested on a phone and saw no change.
Check: scan `dist-stale`. Fix: delete the build folder, build, deploy, in that order, every time.

**A2. Deployed is not live, and live is not the build you made.** A deploy without a public flag moves only the private tag. A public release goes into review first and the public build stays the old one until review passes.
Check: `boot_check.mjs <share-url> --marker="<text that only the new build has>"`. Report three states apart: built, deployed private, public.

**A3. Stale checkout.** A second machine pushed nine releases; a deploy from the old checkout would have rolled the live game back. A release from an old branch dropped three live experiments in another game.
Check: scan `git-behind` with `--fetch`. Fix: fetch first; release only from a descendant of the public build.

**A4. Several versions in one release.** A private tag that carries three versions goes public together. Say which versions a release contains before the owner approves it.

**A5. A failed test hidden by a pipe.** `suite | tail` returns the exit code of `tail`. Look for the suite's own pass line before you deploy.

## B. Load and boot

**B1. No loading screen, or two.** With `usesPreloader: false` the game must paint its own loading screen in the first frame. With `true` the host shows one and the game must call `preloader.hideLoadScreen()`. Do not do both.
Check: scan `preloader-never-hidden`, `no-loading-screen`.

**B2. Boot waits with no time limit.** Fonts, an asset bundle, a first cloud read: any of them can hang on a weak network and hold the loading screen for ever.
Check: scan `font-wait`. Fix: one capped wait; a missing asset must not stop boot (log it, go on).

**B3. Everything loads before the first frame.** Load what the first screen needs; warm the rest in the background.
Check: scan `first-load-heavy`, `big-assets`; `boot_check.mjs` ready time.

**B4. Old Android web views cannot run the game at all.** The SDK uses top-level await; web views at version 83 or lower (Android 11 emulators and down) fail before any game code. Know your floor; do not chase bugs there.

**B5. The owner's phone has an old save.** A boot test on a phone that already has a save does not test the new-player path. Use a fresh guest tab.

## C. Saves

**C1. localStorage does not persist in the RUN app frame.** Game C: the cloud save is the only save.
Check: scan `save-local-only`. Fix: save progress to `RundotGameAPI.appStorage`. Do not keep a second copy in `localStorage` or `deviceCache`: neither is tied to the player, so another account on the same device can load it.

**C2. A failed read at boot starts a new game and writes over the cloud save.** Game A 1.0.3. Fix: tell "empty" from "read failed"; after a failed read do not write to the cloud.

**C3. The page dies without warning.** Phones kill background pages. Fix: flush the save on `visibilitychange`, `pagehide` and the host's `lifecycles.onSleep` / `onPause`, and write in order (one write at a time).
Check: scan `save-on-hide`. Test: kill the page mid-play, reload.

**C4. Progress that lives only in memory.** Game B lost house-growth timers on reload; Game D lost people counts. Reload in the middle of every timer and check it.

**C5. Changed lists move old saves.** New tutorial steps or goals inserted in the middle shift every saved index. Give steps ids; map old saves by id; compare analytics by id, not by number.

**C6. Storage that throws.** Private mode and blocked storage throw on access.
Check: scan `storage-unguarded`.

## D. Frame rate and memory

**D1. The first screen is the slow scene, not the big late-game one.** Game B: 20 of 91 Android players left before the first goal, half of them under 33 fps. No-goal rate was 33-40% under 45 fps and 9% at 55 fps and up.
Check: `boot_check.mjs` (frame rate with the CPU slowed), then a real phone.

**D2. GPU canvas with thousands of small draws.** Pixel 9: 23-35 fps. A software canvas (`willReadFrequently: true`) with ImageBitmap sprites: 54-61 fps. Timers inside the page showed under 3 ms per frame the whole time, so they did not show the cost.
Check: scan `canvas-2d`. Measure on the phone; do not guess.

**D3. Sprites that are mostly empty.** A tree bitmap 87% clear cost 0.14 ms per draw. Cut each bitmap to its filled pixels.

**D4. Static ground redrawn each frame.** About 300 tile fills a frame. Paint it once on a layer; repaint on map, zoom or season change only.
Check: scan `no-layer-cache`.

**D5. Uncapped pixel ratio.** Cost follows canvas pixels. Cap it (1.5 to 2), and step down when the frame rate stays low; keep the result per device and send an event.
Check: scan `dpr-uncapped`, `config-no-maxdpr`.

**D6. Memory on small phones.** Android closed Game B for 7 of 87 players, nearly all on about 3.5 GB phones. Drop build canvases when the bitmap is ready; start smaller when `navigator.deviceMemory` is 4 or less; send the device memory at boot so kills can be read by group.

**D7. A background tab reads 10 fps.** That is not a result. The browser must be in front on the phone.

**D8. Do not cut the wrong thing.** A profile showed animals, lights and convoys cost about nothing; the ground sprites were the frame. Profile by function before you remove content.

## E. Layout and touch inside the RUN app

**E1. The app resizes the web view during boot.** Game E's tab bar was cut off in the app and fine in Chrome.
Check: scan `no-resize`. Fix: re-measure on resize, and once more a moment after boot.

**E2. Safe-area padding doubles under the RUN header.**
Check: scan `safe-area-top`. Look in the app itself.

**E3. No viewport meta in a test page.** The page lays out 980 px wide and taps miss.
Check: scan `viewport-meta`.

**E4. Small phones.** 360 px wide (and 320) clip button rows and long words.
Check: `boot_check.mjs` overflow section and screenshots.

**E5. Blue flash on tap, drags that scroll the page.**
Check: scan `tap-highlight`, `touch-action`.

**E6. Native dialogs.** `alert` / `confirm` block the page or do nothing.
Check: scan `native-dialogs`.

**E7. Art that reads on a monitor and not on a phone.** One owner called a phone UI "small and hard to read" after it passed every headless check. Look at a phone-size screenshot at real size.

## F. Tutorial

These are the rules that came out of four tutorial rebuilds. A funnel drop usually maps to one of them.

- **F1. One instruction at a time, and a strong highlight on the one thing to tap.** Other controls hidden until taught. Game D: 16 of 59 never finished the first step; several tapped the wrong place.
- **F2. Never name a control that is not on screen.** Use the exact label the menu shows ("Build 2 pastures" when the row says "Livestock" stopped players).
- **F3. No step waits on a timer or on income.** If a step needs money, give the money. If the player spent the gift on something else, give it again.
- **F4. The first step is something the player does by hand,** and any reasonable tap counts.
- **F5. The step after the tutorial is where the big loss hides.** Game E: 71% finished the tutorial, then 30% of all players never bought the second dump (a "$40K" goal against a median of $5K). Game C: 12 of 42 never finished the first goal after training because the map could not be read. Put short goals the player can do right after the tutorial.
- **F6. Do not put a tutorial fix behind an experiment** unless the owner chose a test. Half the new players and the owner's own test phone get the old path.
Check: scan `tutorial-experiment`.
- **F7. No ads in the tutorial.** No rewarded offers, no interstitials, no permission prompts until it is done.
- **F8. Messages that cover the tutorial** (toasts, popups, a starter offer, a notification prompt). Queue them until after.
- **F9. Test it with real taps, new player, phone size.** Three tutorial bugs the owner hit were found at once by a driven test. A bot that calls game functions does not find them.

## G. Analytics

- **G1. No funnel steps, so the funnel report is empty.** Game B and Game D send custom events only; `rundot analytics export funnel_steps_30d` returns nothing for them. Send both: `trackFunnelStep` for the funnel report, and a custom event with the same name for the event reports.
Check: scan `no-funnel-steps`.
- **G2. Step 1 fires on every launch.** The first drop then counts returning players as lost. Game E: "boot" sent 614 times by 325 players. Send funnel steps for new saves only.
- **G3. The step fires on the wrong act.** Game A's story step fired on Claim, not on doing the task. Fire when the player does the thing.
- **G4. Step numbers shift when the list changes.** Compare by step name or id across builds.
- **G5. Read by platform and by first version.** Never blend desktop web, mobile web and app. A change is read only on players whose first version has it.
- **G6. No boot events.** Without `load_started` then `load_finished` (the boot triad in the rundot-analytics skill) you cannot see players lost on the loading screen. Without `first_tap` you cannot tell "never touched it" from "tried and left".
- **G7. Small numbers.** Under about 30 players at a step, do not call a drop. Say the count.
- **G8. Play length is never quoted from a guess.** One game's "15-30 hours" was 2.7 hours by bot; another bot result was wrong because of a hidden cap. Run a bot, check it for throttles, and say bot time is not human time.

## H. Ads and purchases

- **H1. An ad call that never returns** freezes the game. Use a timeout or a watchdog.
Check: scan `ad-no-timeout`.
- **H2. Interstitials too early.** Guard the first minutes, keep a gap, cap per day; Android app only in the reference games.
- **H3. A test-card purchase fails in production by design.** Sandbox purchases are rejected on the production host, so "Couldn't confirm the purchase" on a test card is not a game bug, and it also proves nothing. Do not say purchases work until a real one is seen granted.
- **H4. Put the error code in the failure event.** A failure with no code cannot be diagnosed from the field.
- **H5. A buy button the player cannot use.** 11 of 19 early Game A players tapped a "buy now" button with no balance, 42 attempts, 0 completed. Do not show a price the player cannot pay without a path to pay it.

## I. Tests that lie

- **I1. Headless passed by luck.** A 50/50 experiment put the test in the arm that had the fix. Pin experiment arms in tests.
- **I2. The dev server was not restarted** after a source change; tests ran old modules.
- **I3. Automated taps on a real phone hit ads.** Twice. Before every tap check the foreground activity is the game. Prefer a browser on the phone, or a build with ads off.
- **I4. The RUN app web view cannot be inspected.** A screenshot is the only window there; do not claim a version on the phone that you could not read.
- **I5. "Not tested on a phone" must be said.** Each report states what was run and what was not: real ad, real purchase, real phone, old-save load.
