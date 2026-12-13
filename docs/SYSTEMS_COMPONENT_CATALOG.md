# Aelmoor systems and component catalog

This repository already contains a substantial integrated game: campaign and map logic, classic menu-driven battles, real-time field combat, character creation, equipment, professions, companions, mounts, pets, housing, guilds, guild bank, mail, world events, dungeons, raids, rifts, seasons, multiplayer relay, chat, trade, group finder, and the 8-bit MMO menu renderer.

This catalog is an orientation map, not a claim that every online service is authoritative or production-hosted.

## Core runtime

- `src/app/dw/DwGame.ts`: main game lifecycle and screen orchestration.
- `src/app/dw/ActionBattle.ts`, `BattleState.ts`, `systems/actionCombat.ts`, `systems/fieldCombat.ts`: combat runtime and battle rules.
- `src/app/dw/ExtMenu.ts`, `ExtMenus.ts`, `ui/WowMenuView.ts`: menu state, menu definitions and 8-bit MMO presentation.
- `src/app/dw/aelmoor/`: campaign-specific data and systems.
- `src/app/dw/multiplayer/`: peer session, protocol and overlays.
- `src/app/dw/engine/`: engine adapters and map-script interfaces.

## Existing gameplay domains

| Domain | Main implementation |
|---|---|
| Character, stats, jobs, talents | `systems/characters.ts`, `stats.ts`, `jobs.ts`, `talents.ts` |
| Gear, sockets, forge, relics | `systems/gear.ts`, `forge.ts`, `sockets.ts`, `legendaries.ts`, `talismans.ts` |
| Professions and crafting | `systems/professions.ts`, `aelmoor/crafting.ts` |
| Factions and reputation | `systems/factions.ts` |
| Companions and mounts | `systems/companions.ts` |
| Pets and pet battles | `aelmoor/pets.ts`, `Social.ts` |
| Guilds and guild bank | `aelmoor/guild.ts`, `guildBank.ts`, `guildOps.ts` |
| Housing and mailbox | `aelmoor/housing.ts`, `mail.ts` |
| World events and hunts | `aelmoor/worldEvents.ts`, `worldHunts.ts` |
| Dungeons, raids, towers, trials | `systems/instances.ts`, `bosses.ts`, `groupFinder.ts` |
| Seasonal and endgame progression | `systems/seasons.ts`, `endgameSystems.ts`, `progression.ts` |
| Chat, trading, auction house, social | `Social.ts`, `aelmoor/social.ts`, `multiplayer/` |

## Added reusable components

### Collection journal — `systems/collections.ts`

Account-save-friendly collection state for appearances, mounts, pets, recipes, titles and discoveries. Includes idempotent unlocks, deterministic merges, category completion and searchable menu data. Connect its state to the existing account persistence layer before treating unlocks as synchronized across devices.

### Rotating challenge board — `systems/challengeBoard.ts`

Deterministic daily and weekly challenge selection, event-driven progress, completion checks and one-time reward claims. The game loop should call `recordChallengeProgress` after the corresponding validated gameplay event, then persist `ChallengeBoardState` in the save.

## Validation

Run:

```bash
npm run tsc
npm run lint
npm test
npm run build
```

The new modules are pure TypeScript and deliberately do not access browser storage, network services or server authority. Integrate persistence and multiplayer synchronization through the existing save/account and realm layers.
