---
name: rundot-cli
description: Use the rundot CLI, RUN.world's command line — any command, flag, or --help question, a failing rundot CLI command, project setup, login and API keys, deploying/publishing/shipping a game build, generating assets from the CLI, and running paid Meta/Facebook ad campaigns.
---

# Use the rundot CLI

For analytics reports and retention definitions, use `rundot-analytics`.

`rundot` is the RUN.world command line: it creates and configures a game,
uploads builds, publishes them, mints keys, generates assets, inspects player
data, and runs paid campaigns. This skill is the router — each area below has a
reference file with the commands and their verified flags.

## Three rules that apply to every command

1. **Confirm before you run.** `rundot <cmd> --help` prints the real flags for
   the version installed on this machine. Do that before running anything you
   haven't run in this session, and whenever a flag doesn't behave as expected.
2. **`--json` where it exists.** Several commands take `--json` and print one
   machine-readable line instead of the human summary. Prefer it when you're
   parsing output rather than showing it to the creator.
3. **Never invent a flag.** If `--help` doesn't list it, it doesn't exist —
   passing an unknown option fails the command. The same goes for commands: the
   references below cover what creators actually run, and `rundot --help` (or
   `rundot <group> --help`) is the source of truth for the rest.

## Where to look

| You want to… | Read |
|---|---|
| Deploy / ship / publish a build; a deploy that failed | [references/deploy.md](references/deploy.md), then [references/deploy-checklist.md](references/deploy-checklist.md) |
| List or close a multiplayer game's live rooms (move players to a new server build) | [references/deploy.md](references/deploy.md#multiplayer-live-rooms-keep-the-old-bundle) |
| Log in, start a project, mint or revoke API keys | [references/setup-and-auth.md](references/setup-and-auth.md) |
| Upload a build without deploying, list or re-point versions, flip public/private, move tags | [references/builds-and-versions.md](references/builds-and-versions.md) |
| Generate images, audio, video, text; see credits; list or delete generated assets | [references/generate-and-assets.md](references/generate-and-assets.md) |
| Inspect or repair a player's storage and files; look up a profile | [references/player-data.md](references/player-data.md) |
| Read player comments & replies on your game (`rundot game comments`) | See **Game comments** below |
| Install or update RUN's skills for a coding agent; CLI hooks | [references/skills-and-agents.md](references/skills-and-agents.md) |
| Run a paid ad campaign (Meta) | [references/marketing.md](references/marketing.md) |
| A command failed, exit codes, env vars, where config lives | [references/troubleshooting.md](references/troubleshooting.md) |

## When this is not the right skill

- **Writing game code** — a save system, IAP shop, stats, tutorial, rewarded
  ads, notifications, localization, daily rewards or quests: the
  `rundot-feature-*` skills ship ready-made implementations.
- **How an SDK call behaves**, or fetching the full SDK docs: `rundot-sdk`.
- **Starting a game from nothing** (app shell, SDK readiness, project skeleton):
  `rundot-new-game`. It starts from `rundot init --template <id>`.
- **Multiplayer netcode**: `rundot-multiplayer` (server-authoritative rooms) or
  `rundot-syncplay` (deterministic lockstep / rollback).
- **Pricing and economy design** for purchases or ads: `rundot-monetization-iap`
  and `rundot-monetization-ads`. Campaign timing and reading UA performance:
  `rundot-marketing-ua-analysis`. Organic promotion: `rundot-marketing-social`.

## Two things to know before your first command

- **Log in first.** Everything that touches the platform needs a session:
  `rundot login`. Headless/CI uses an `rk_` deploy key via
  `rundot login --api-key-stdin`.
- **Commands are game-scoped by the current directory.** `rundot init` writes
  `game.config.prod.json` in the project root, and later commands read the game
  id from it. Run them from the project root, or pass `--game-id`.

Some commands are beta and hidden unless `RUNDOT_BETA_FEATURES=1` is set — the
references say so where it applies. If a documented command isn't in `--help`,
it isn't enabled for this creator; say so rather than guessing.

Music generation accepts `--model` to select a model for the chosen audio
provider. `--provider` selects the provider. The default provider is ElevenLabs.

## Game comments (`rundot game comments`)

Pull active player comments and replies for a game you own or edit (supports interactive `rundot login` JWTs or the game's `rk_` deploy key via `rundot login --api-key-stdin`; reads `game.config.<env>.json` or `--game-id`). Returns active records only (deleted rows and moderation reports are excluded), including `thread` summary (`pinnedCommentId`, `lastActivityAt`, `totalActiveCount`), `authorUsername`, `likeCount`, `likedByCreator`, `isPinned`, and reply links (`parentId`, `replyToCommentId`, `replyToUserId`, `replyToUsername`).

```bash
rundot game comments
rundot game comments --game-id "$GAME_ID" --limit 50 --json > comments.json
rundot game comments --game-id "$GAME_ID" --cursor "$NEXT_CURSOR" --json
rundot game comments --thread "$COMMENT_ID" --json
```

Options: `--game-id`, `--limit <1-50>` (default `25`), `--cursor <cursor>`, `--thread <comment-id>` (top-level comment + oldest-first active replies), `--json`, `--env`.

