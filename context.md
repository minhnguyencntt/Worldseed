# Worldseed

## Purpose
- Browser game "The Boy's Room": the player explores a pixel-art bedroom, focuses and acts on objects, and follows dialogue.
- Each round, players submit a prompt for "what happens next"; admins run the rounds; frozen prompts are exported for devion workseed.

## Architecture
- Two packages in one repo: `game/` (TypeScript: framework-free core in `game/src`, React + Phaser app in `game/frontend`) and `backend/` (Go, one binary `cmd/server`).
- Backend is a modular monolith. Its state is files in a Git repository, committed through the git CLI. No database.
- Frontend talks to the backend only over `/api/v1` JSON. Its game save is in browser localStorage.
- Phaser draws the room, React draws the overlays, Zustand holds state; a typed event bus joins them.
- Round lifecycle: a state machine. Only OPEN and CLOSED are driven in code. A scheduler goroutine opens and closes rounds by time.
- Details: `.context/architecture.md`.

## Components
| id | path | responsibility |
| --- | --- | --- |
| comp-backend-server | `backend/cmd/server/`, `backend/internal/server/`, `backend/internal/config/` | HTTP wiring, config, scheduler start, shutdown |
| comp-player-session | `backend/internal/player/` | anonymous player identity in a signed cookie |
| comp-world-repo | `backend/internal/world/` | read-only worlds, current round and game document from files |
| comp-contribution-intake | `backend/internal/contribution/`, `backend/docs/handoff.md` | accept, validate, store, export player prompts |
| comp-round-lifecycle | `backend/internal/round/` | round state machine, freeze snapshot, scheduler |
| comp-admin-api | `backend/internal/admin/` | bearer-protected admin round endpoints |
| comp-git-storage | `backend/internal/gitrepo/`, `backend/internal/safepath/` | git commits and path segment checks |
| comp-game-core | `game/src/` (except assets), `game/tests/`, `game/docs/GDD.md` | game rules, content schemas, scene engine plans, save format |
| comp-asset-manifest | `game/src/assets/`, `game/public/assets/`, `game/docs/temporary-assets.md` | asset manifest schema, validation (incl. spritesheet animation frames: no repeats, inside the sheet grid; a clip may be a bare frame list or a `{ frames }` object without frameRate, with timing filled in by the parser), loading |
| comp-frontend-ui | `game/frontend/src/{components,store,runtime,api}/`, `game/frontend/tests/` | React shell, stores, HTTP client, admin console |
| comp-phaser-scene | `game/frontend/src/phaser/` | Phaser runtime: boot, input, characters, transitions, event bus; object click walks the boy at WALK_SPEED to the object, runs its first action once on arrival, then plays interact and idle (the single walk start `startBoyWalk`, the pending walk target, cancel and arrival in `boyWalk.ts`, where the arrival runs the action via `runtime/objectActions` before the scene's arrival callback; the walk session type and the scene adapters for the boy's x, facing and step in `boyWalkScene.ts`; the arrival callback, which skips the action if it already ran, and interact in `BootScene.ts`; boy sprite lookup and play hold in `boySprites.ts`); boy sheet clip list (`boyAnimationClips.ts`) and creation of boy animations once the sheet texture is added (`boyAnimations.ts`) |
| comp-art-pipeline | `game/frontend/src/art/`, `game/frontend/scripts/generateArt.ts`, `game/frontend/scripts/boyClips.ts` | generates placeholder pixel art and manifest entries; boy sheet clips come from `scripts/boyClips.ts`: `BOY_SHEET_CLIPS` (bare frame lists) and `BOY_CLIPS` (`{ frames }` objects built from them); the generator writes the object form into the sheet entry; on merge, the generated animations replace the entry's existing ones, and an entry with no generated animations keeps the stored ones |
| comp-repo-guards | `game/frontend/src/lib/{contextDoc,docsCheck,gitignore,importBoundary,sourceSize,trackedNodeModules,phaserPin}.ts`, `game/frontend/scripts/` | repo hygiene checks as tests |

## Domains
| id | business concept |
| --- | --- |
| dom-game-play | the player's run: scene objects, actions, dialogue, inventory, flags, saved state |
| dom-world-content | a world authored as YAML with a visual profile, validated and bundled |
| dom-round | a time-boxed collection window with a lifecycle and a frozen snapshot |
| dom-contribution | a player's "what happens next" prompt, limits, immutable files, export |
| dom-player-session | anonymous signed-cookie identity that keys quotas |
| dom-asset | images, spritesheets and audio listed in a manifest and checked on disk |

## Features
| id | feature | domains | components |
| --- | --- | --- | --- |
| feat-begin-game | start from the intro into the room | dom-game-play | comp-frontend-ui |
| feat-explore-scene | see the room, objects, characters, background | dom-game-play, dom-world-content, dom-asset | comp-phaser-scene, comp-game-core, comp-asset-manifest |
| feat-focus-and-act | focus an object and run an action | dom-game-play | comp-phaser-scene, comp-frontend-ui, comp-game-core |
| feat-dialogue | pick dialogue choices, read the log | dom-game-play | comp-frontend-ui, comp-game-core |
| feat-inventory | see inventory and discovered objects | dom-game-play | comp-frontend-ui, comp-game-core |
| feat-scene-transition | move between scenes with a fade | dom-game-play, dom-world-content | comp-phaser-scene, comp-game-core |
| feat-save-and-reload | save in the browser, restore on load | dom-game-play | comp-frontend-ui, comp-game-core |
| feat-suggest-next | submit a prompt; list own submissions | dom-contribution, dom-player-session, dom-round | comp-frontend-ui, comp-contribution-intake, comp-player-session, comp-world-repo |
| feat-round-status | show the current round, countdown, stage | dom-round | comp-frontend-ui, comp-world-repo |
| feat-round-scheduling | rounds open and close by time | dom-round | comp-backend-server, comp-round-lifecycle, comp-git-storage |
| feat-admin-round-console | admin creates, opens, closes rounds; reads contributions | dom-round, dom-contribution | comp-frontend-ui, comp-admin-api, comp-round-lifecycle, comp-contribution-intake |
| feat-round-export | frozen contributions exported for devion workseed | dom-round, dom-contribution | comp-contribution-intake, comp-round-lifecycle |
| feat-world-read-api | public world metadata and game document | dom-world-content | comp-world-repo, comp-backend-server |
| feat-player-session | anonymous session on demand | dom-player-session | comp-player-session, comp-frontend-ui |
| feat-art-generation | regenerate placeholder art and manifest | dom-asset | comp-art-pipeline, comp-asset-manifest |
| feat-repo-guards | repo hygiene checks in tests | none | comp-repo-guards |

Entry points per feature: `.context/features.md`.

## Scan meta
- Head: `88b548e031f10b25e850515e69ee8c9d1abf3d15`
- Mode: delta

## Unknowns
- Whether the UI honours the 8-item inventory limit; the UI shows 6 slots (see `comp-game-core`).
- Which actor moves a round past CLOSED (ANALYZING … PUBLISHING). The table exists; no caller in this repo.
- How devion workseed receives the frozen export. No HTTP route in `server.go`.
- Whether any consumer uses `GET /api/v1/worlds/{id}/game`. No frontend caller.
- Whether production uses the Node loaders `loadWorld` and `loadManifestFile`. Only tests call them.
- The intended round storage layout. Writers and readers disagree (see Gaps).
- Whether the repo-root `context.md` should exist. The guard tests read it, and it is not tracked at HEAD.

## Gaps
- Round read path mismatch: `world.Repo.CurrentRound` reads `<repo>/rounds/`, but `round.FileStore` writes `<repo>/worlds/<w>/rounds/`. With the layout the writer uses, `GET /api/v1/worlds/{id}/round/current` returns 404 and submissions get "world not found". The world tests use the `<repo>/rounds/` layout.
- `config.example.yaml` `content_dir: game/content` does not exist; world YAML is at `game/src/content/worlds/`.
- Config fields `git.remote_url`, `git.token` and `hosting.*` are loaded but no backend code reads them.
- Tracked tool output at HEAD: `backend/server`, `backend/tmp/`, `game/frontend/tmp-vite.log`, `.vite/vitest/results.json`. No code reads them.
- Duplicate audio: `game/frontend/public/assets/worlds/the-boys-room/audio/ambient-room.wav` is byte-identical to the `game/public/assets/` copy. It is not served; Vite `publicDir` is `game/public`.

## Scan meta
- Tip: `3d4f4a4c2f8f81b643a07a1143cefbb0b9e81de7`
