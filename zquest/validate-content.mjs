import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const readJson = async (name) => JSON.parse(await readFile(path.join(root, 'content', name), 'utf8'));
const [world, quests, encounters, items] = await Promise.all([
  readJson('world.json'),
  readJson('quests.json'),
  readJson('encounters.json'),
  readJson('items.json'),
]);

const errors = [];
const assert = (condition, message) => { if (!condition) errors.push(message); };
const unique = (values) => new Set(values).size === values.length;

assert(world.schemaVersion === 1, 'Unsupported world schema version.');
assert(world.regions.length === 12, 'Expected exactly twelve campaign regions.');
assert(unique(world.regions.map((region) => region.id)), 'Region IDs must be unique.');
assert(unique(world.regions.map((region) => region.codexPage)), 'Codex page IDs must be unique.');
assert(quests.questline.length === 12, 'Expected twelve campaign quest entries.');
assert(encounters.regionalBosses.length === 12, 'Expected twelve regional tyrants.');
assert(encounters.regionalBosses.every((boss) => world.regions.some((region) => region.id === boss.region)), 'Every boss must reference a known region.');
assert(encounters.regionalBosses.every((boss) => world.regions.some((region) => region.id === boss.region && region.codexPage === boss.codexPage)), 'Every boss must award its region matching Codex page.');
assert(world.campaign.bridgeUnlockPages === 11, 'The Dusk Bridge must require eleven Codex pages.');
assert(quests.globalGates.some((gate) => gate.id === 'dusk-bridge' && gate.condition === 'codexPages >= 11'), 'Missing Dusk Bridge progression gate.');
assert(items.startingLoadout.some((item) => item.id === 'last-light-lantern'), 'Missing the campaign starting lantern.');

if (errors.length) {
  for (const error of errors) console.error(`FAIL: ${error}`);
  process.exitCode = 1;
} else {
  console.log('Lanterns of Aelmoor ZQuest content validation passed.');
  console.log(`Validated ${world.regions.length} regions, ${quests.questline.length} quests, ${encounters.regionalBosses.length} tyrants, and ${items.startingLoadout.length} starting items.`);
}
