# Paid ad campaigns — `rundot marketing`

Generate creative and run paid ad campaigns for **your own RUN game**. Meta and
Google are live networks; Reddit is wired but flight-gated; Unity submissions
end paused and require Unity creative approval plus human flighting. One
campaign is one network (`--network meta|google|reddit|run|unity|apple|propellerads|applovin` at
`prepare`, default `meta`).


## AppLovin creator beta

With `RUNDOT_BETA_FEATURES=1`, use the standard commands for a public Android or
iOS game. Prepare a fixed flight of 1 to 30 UTC days with `--budget`, `--days`,
`--target-cpi`, and `--countries`. RUN staff can add `--platform-funded`.

```bash
export RUNDOT_BETA_FEATURES=1
rundot marketing prepare --name app-launch --network applovin --game-id GAME_ID \
  --platforms android --budget 100000 --days 5 --target-cpi 1.25 --countries US
rundot marketing generate --name app-launch
rundot marketing preview --name app-launch
rundot marketing submit --name app-launch --dry-run
rundot marketing submit --name app-launch
rundot marketing status --name app-launch
rundot marketing stats --name app-launch
```

Supply one square review image in `square/`, 1 to 10 portrait end cards in
`vertical/`, and 1 to 10 portrait MP4s in `video/`. Budget and UTC dates stay
fixed after submit; use `pause`, `resume`, and `cancel` for lifecycle control.
`status` reports `Final AppLovin spend` once the post-flight settlement window
matures.

## PropellerAds creator beta

With `RUNDOT_BETA_FEATURES=1`, use the standard commands from the directory of
any game that you can edit. Prepare a
fixed web flight for US Android phones. The beta uses the Android in-page
segment at $0.015 per click.

```bash
rundot marketing prepare --name push-test --network propellerads --platforms web --budget 10000 --days 1
rundot marketing generate --name push-test --kind push-icon
rundot marketing preview --name push-test
rundot marketing submit --name push-test --dry-run
```

Read the dry-run output before you submit. The dry run runs the submit checks
(creative sizes, copy lengths, budget, segment, and CPC), prints the request,
and uploads nothing. When the output is correct, submit the campaign:

```bash
rundot marketing submit --name push-test
rundot marketing status --name push-test
rundot marketing stats --name push-test
```

Use one 192×192 PNG in `push-icon/`, up to 200,000 bytes. You can also supply one
360×240 PNG in `push-image/`, up to 720,000 bytes. Provide one headline of up to
30 characters and one primary text of up to 40 characters. Fill the creative
briefs before using `generate`. The push-icon brief asks for one motif and no
text, because the headline names the game. The push-image brief asks for one
bold subject at 3:2. Submit creates a draft for the normal campaign
review. Flight and resume require provider readiness, a game page that loads,
and valid tracking configuration. The owner can still cancel during a tracking
outage. `marketing status` shows why a refund is pending.
The `propellerads_attribution` CSV field reports qualified web play, same-game
D1 and D7, and their read status. Each horizon stays pending until the return
day closes in UTC. Observed counts remain provisional until the source proves
coverage. An unavailable warehouse match gives no count.
Cost per 60-second player stays provisional until RUN settles spend and the
play window closes.
When a saved delivery snapshot has provider clicks, `stats` shows measured
CPC and includes `propellerads_cpc_usd` in CSV. The TOTAL row uses the latest
snapshot.

## PropellerAds operator commands

Set `RUNDOT_BETA_FEATURES=1` and use a RUN admin login for the live commands.
These commands return JSON.

```bash
rundot marketing account --network propellerads
rundot marketing account --network propellerads --targeting
rundot marketing forecast --network propellerads --segment android-in-page \
  --inventory exclusive --activity all --bids 0.005,0.01,0.02,0.03,0.05,0.10
rundot marketing submit --name clinko-pa-check --dry-run --propellerads-manifest ./propellerads.json
```

Use `android-in-page`, `ios-in-page`, or `android-classic` for the segment.
The segment sets the mobile OS, browser family, and format. Forecasts
support `exclusive` or `partner` inventory and `all`, `high`, `medium`,
or `low` user activity. Bid points use USD per click. Check the curve's
reported availability state and bracket before using an estimate. The
estimates do not establish a daily volume or a standalone browser share.

The PropellerAds dry run validates local files and prints an inactive
operation plan. It needs no login and makes no network or funding calls.
Use a schema version 1 manifest with the following fields. File paths
are relative to the manifest.

```json
{
  "schemaVersion": 1,
  "network": "propellerads",
  "segment": "android-in-page",
  "platform": "web",
  "country": "US",
  "device": "mobile",
  "gameId": "wVfFH6KXnQPAkUqukfY8",
  "landingUrl": "https://run.world/catalog/game/wVfFH6KXnQPAkUqukfY8",
  "cpcUsd": 0.015,
  "dailyCapUsd": 10,
  "lifetimeCapUsd": 70,
  "startsAtUtc": "2027-01-04T00:00:00Z",
  "endsAtUtc": "2027-01-07T00:00:00Z",
  "inventory": "exclusive",
  "activity": "high",
  "vpnProxy": "exclude",
  "impressionCap": { "impressions": 1, "hours": 24 },
  "daypartsUtc": [{ "isoDay": 1, "startHour": 0, "endHour": 24 }],
  "includePlacements": [],
  "excludePlacements": [],
  "zoneBids": [],
  "creatives": [{
    "title": "Play Clinko",
    "description": "Bounce and merge coins in Clinko.",
    "icon": "icon.jpg",
    "image": "banner.jpg"
  }]
}
```

Use positive zone IDs and optional subzone IDs in placement lists.
Use a zone ID and a CPC in USD for each zone bid. Use a 192 × 192 static
icon and a 360 × 240 or 720 × 480 image. The dry run can preview
targeting and bids outside the current RUN submission limits. Approval
and the standalone browser delivery check are required for paid activation.

Remove `--dry-run` to submit the manifest to RUN as an inactive draft.
RUN draft submission requires exclusive inventory, high activity, and
VPN and proxy exclusion. The minimum CPC is $0.015 for in-page push and
$0.040 for Android classic push. These limits also apply to zone bids.
For zones and subzones, choose an include list or an exclude list for
each placement type. The provider uses a flat subzone list, so each
subzone ID must be unique within that list.
Use at most eight static creatives. The icon limit is 200,000 bytes.
The banner limit is 720,000 bytes. RUN checks segment admission before
remote submission. Save the `flightId` from the response. To retry draft
creation, use the same name, manifest, and assets.

```bash
rundot marketing submit --name clinko-pa-check --propellerads-manifest ./propellerads.json
rundot marketing propellerads list
rundot marketing propellerads list --after-flight-id <nextFlightId>
rundot marketing propellerads inspect <flight-id>
rundot marketing propellerads report <flight-id> --days 14
rundot marketing propellerads zone-quality 42 --segment android-in-page --subzone-id 9 --genre puzzle
rundot marketing propellerads clone <flight-id> --name clinko-pa-copy
rundot marketing propellerads archive <flight-id>
```

Use the same `--operation-id <uuid>` to retry the same flight command or
emergency reset. If you omit the option, the CLI generates a new UUID.
Check the flight state after an incomplete request. Use a new UUID for
a change to the request.

```bash
rundot marketing propellerads schedule <flight-id> --starts-at-utc 2027-01-04T00:00:00Z \
  --ends-at-utc 2027-01-07T00:00:00Z --dayparts-utc '[{"isoDay":1,"startHour":0,"endHour":24}]'
rundot marketing propellerads budget <flight-id> --daily-cap-cents 1000 --lifetime-cap-cents 7000
rundot marketing propellerads bid <flight-id> --cpc-mills 15
rundot marketing propellerads placements <flight-id> --include-placements '[]' \
  --exclude-placements '[{"zoneId":42,"subzoneId":9}]'
rundot marketing propellerads zone-bids <flight-id> --zone-bids '[{"zoneId":20,"cpcMills":15}]'
```

Placement and zone-bid commands replace their full lists. Pass `[]` to clear
a list. Schedule defaults to an empty daypart list. Caps use integer USD
cents. Bids use integer USD mills. Use a new inactive draft to change the
absolute UTC dates. The current SSP edit API supports dayparts on drafts.

Flight reports cover 1 to 30 complete UTC days. A report shows observed,
embedded, unknown, and qualified traffic. Check `spendState` and
`dataConsistent` before you use a cost. A missing provider total or retention
join gives a null metric. The zone quality command shows global profiles
for the segment. Add `--genre` to use a catalog genre.

Use `inspect` to get the current `configHash`. Put the reviewed values
in the approval file. Include `accountId`, `configHash`, `evidenceHash`,
`startsAtUtc`, `endsAtUtc`, `dailyCapCents`, `lifetimeCapCents`,
`segmentCapCents`, `titleCapCents`, `portfolioCapCents`, `minBidMills`,
and `maxBidMills`. RUN checks the approval against the current account,
configuration, evidence, and emergency latch.

```bash
rundot marketing propellerads approve <flight-id> --approval-file ./approval.json
rundot marketing propellerads activate <flight-id>
rundot marketing propellerads pause <flight-id>
rundot marketing propellerads resume <flight-id>
rundot marketing propellerads emergency-stop
rundot marketing propellerads emergency-reset
rundot marketing propellerads admission-submit --evidence-file ./delivery-evidence.json
rundot marketing propellerads admission-revoke --segment android-in-page
```

Run `activate` during the approved UTC window. RUN checks the verified
provider schedule, reserves the budget and sends the campaign for moderation.
Use `inspect` to check `deliveryStatus`. The provider can start delivery after
moderation. Use `pause` to stop and `resume` during the same approved window.

A structured refusal goes to stderr and returns a nonzero exit code. If
RUN returns `PROPELLERADS_EXPIRY_UNVERIFIED`, PropellerAds did not confirm the
approved end date and UTC time zone. If RUN returns
`PROPELLERADS_BALANCE_TOO_LOW`, the available balance is below the reserved
budget. Emergency stop sets an account latch. Emergency reset clears the latch
and invalidates prior approvals. Get a fresh approval before you resume after a
reset.

Use `rundot marketing propellerads report <flight-id>` for delivery and
retention. When the provider refuses the UTC window, `spendReadError` gives
the refusal code and `providerDayDelivery` gives campaign totals and CPC for
the provider's default EST calendar. Its date range applies only to those
totals. The provider-day read can also be unavailable. An empty result has no
measured CPC.

## Before you start

- **Meta Android and Meta web** campaigns, and **Google web-only** campaigns,
  need no setup flag. Google app legs, the `ios` platform, and the `reddit`,
  `run`, `unity`, and `apple` networks are limited previews behind
  `RUNDOT_BETA_FEATURES=1`; use them only when RUN has asked you to try one.
- **Logged in:** `prepare` / `generate` / `submit` hit prod, so run
  `rundot login` first.
- These commands manage campaigns for the game configured in the current
  directory (the one `rundot init` set up).
- **Do not touch internal ops tooling (`marketing ops`).** It's internal admin tooling and
  requires `VENUS_INTERNAL_API_KEY`.

## Lifecycle

```
prepare → refs → fill the prompt briefs → generate → review/--regen → preview → submit → status / stats
```

1. **`rundot marketing prepare --name <name> --platforms android`**: scaffolds the campaign folder,
   pulls the game's name/description/keywords/thumbnail into `campaign.json`, and
   prints the creative format summary (dimensions, counts, byte caps). A new
   campaign must pass `--platforms` (see below). Optionally
   set `--network`, `--campaign-type`, `--budget`, `--days`,
   `--genre`, and `--art-style` here (see below). `--art-style` takes a preset
   (`chibi`, `pixel`, `anime`, `flat-cartoon`, …), `match-references` (stick to
   the attached reference images — right for a game with an established look),
   or any custom description up to 200 characters. **Always pass
   `--countries`**: omitting it targets **US only**, the most expensive
   inventory. The recommended starting list is the tier-1 set
   `--countries US,CA,GB,AU,NZ,IE,DE,NL,SE,NO,DK`.
2. **`rundot marketing refs --name <name>`** — assembles a labeled reference
   palette and prints paste-ready `--reference <path>:<label>` lines (pass
   `--scan-dir <dir>` to also scan your own art). Pick the most recognizable cast,
   and prefer 1–2 real in-game screenshots over logo/title art.
3. **Fill the briefs** — each kind's prompt in `campaign.json` has a single
   `[[AGENT: …]]` line; replace it with concrete creative direction (name the
   characters, pose, camera, lighting, palette). `generate` refuses any prompt
   that still contains the `[[AGENT:` sentinel.
4. **`rundot marketing generate --name <name>`** — generates one numbered image +
   sidecar per ad creative. With no `--kind` it makes every ratio the network
   ships; on Meta that is the **default 10-image set — 4 square (1:1), 3 vertical
   (9:16), 3 landscape (1.91:1)** — at any budget (a `--csl` campaign gets 3
   concepts in all three ratios, 9 images, one ad per concept). Don't pass `--variants`, and
   don't cut the set down to fit a small budget: the whole pool runs as one ad
   and Meta picks the winners. `--reference` requires `--kind`, so with
   references run `--kind square`, then `--kind vertical`, then `--kind
   landscape`, once each — still 10 images. For Unity, it also
   generates the required single 15-second portrait MP4 from `prompts.video`.
   Default image model is fast/cheap; pass `--hi-fi` (or
   `--model gemini-3-pro-image-preview`) when quality matters. Use `--regen` /
   `--new-seed` / `--reference` to iterate (previous versions are kept in
   `.history/`). Run `rundot marketing tips` for the full creative
   best-practices guide.
5. **`rundot marketing preview --name <name>`** — opens a **local, offline**
   browser preview of the exact images + copy that `submit` will ship (no
   network, no auth). `--select <ids>` narrows what ships and persists to the
   campaign. Always preview before submitting.
6. **`rundot marketing submit --name <name>`** — uploads assets and creates the
   provider campaign. Meta Dynamic Creative (placement delivery or any web leg)
   enforces a combined limit of 10 images and videos. In asset-pool mode without
   a web leg, app-only campaigns allow up to 30 images and 10 separate videos.
   Google campaigns allow up to 20 source images (square + vertical + landscape).
   Each becomes a landscape 1.91:1, square 1:1 and portrait 4:5 image, and each ad
   takes 20 of those: every image in its own aspect first, then the other aspects,
   with at least one of each. Google `purchase` campaigns also ship the six videos
   in `video/` (two each in 16:9, 9:16 and 1:1); `submit` uploads them to YouTube as
   unlisted videos on the ad account's Google-managed channel and waits for YouTube
   to process them, which can take a few minutes.
   Meta may spend after flight; Unity creates a paused install
   campaign and waits for Unity creative moderation. It prints a pre-flight
   summary + irreversibility note first.
7. **`rundot marketing status --name <name>`** / **`stats --name <name>`** —
   track flight status/budgets and performance. Mobile installs/CPI mean app
   downloads; RUN acquisitions mean a player's first recorded advertised-game
   session, never a download. `stats` displays rolling retention (24–48h exact interval,
   10-second session qualification, explicit measured/pending/unavailable/error states,
   and snapshot provenance) separately from legacy calendar retention. `stats` takes
   `--days <n>` (default 30), `--format table|csv`, `--breakdown`, `--creatives`.

## Read stats with their source context

Rows are cumulative observations. `--days` selects stored observations; it does
not select daily increments. `TOTAL` uses the newest summary. Do not sum rows.
Game D1 can use an older permitted observation. `game_d1_as_of` names that date.

Mobile installs and CPI use the recorded AppsFlyer interval. Its start and end
are inclusive UTC days. Coverage can be `complete`, `partial`, `stale`, `unknown`,
or `none`. A missing Cost leaves CPI unavailable even with known installs.
A measured zero cost can give zero CPI when installs are positive. An unknown
or zero denominator gives no rate. ROAS divides the game revenue shown by the
spend shown. Keep the revenue observation time when an earlier value is retained.

Mobile CVR is unavailable because rolling installs have no aligned click
window. The API returns `mobileCvr=null` with
`mobileCvrReason=no-aligned-click-window`. Do not divide rolling installs by
lifetime clicks. RUN CVR keeps its separate first-game-session/click basis.

`stats --format csv` includes `observed_at`, `install_since_day`,
`install_through_day`, `install_coverage`, `install_observed_at`,
`creator_revenue_observed_at`, `mobile_cvr_reason`, `game_d1_as_of`, and `period`.
`period=cumulative-observation` describes each snapshot row. Install fields
retain their own rolling dates. Missing values use empty CSV cells or an
unavailable table mark. Measured zero stays zero. JSON API fields use null with
context; marketing CLI formats remain `table|csv`.

`list` spend is nullable. Its `spendObservation` carries the value, source,
and observation date. The shared selection uses `performance-snapshot` first,
then `budget-observation` if no snapshot exists. With neither source, it returns
`unavailable` and a null value. Dates come from snapshot compute time or budget
reconciliation time. A missing date stays unknown. `status` shows the same
selected source and date. Do not replace unavailable spend with zero.

`list --format csv` appends seven context columns: `observed_at`,
`install_since_day`, `install_through_day`, `install_coverage`,
`creator_revenue_observed_at`, `spend_source`, and `spend_observed_at`.
Other fields retain their existing meanings.

Campaign API and marketing CSV rates use fractions: `0.25` means 25%.
Tables show percentages. Money uses USD. ROAS is a ratio, not a percentage.
`creator_roas=0.25` means $0.25 of game revenue per $1 of spend.
Campaign success comparisons use the server assessment and its configured
`campaign-card-success-v1` policy. Missing benchmarks or incomplete evidence
leave a metric unjudged. Tracking diagnosis, creator-program eligibility, and
spend-control recommendations have separate purposes.

For published dashboard values, use
`rundot analytics export dashboard_summary --game-id <id>`. This game query
requires content ownership. Its 21-column CSV ends with `source_observed_at`
and `source_observation_reason`. The first is empty; the reason is
`not-recorded`. The published contract has window bounds but no source
`computedAt` or revision. This legacy source context remains unknown.
`read_at` records the request read time. It does not supply source observation
time or revision. Rates are fractions. The five corrected
warehouse activity/retention exports remain live diagnostics. They exclude the
owner and report their own dates and observation time. Warehouse `*_pct` fields
use percentage points. Compare D1/D7/D30 using their named denominators.
In `retention_by_platform_30d`, deprecated `cohort_players` keeps the legacy
shared D1/D7 window.

## Spend safety — this is the creator's money

`submit` is not the Unity spend step: Unity remains paused until a human flights
an approved pack. Before and after submit, these are the levers:

- **Set the budget deliberately** at prepare time (`--budget <credits> --days <n>` —
  one campaign-wide total in credits over a fixed window; budget 50,000–25,000,000 credits,
  default 250,000 credits; min 50,000 credits = $50 USD; 1,000 credits = $1 USD),
  and adjust a running campaign with `rundot marketing budget --name <name> --credits <credits>`. Use multiples of 10 credits (1 cent).
- **Stretch the window** without adding money:
  `rundot marketing extend --name <name> --add-days <n>` (same total, paced
  longer; a window can only grow — `cancel` is how you stop early).
- **Pause / resume** a running campaign: `rundot marketing pause --name <name>`
  and `rundot marketing resume --name <name>`.
- **Stop it for good:** `rundot marketing cancel --name <name>` permanently
  cancels the campaign, stops spend, and returns the unspent credits.
- **See everything:** `rundot marketing list` uses the Installs column for
  RUN first recorded game sessions or mobile app downloads. The table explains
  the basis. Launches stays separate. In `stats`, ProvInst preserves provider
  installs on rows and TOTAL. CSV keeps separate mobile and RUN fields.
- **Ongoing / Evergreen Campaigns:** Set `--ongoing --daily-budget <credits>` during `prepare`.
  Ongoing campaigns run continuously without an expiration date. An initial 3-day
  rolling commitment buffer (3 × daily budget) is reserved, and the flight window
  extends by 24 hours every day as long as credits remain in your balance. Pass
  `--confirm-ongoing` to `submit` to confirm automated daily extension.
  The daily budget is all an ongoing campaign needs: a total cap is optional.
  To cap total spend, add `"maxTotalSpendCents": <cents>` (at least 3 × the
  daily budget) to `campaign.json`.

**How your credits move:**

- **`submit` charges nothing.** The campaign waits for RUN review; a rejected or
  withdrawn campaign never costs anything.
- **When RUN approves it and it goes live, the whole budget is reserved** from
  your credits in one go. Not enough credits, and it doesn't go live.
- **Spend is billed against that reservation** — ad spend plus RUN's processing fee.
- **Raising the budget** charges the difference right away. **Lowering it**
  returns nothing yet; the freed amount comes back when the campaign ends.
- **Pausing returns nothing.** The reserved credits stay with the campaign and the
  unused days are saved; `resume` picks up where it left off. To get credits back,
  `cancel`.
- **When the campaign ends, the unspent remainder comes back to your balance
  automatically** — whether the budget ran out, the window ended, or you
  cancelled it.

Never `submit` without confirming the creator understands a real budget will be
spent. If they're unsure, stop at `preview` and confirm the plan first.

## Ad copy is campaign-level (author once)

Meta folds every image into one Dynamic Creative feed and applies a single
**headline × primary-text** set across it. So author copy **once** in
`campaign.json`:

- `"headlines"` (≤ 40 chars) and `"primaryTexts"` (≤ 125 chars), up to 5 options
  each; Google campaigns are tighter (≤ 30 / ≤ 90). Numbered sidecars carry
  prompt/seed/refs only — putting copy there does nothing.
- When `campaign.json` has no copy (or only the untouched default seed), `generate`
  has RUN's ad copywriter write five headlines and five primary texts, each on a
  different angle (one metered text-LLM call). Review them before submit.
  `generate --refresh-copy` replaces existing copy with a new set. If the call
  fails, `generate` warns and seeds defaults from the game name/description.
- Every option must be different: `submit` rejects a headline or primary text that
  repeats another, ignoring case and punctuation (`"Fight!"` repeats `"fight"`).
- `submit` resolves copy `campaign.json` → first sidecar (back-compat) →
  defaults, then replicates the resolved set onto every creative. `preview`
  resolves the same way, so preview always matches what ships. `submit` fails
  only if the *resolved* copy is a placeholder, too long, or has too many options.

## Platforms, dimensions, and campaign type — different axes

- **`--platforms web,ios,android`** (set at `prepare`) selects which Meta **ad
  legs** run. It does **not** change creative dimensions. A new campaign must
  pass it: `prepare` fails without it on `meta`, `google` and `reddit`. The
  web-only `run` network uses web when it is omitted, and `unity` takes exactly
  one of `ios` or `android`. `--override` keeps the stored platforms when it is
  omitted. `ios` needs `RUNDOT_BETA_FEATURES=1`.
- **`--network run`** ships RUN's own ads inside RUN games. It generates
  `square`, `vertical` and `landscape` images, bids automatically (there is no
  bid to set), ignores age targeting and a custom landing URL, and `stats` adds a
  per-placement table.
- **Creative dimensions** (WxH, counts, byte caps) are identical across
  platforms — see the summary `prepare` prints, or `rundot marketing tips`.
- **`--goal install|play|revenue|value`** (Meta and Google) sets the campaign
  type, the web destination, and the Google bidding for each leg. A refused
  combination fails `prepare` with the reason. `--campaign-type`
  (`traffic-install`, `player-activated`, `engaged-play`, `tutorial-complete`,
  `signup`, `purchase`, `value`) sets the type directly and wins over `--goal`.
  `purchase`/`value` only work once the network is receiving live purchase
  events; otherwise delivery stalls. `value` is for RUN first-party games only:
  `submit` refuses it for a creator's game. Google `purchase` runs only on
  campaigns RUN funds: `prepare` refuses it on a creator-funded campaign, and
  the server refuses it at `submit`. For Google `purchase`, `prepare` writes a
  `prompts.video` brief and `generate` makes `video/landscape-0.mp4` through
  `video/square-1.mp4` from it, billed to RUN; `generate` fills only the missing
  files unless `--force` is passed. Run `rundot marketing prepare
  --help` for the full goal table.

For Google web Demand Gen campaigns, **`--google-bidding maximize-conversions`
(default) | `maximize-clicks`** selects the bidding mode. Maximize conversions
bids on the `PlayerActivated (web)` conversion action and needs `--destination
canonical`; maximize clicks needs no conversion action and is the only bidding
for `--destination mini`. The selected mode is persisted in `campaign.json`.

**Bid controls** are optional and never set by default. Set one only after the
campaign has steady conversions; with a small budget a bid control can stop
delivery. `--cost-cap <usd>` (Meta install and conversion goals, not `value`),
`--min-roas <ratio>` (Meta `value` only), `--target-cpa <usd>` (Google web with
`maximize-conversions`, and Google Android `purchase`, which bids without a
target unless you pass one), and
`--target-cpi <usd>` (Unity, and Google app legs of campaign type
`traffic-install`). On `--override`, an omitted flag keeps the stored value and
`off` clears it. A control that does not fit the campaign fails `prepare` and
names the flag. Google treats a target as a goal, not a ceiling.

For Unity, use `--network unity` with exactly one explicit mobile platform
(`--platforms ios` or `--platforms android`), an optional `--target-cpi <usd>`
($0.01–$100; without it the server default applies), and `--creative-format`:
`video` (default: 1 square image + 1 MP4), `playable` (1 HTML playable, 0 square images),
or `video+playable` (1 MP4 + 1 HTML playable, 0 square images). `marketing generate`
creates the MP4 (when required) after the video brief is filled and builds the playable
via `npx vite build --mode playable-unity`. Submit creates a paused install campaign that
waits for creative approval before it can be launched. Use `status` to check
readiness.

## Playable ads (Google, Meta, Unity)

- **Google / Meta (app legs only):** Pass `--with-playable` (and optional `--playable-orientation responsive|portrait|landscape`) at `prepare`. Web legs and Meta `--budget-mode abo` are rejected. Meta playables require a lead-in MP4 in `video/` (generated from `prompts.video` if none is supplied, which bills video generation credits) alongside feed images.
- **Unity:** Pass `--creative-format playable` or `--creative-format video+playable` (and optional `--playable-orientation`).
- **`generate`:** Automatically compiles the game via `npx vite build --mode playable-<network>` into a temporary `dist-playable/<network>-<runId>` folder, copies `playable.zip` (Google, ≤ 5 MB decimal) or `index.html` (Meta ≤ 2 MB / Unity ≤ 5 MB decimal) to `playable/0.<ext>`, validates offline rules locally (single network bridge, executable CTA including literal `mraid.open(` for Unity, zero foreign bridges), and deletes the temporary folder. Locally built playables cost 0 paid AI generations. Rebuild previously staged artifacts after upgrading `@series-inc/rundot-game-sdk`.
- **`preview`:** Starts a local loopback HTTP simulator (`localhost`) with strict offline CSP enforcement and simulated Google `ExitApi`, Meta `FbPlayableAd`, or Unity MRAID hooks. Press Ctrl+C to stop.
- **`submit`:** Creates PAUSED campaigns at the selected ad network queued for UA review in Slack and Admin before flight; never launches live immediately.

## RUN.tv campaigns and deep link routing

RUN.tv campaigns are authored as standard app campaigns:
`rundot marketing prepare --name <name> --game-id 5u4uBHrkmLc8bG0OOaS9 --platforms android`

To route new installs or web clicks to a specific story or episode, pass standard `--share-params`:
`rundot marketing prepare --name <name> --game-id 5u4uBHrkmLc8bG0OOaS9 --platforms android --share-params storyId=<slug>&videoId=<id>`

- **Deep link route priority:** The client routes deep links by checking `channel` > `feed` > `creator` > `leaderboard` > standard app launch. Standard app launch opens the app runtime with the share parameters forwarded as query parameters.
- **No series route handler:** Deep links route directly through the app runtime rather than a dedicated `/series` route handler.
- **Legacy campaign migration:** Campaigns prepared with legacy `--target ugc` are rejected by `generate`, `preview`, and `submit`. Use `rundot marketing prepare --name <name> --override` to upgrade them to standard app targeting.

## Internal 1P: App Store Custom Listings (CSL & CPP)

Only internal 1P staff configure these destinations. They manage `game.run.app`
store assets in Google Play Console and App Store Connect.

### New campaigns

Create a new Android campaign with a Custom Store Listing slug:

    rundot marketing prepare --name ascii-android --platforms android --csl asciiworld

iOS campaigns require the beta flag. Create a campaign with a Custom Product Page UUID:

    RUNDOT_BETA_FEATURES=1 rundot marketing prepare --name ascii-ios --platforms ios --cpp 11111111-2222-3333-4444-555555555555

### Patching unsubmitted manifests

Update destination options on an unsubmitted campaign with `--override`:

    rundot marketing prepare --name ascii-android --override --csl asciiworld
    RUNDOT_BETA_FEATURES=1 rundot marketing prepare --name ascii-ios --override --cpp-id 11111111-2222-3333-4444-555555555555

`--override` retains omitted destination fields. It removes a stored one whose leg the new `--platforms` drops, and prints a line saying so.

### Options and values

- **Android CSL:** Use `--csl <slug>` or `--store-listing <slug>`. Provide only the slug, not a full URL. The slug must be the listing's exact Play Console URL key (the `<key>` in `&listing=<key>`). Meta ads receive it as the creative's `app_product_page_id` on the plain store URL. A Meta campaign with a CSL ships as placement ads. Meta chooses the placements of the Android and iOS legs, as on every app leg in placement delivery; a web leg stays on Facebook and Instagram. Pass `--placements facebook,instagram` to keep Audience Network out. Every selected image ships.
- **iOS CPP:** Use `--cpp <uuid>`, `--cpp-id <uuid>`, or `--custom-product-page-id <uuid>`. Provide only the UUID, not `?ppid=`. Meta ads receive it as the creative's `app_product_page_id`; the server also appends `?ppid=<uuid>`.
- **Direct store URL:** Use `--store-url-override <url>` to route directly to a store link. A platform-specific CSL or CPP takes priority over direct store URLs. Direct store URLs apply only to their matching store platform.
- **Each destination needs its leg:** `--csl` and a Google Play URL need `android` in `--platforms`; `--cpp` and an App Store URL need `ios`. prepare and submit reject a destination without its leg. `--store-url-override` must be an `https` URL on `play.google.com` or `apps.apple.com`.
- **Do not use `--store` for routing:** `--store` selects creative asset dimensions (e.g. app store screenshots), not ad routing destinations.
- **Meta, Reddit, and Apple Ads serve a store destination:** Meta sends the value as the creative's `app_product_page_id`; Reddit puts the store URL in the ad's click URL (and forwards validated `ppid` through the iOS edge-click redirect); Apple Ads (`--network apple`, iOS only, Search Match) requires an owned, managed, live Apple CPP (`--cpp <uuid>` or auto-inherited at `prepare`), uses the CPP as the creative with no local images or videos, and requires a published `public` game tag. The CLI rejects `--csl` and `--cpp` on `google`, `unity` and `run`, where the ad never uses the store URL, and rejects `--csl` or non-iOS platforms on `apple`. For Google, create the listing in Play Console with target users "By Google Ads campaign", link the Play account to Google Ads, then select it under Ad group -> Ad Assets -> Advanced options; it serves on the Display Network only, for App campaigns for installs promoting an Android app. Unity ads open an AppsFlyer OneLink, and RUN campaigns are web-only.

### Direct manifest editing

You can also edit destinations directly in `campaign.json`:

- `storeListing`: Android CSL slug.
- `customProductPageId`: iOS CPP UUID.
- `storeUrlOverride`: Direct store URL.

### Submitted campaigns

Local manifest edits do not update submitted campaigns. To change a live campaign,
stop it with `rundot marketing cancel --name <name>`. Then submit the revision
under a new campaign name.

## Store pages: `rundot marketing store`

A game can have one Google Play custom store listing (`--store google`) and one
App Store custom product page (`--store apple`). The two are independent.
RUN.game reviews every creator submission before anyone sends it to Google or
Apple. Approval can take several business days and is not guaranteed. Store
policy, store review, and the limited number of store slots affect approval and
continued availability.

    rundot marketing store prepare --store google     # creates rundot/store-listing/google/
    # edit rundot/store-listing/google/store-listing.json; add images under images/<kind>/
    rundot marketing store submit --store google      # uploads and sends for review (--draft saves only)
    rundot marketing store status                     # published page and working revision, both stores
    rundot marketing store pull --store google        # downloads the server package (--published for the live one)
    rundot marketing store enable --store google      # game owner: new Meta campaigns use the live page

Image folders: Google `play-icon` (1, square), `play-feature` (1, 1024x500
aspect), `play-phone` (2 to 8, 9:16), `play-tablet` (0 to 8, 10:16). Apple
`appstore-iphone` (1 to 10, 1320x2868 aspect), `appstore-ipad` (0 to 10,
2064x2752 aspect). PNG or JPEG. The server resizes to the exact size and removes
transparency; a wrong aspect ratio is refused.

When the page is live and enabled, `rundot marketing prepare --network meta`
adds it to a new campaign and marks it as inherited. Pass `--csl off` or
`--cpp off` to keep a campaign on the default store page. An Android listing is
not added when the campaign name contains `(`, `)` or ` - #`, or when
`--placements` has neither `facebook` nor `instagram`, because Meta would skip
the listing. Submit drops an inherited page that is no longer live and enabled,
and prints a warning; the campaign still submits.

A campaign can start with no store page. Changing the store page of a submitted
campaign is not supported yet.

## Submit is irreversible

Campaigns are **never edited in place**. To revise a submitted campaign: stop it
with `rundot marketing cancel --name <name>`, then submit the revision under a
**new** `--name` (names are single-use, even after cancel). Iterating on *assets*
is free up until `submit` — use `--regen` and `preview` as much as you want first.

## Related

Deciding *when* to run a campaign and reading its performance is
`rundot-marketing-ua-analysis`. Creative direction and best practices are
`rundot-marketing-assets`. Free organic promotion (`rundot socials`) is
`rundot-marketing-social`.

CSV includes `retention_queries` when a canonical batch exists. This field contains the full JSON batch array. It preserves each definition, count, state, and source receipt. CSV includes `retention_read_error` when a saved canonical result fails validation. This field keeps the error code and receipt.
