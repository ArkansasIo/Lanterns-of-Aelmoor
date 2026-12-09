/**
 * Exports every map of the Aelmoor overworld and the places it leads to (hand-made maps, region
 * towns, region dungeons, all generated sites and the Gatehall) into one compact JSON file for
 * the 3D world viewer (world3d.html).
 *
 * It runs the game's own map builders, so the 3D world has exactly the same layouts, NPCs,
 * warps and dialogue as the 2D game. Run with:
 *
 *     npx vitest run tools/world3d/exportWorld.spec.ts --coverage.enabled=false
 *
 * Output: public/res/world3d/world3d.json
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import worldJson from '../../public/res/world.json';
import equipmentJson from '../../public/res/equipment.json';
import territoriesJson from '../../public/res/enemyTerritories.json';
import { WorldData, SITES, REGIONS, setWorldData } from '@/app/dw/systems/world';
import { buildGeneratedMap } from '@/app/dw/aelmoor/maps';
import { DUNGEONS, TOWNS } from '@/app/dw/aelmoor/regions';
import { createStoryState } from '@/app/dw/aelmoor/story';
import type { DwGame } from '@/app/dw/DwGame';
import { Brecconary } from '@/app/dw/mapLogic/brecconary';
import { ErdricksCave1 } from '@/app/dw/mapLogic/erdricksCave1';
import { ErdricksCave2 } from '@/app/dw/mapLogic/erdricksCave2';
import { Garinham } from '@/app/dw/mapLogic/garinham';
import { Kol } from '@/app/dw/mapLogic/kol';
import { Overworld } from '@/app/dw/mapLogic/overworld';
import { TantegelCastle } from '@/app/dw/mapLogic/tantegelCastle';

const ROOT = resolve(__dirname, '../..');
const HAND_MADE = [ 'overworld', 'brecconary', 'garinham', 'kol', 'tantegelCastle', 'tantegelCastleUpstairs', 'erdricksCave1', 'erdricksCave2' ];

interface RawObject { name: string; type: string; x: number; y: number; width: number; height: number; properties?: { name: string; value: unknown }[] }
interface RawLayer { name: string; type: string; data?: number[]; objects?: RawObject[] }
interface RawMap { width: number; height: number; layers: RawLayer[] }

/** A forgiving stand-in for anything the dialogue code reads off the game. */
const anything = (): unknown => {
    const fn = (): unknown => proxy;
    const proxy: unknown = new Proxy(fn, {
        get: (t, key) => {
            if (key === Symbol.toPrimitive) return (hint: string) => hint === 'number' ? 1 : 'adventurer';
            if (key === 'then') return undefined;
            if (key === 'length') return 0;
            return proxy;
        },
        apply: () => proxy,
    });
    return proxy;
};

const fakeGame = (): DwGame => {
    const assets: Record<string, unknown> = { equipment: equipmentJson, enemyTerritories: territoriesJson };
    const base = { assets: { get: (k: string) => assets[k] }, maps: {}, story: createStoryState(), heroLook: 0 };
    return new Proxy(base, { get: (t, k: string) => k in t ? (t as Record<string, unknown>)[k] : anything() }) as unknown as DwGame;
};

/** Pulls the plain lines out of a conversation (strings, segments, choices). */
const flattenText = (t: unknown, out: string[] = [], depth = 0): string[] => {
    if (depth > 4 || out.length > 12 || t === null || t === undefined) return out;
    if (typeof t === 'string') {
        out.push(t);
    } else if (Array.isArray(t)) {
        t.forEach((x) => flattenText(x, out, depth + 1));
    } else if (typeof t === 'object') {
        const o = t as Record<string, unknown>;
        if (typeof o.text === 'string') out.push(o.text);
        if (typeof o.introText === 'string') out.push(o.introText);
        if (Array.isArray(o.choices) && o.choices.every((c) => typeof c === 'object' && c && 'text' in c)) {
            out.push(`[ ${(o.choices as { text: string }[]).map((c) => c.text).join(' / ')} ]`);
        }
    }
    return out;
};

const talkLines = (gen: ((g: DwGame) => unknown) | undefined, game: DwGame): string[] => {
    if (!gen) return [];
    try {
        return flattenText(gen(game)).map((s) => s.replace(/\\w\{hero\.name\}/g, 'lantern-bearer').replace(/\\w\{[^}]*\}/g, '…'))
            .filter((s) => s.trim() && !s.includes('[object'));
    } catch {
        return [];
    }
};

const prop = (o: RawObject, name: string): string | undefined => {
    const v = o.properties?.find((p) => p.name === name)?.value;
    return v === undefined ? undefined : typeof v === 'string' ? v : JSON.stringify(v);
};

/** Compact map: tile indices (0-based, -1 empty), solidity bitmask string, objects. */
const compact = (name: string, label: string, raw: RawMap, talks: Record<string, (g: DwGame) => unknown>, entry?: { row: number; col: number }) => {
    const game = fakeGame();
    const layer = (n: string) => raw.layers.find((l) => l.name === n);
    const base = layer('tileLayer')?.data ?? [];
    const top = layer('tileLayer2')?.data;
    const coll = layer('collisionLayer')?.data ?? [];
    const tiles = base.map((g, i) => {
        const t = top && top[i] > 0 ? top[i] : g;
        return t > 0 && t < 361 ? t - 1 : -1;
    });
    const solid = coll.map((c) => c ? '1' : '0').join('');
    const objs = layer('npcLayer')?.objects ?? [];
    const chests = objs.filter((o) => o.type === 'chest').map((o) => ({
        row: Math.floor(o.y / 16), col: Math.floor(o.x / 16), kind: prop(o, 'contentType') ?? 'item', contents: prop(o, 'contents') ?? '',
    }));
    const across = objs.filter((o) => o.type === 'talkAcross').map((o) => ({ row: Math.floor(o.y / 16), col: Math.floor(o.x / 16) }));
    const npcs = objs.filter((o) => !o.type || o.type === 'npc').map((o) => ({
        name: o.name, type: (prop(o, 'type') ?? 'man_blue').toLowerCase(),
        row: Math.floor(o.y / 16), col: Math.floor(o.x / 16),
        wanders: prop(o, 'wanders') === 'true', dir: prop(o, 'dir'),
        lines: talkLines(talks[o.name], game),
    }));
    const warps = (layer('warpLayer')?.objects ?? []).filter((o) => o.type === 'warp' && prop(o, 'map')).map((o) => ({
        name: o.name, map: prop(o, 'map')!, row: parseInt(prop(o, 'row') ?? '0', 10), col: parseInt(prop(o, 'col') ?? '0', 10),
        r0: Math.floor(o.y / 16), c0: Math.floor(o.x / 16), rows: Math.max(1, Math.round(o.height / 16)), cols: Math.max(1, Math.round(o.width / 16)),
    }));
    const out: Record<string, unknown> = { name, label, width: raw.width, height: raw.height, tiles, solid, npcs, chests, across, warps };
    if (entry) out.entry = entry;
    if (name === 'overworld') {
        out.zoneLayer = layer('zoneLayer')?.data?.map((v) => v ? v - 434 : -1);
        out.areaLayer = layer('areaLayer')?.data?.map((v) => v ? v - 446 : -1);
    }
    return out;
};

it('exports the 3D world', () => {
    setWorldData(worldJson as unknown as WorldData);
    const maps: Record<string, unknown> = {};
    const logic: Record<string, unknown> = {
        overworld: new Overworld(), brecconary: new Brecconary(), garinham: new Garinham(), kol: new Kol(),
        tantegelCastle: new TantegelCastle(), erdricksCave1: new ErdricksCave1(), erdricksCave2: new ErdricksCave2(),
    };
    const world = worldJson as unknown as { landmarks: { name: string; map: string }[] };
    const labelFor = (map: string) => world.landmarks.find((l) => l.map === map)?.name ?? SITES.find((s) => s.map === map)?.name ??
        TOWNS.find((t) => t.map === map)?.name ?? map;
    for (const name of HAND_MADE) {
        const raw = JSON.parse(readFileSync(resolve(ROOT, `public/res/maps/${name}.json`), 'utf8')) as RawMap;
        const talks = (logic[name] as { conversationMap?: Record<string, (g: DwGame) => unknown> } | undefined)?.conversationMap ?? {};
        maps[name] = compact(name, name === 'overworld' ? 'AELMOOR' : labelFor(name), raw, talks);
    }
    const generated = [
        ...TOWNS.map((t) => t.map),
        ...DUNGEONS.filter((d) => d.prefix !== 'erdricksCave').flatMap((d) => Array.from({ length: d.floors }, (u, i) => `${d.prefix}${i + 1}`)),
        ...SITES.flatMap((s) => s.floors ? Array.from({ length: s.floors }, (u, i) => `site${s.id}_f${i + 1}`) : [ s.map ]),
        'gatehall',
    ];
    const overworldTargets = (maps.overworld as { warps: { map: string }[] }).warps.map((w) => w.map);
    const queue = [ ...generated, ...overworldTargets ];
    const seen = new Set<string>([ ...HAND_MADE ]);
    while (queue.length) {
        const name = queue.shift()!;
        if (seen.has(name)) continue;
        seen.add(name);
        const gen = buildGeneratedMap(fakeGame(), name);
        if (!gen) continue;
        const dungeon = DUNGEONS.find((d) => name.startsWith(d.prefix));
        const floor = /(\d+)$/.exec(name)?.[1];
        const label = dungeon ? `${dungeon.name} ${floor ? `B${floor}` : ''}`.trim() : labelFor(name.replace(/_f\d+$/, '_f1')) + (/_f(\d+)$/.test(name) ? ` · ${/_f(\d+)$/.exec(name)![1]}` : '');
        const m = compact(name, label, gen.data as unknown as RawMap, gen.talks, gen.entry);
        maps[name] = m;
        // Follow warps to the places these maps lead to (zone dungeons, raids, the first Tower floors).
        for (const w of m.warps as { map: string }[]) {
            const tower = /^tower(\d+)$/.exec(w.map);
            if (!seen.has(w.map) && (!tower || parseInt(tower[1], 10) <= 10) && !/^(rift|sky)/.test(w.map)) queue.push(w.map);
        }
    }
    const out = {
        version: 1,
        regions: REGIONS, zones: (worldJson as unknown as { zones: { name: string; region: string; biome: string; levels: number[]; row: number; col: number }[] }).zones
            .map((z) => ({ name: z.name, region: z.region, biome: z.biome, levels: z.levels, row: z.row, col: z.col })),
        landmarks: world.landmarks, sites: SITES, kingdoms: (worldJson as { kingdoms: unknown }).kingdoms,
        duskBarrier: (worldJson as { duskBarrier: unknown }).duskBarrier,
        maps,
    };
    mkdirSync(resolve(ROOT, 'public/res/world3d'), { recursive: true });
    writeFileSync(resolve(ROOT, 'public/res/world3d/world3d.json'), JSON.stringify(out));
    console.log(`exported ${Object.keys(maps).length} maps`);
    expect(Object.keys(maps).length).toBeGreaterThan(300);
}, 120000);
