# Lanterns of Aelmoor — ZQuest Classic content source

This directory is the first native ZQuest Classic content-authoring pack for Lanterns of Aelmoor. It preserves the campaign as structured source data for building a native quest in ZQuest Editor.

## Engine boundary

The current browser game is built with the TypeScript Arklight Engine. ZQuest Classic is a separate C++/Allegro engine with its own editor, quest format, and ZScript runtime. It is not an npm package or a drop-in replacement for the browser runtime.

This pack does not claim that JSON files are a compiled .qst quest. A native .qst must be authored and saved with ZQuest Editor, then tested with ZQuest Player. These files are the content-authoring inputs for that work.

## Source files

- content/world.json — world settings, region progression, towns, dungeons, tyrants, Codex pages, and frontier zones.
- content/quests.json — opening campaign, region completion, page recovery, bridge gate, and ending objectives.
- content/encounters.json — regional boss and encounter source data.
- content/items.json — starter equipment, consumables, and campaign relics.

## Native quest assembly

1. Install or build ZQuest Classic from https://github.com/ArkansasIo/ZQuestClassic. Follow its docs/building.md when compiling from source.
2. Open ZQuest Editor and create a new quest titled Lanterns of Aelmoor. Use a 16-pixel tile workflow.
3. Recreate the browser game's 200×160 overworld as native ZQuest screens. The browser map JSON is not a native quest map.
4. Create region hubs, dungeons, secrets, warps, enemy definitions, boss rooms, and item definitions from the JSON source files.
5. Implement custom behavior in ZScript using the language version supported by the target ZQuest Classic release.
6. Save the native quest as LanternsOfAelmoor.qst in this directory and test it in ZQuest Player.
7. Validate web-player support separately; the ZQuest web version is experimental.

## Compatibility and licensing

ZQuest Classic is GPL-3.0-or-later; retain its license and attribution with distributed engine builds. This content pack is authored separately and does not copy engine implementation code.

## Status

Content source pack created; native quest assembly is still required. No compiled .qst is included yet. The existing Vite browser game remains on the Arklight runtime until a separately tested native quest build is available.
