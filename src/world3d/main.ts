/**
 * Lanterns of Aelmoor in 3D: walk the whole overworld and every town, keep, dungeon and site
 * it leads to, rebuilt in three.js from the game's own maps, tiles and character sprites.
 */
import * as THREE from 'three';
import { Actor, DIR_RC, NPC_ROWS } from './actors';
import { hasMusic, loadFont, loadImage, loadWorld } from './assets';
import { MapScene, buildMapScene } from './mapScene';
import { createStage, worldInfo } from './stage';
import { Place, Ui } from './ui';
import { MapDef, NpcDef } from './types';

const HALF_PI = Math.PI / 2;

interface Chest {
    row: number;
    col: number;
    kind: string;
    contents: string;
    group: THREE.Group;
    lid: THREE.Object3D;
    open: boolean;
    anim: number;
}

const pretty = (id: string): string => id.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const FALLBACK_LINES: Record<string, string[]> = {
    innkeeper: [ 'Welcome to the traveler\'s inn.', 'Rest here, and the lantern will burn brighter on the morrow.' ],
    weaponsmith: [ 'Steel forged for these dark days.' ],
    armorer: [ 'Mail and plate, hammered by lantern-light.' ],
    itemshop: [ 'Herbs, torches, ward oil. All a traveler needs.' ],
    guardian: [ 'None pass without facing me!' ],
    tyrant: [ 'So, the last lantern comes to me at last.' ],
};

const linesFor = (npc: NpcDef): string[] => {
    if (npc.lines.length) return npc.lines;
    const key = Object.keys(FALLBACK_LINES).find((k) => npc.name.toLowerCase().includes(k));
    return key ? FALLBACK_LINES[key] : [ 'May the lantern light thy road, traveler.' ];
};

const musicFor = (def: MapDef, region: string | undefined): string => {
    if (def.name === 'overworld') {
        const fields = [ 'elderwood', 'frostmarch', 'greypeak', 'saltreach', 'sandspire', 'silverhaven', 'thornwood', 'verdantdeep' ];
        if (region && fields.includes(region)) return `field_${region}`;
        return region === 'duskmoor' ? 'overworld_dusk' : 'overworld';
    }
    const l = `${def.name} ${def.label}`.toLowerCase();
    if (l.includes('gatehall')) return 'gatehall';
    if (l.includes('castle') || l.includes('keep')) return 'castle';
    if (/town|village|brecconary|garinham|kol|farm|camp|port/.test(l)) return 'town';
    if (/cave|mine|warren/.test(l)) return 'cave';
    return 'dungeon';
};

export const startExplore = async(): Promise<void> => {
    const app = document.getElementById('w3d')!;
    const loading = document.getElementById('w3d-loading');
    const [ world, atlasImg, npcImg, heroImg ] = await Promise.all([
        loadWorld(), loadImage('tiles', 'res/tiles.png'), loadImage('npcs', 'res/npcs.png'), loadImage('hero', 'res/hero.png'), loadFont(),
    ]);

    // ------------------------------------------------------------------ renderer and shared art
    const stage = createStage(app, atlasImg, npcImg, heroImg);
    const { renderer, camera, scene, res, npcSheet, heroSheet, chestBaseGeo, chestLidGeo, material } = stage;

    const ui = new Ui(app);
    if (!hasMusic()) ui.hideButton('music');

    // ------------------------------------------------------------------ world lookups
    const { regionOf: regionName, zoneAt, originOf } = worldInfo(world);

    const places: Place[] = [];
    for (const lm of world.landmarks) {
        places.push({ name: lm.name, sub: lm.kind.toUpperCase(), region: regionName(lm.region)?.name ?? lm.region, map: lm.map, row: lm.row, col: lm.col });
    }
    for (const s of world.sites) {
        places.push({ name: s.name, sub: `${s.kind.toUpperCase()} · LV ${s.level}`, region: regionName(s.region)?.name ?? s.region, map: s.map, row: s.row, col: s.col });
    }
    const regionOrder = world.regions.map((r) => r.name);
    places.sort((a, b) => regionOrder.indexOf(a.region) - regionOrder.indexOf(b.region) || a.name.localeCompare(b.name));
    ui.setPlaces(places);

    // ------------------------------------------------------------------ state
    const cache = new Map<string, MapScene>();
    let current: MapScene | undefined;
    let npcs: Actor[] = [];
    let chests: Chest[] = [];
    const hero = new Actor(heroSheet, true, 0, 0, 0);
    scene.add(hero.root);
    const opened = new Set<string>();
    try {
        (JSON.parse(localStorage.getItem('w3d-opened') ?? '[]') as string[]).forEach((k) => opened.add(k));
    } catch {
        // storage is optional
    }
    const params = new URLSearchParams(location.search);
    let worldTime = params.has('time') ? parseFloat(params.get('time')!) : 0.4;
    let yaw = params.has('yaw') ? parseFloat(params.get('yaw')!) : 0;
    let targetYaw = yaw;
    let dist = 19;
    let mapMode = false;
    let fly = false;
    let busy = false;
    let lastRegion = '';
    const music = new Audio();
    music.loop = true;
    music.volume = 0.45;
    let musicOn = false;
    let musicTrack = '';
    const keys = new Set<string>();

    const tileIndex = (row: number, col: number) => row * current!.def.width + col;
    const inBounds = (row: number, col: number) => !!current && row >= 0 && col >= 0 && row < current.def.height && col < current.def.width;

    const playMusic = (track: string) => {
        musicTrack = track;
        if (!musicOn) return;
        const src = `res/audio/${track}.m4a`;
        if (!music.src.endsWith(src)) {
            music.src = src;
            void music.play().catch(() => {});
        }
    };

    const blocked = (row: number, col: number, ignore?: Actor): boolean => {
        if (!inBounds(row, col)) return true;
        const i = tileIndex(row, col);
        const shape = current!.info[i].shape;
        if (fly && ignore === hero) return shape === 'void';
        if (current!.def.solid.charCodeAt(i) === 49) return true;
        if (hero !== ignore && hero.row === row && hero.col === col) return true;
        if (npcs.some((n) => n !== ignore && n.row === row && n.col === col)) return true;
        return chests.some((c) => c.row === row && c.col === col);
    };

    const clearSpot = (row: number, col: number): { row: number; col: number } => {
        if (!current) return { row, col };
        const onWarp = (r: number, c: number) => current!.def.warps.some((w) => r >= w.r0 && r < w.r0 + w.rows && c >= w.c0 && c < w.c0 + w.cols);
        if (!blocked(row, col, hero) && !onWarp(row, col) || current.def.name !== 'overworld') return { row, col };
        for (let radius = 1; radius < 6; radius++) {
            for (const [ dr, dc ] of [ [ 1, 0 ], [ 0, 1 ], [ 0, -1 ], [ -1, 0 ], [ 1, 1 ], [ 1, -1 ], [ -1, 1 ], [ -1, -1 ] ]) {
                const r = row + dr * radius;
                const c = col + dc * radius;
                if (!blocked(r, c, hero) && !onWarp(r, c)) return { row: r, col: c };
            }
        }
        return { row, col };
    };

    const fadeTo = (opacity: number) => new Promise<void>((resolve) => {
        ui.fade.style.opacity = String(opacity);
        setTimeout(resolve, 260);
    });

    const loadMap = async(name: string, row: number, col: number, fade = true): Promise<void> => {
        const def = world.maps[name];
        if (!def) {
            ui.showToast('The way is sealed.');
            return;
        }
        busy = true;
        if (fade) await fadeTo(1);
        if (current) scene.remove(current.group);
        npcs.forEach((n) => {
            scene.remove(n.root);
            n.dispose();
        });
        chests.forEach((c) => scene.remove(c.group));
        let ms = cache.get(name);
        if (!ms) {
            ms = buildMapScene(def, world, res);
            cache.set(name, ms);
            // keep the overworld and the last few places built
            const keysInCache = [ ...cache.keys() ].filter((k) => k !== 'overworld' && k !== name);
            while (keysInCache.length > 4) {
                const old = keysInCache.shift()!;
                cache.get(old)!.dispose();
                cache.delete(old);
            }
        }
        current = ms;
        scene.add(ms.group);
        npcs = def.npcs.filter((n) => !n.name.startsWith('chest')).map((n) => {
            const a = new Actor(npcSheet, false, NPC_ROWS[n.type.toUpperCase()] ?? 2, n.row, n.col, n);
            a.place(n.row, n.col, ms.standH[n.row * def.width + n.col] ?? 0);
            scene.add(a.root);
            return a;
        });
        const chestDefs = [ ...def.chests ];
        ms.info.forEach((inf, i) => {
            const r = Math.floor(i / def.width);
            const c = i % def.width;
            if (inf.prop === 'chestTile' && !chestDefs.some((d) => d.row === r && d.col === c)) chestDefs.push({ row: r, col: c, kind: 'empty', contents: '' });
        });
        chests = chestDefs.map((d) => {
            const group = new THREE.Group();
            const base = new THREE.Mesh(chestBaseGeo, material);
            const pivot = new THREE.Group();
            pivot.position.set(0, 0.24, 0.18);
            const lid = new THREE.Mesh(chestLidGeo, material);
            pivot.add(lid);
            base.castShadow = true;
            group.add(base, pivot);
            group.position.set(d.col + 0.5, ms.standH[d.row * def.width + d.col] ?? 0, d.row + 0.5);
            const open = opened.has(`${name}:${d.row},${d.col}`);
            if (open) pivot.rotation.x = -1.9;
            scene.add(group);
            return { ...d, group, lid: pivot, open, anim: open ? 1 : 0 };
        });
        hero.place(row, col, 0);
        const spot = clearSpot(row, col);
        hero.place(spot.row, spot.col, ms.standH[spot.row * def.width + spot.col] ?? 0);
        stage.snap();
        hero.root.scale.setScalar(ms.overworld ? 0.88 : 1);
        const origin = originOf(name);
        const region = ms.overworld ? zoneAt(hero.row, hero.col).region : origin?.region;
        if (!ms.overworld) ui.showBanner(def.label, regionName(region ?? '')?.name ?? '');
        lastRegion = ms.overworld ? '' : lastRegion;
        playMusic(musicFor(def, region));
        if (fade) await fadeTo(0);
        busy = false;
    };

    const warpCheck = async() => {
        if (!current) return;
        const w = current.def.warps.find((x) => hero.row >= x.r0 && hero.row < x.r0 + x.rows && hero.col >= x.c0 && hero.col < x.c0 + x.cols);
        if (!w) return;
        if (!world.maps[w.map]) {
            ui.showToast('The way onward is sealed.');
            return;
        }
        // Entrances into generated maps go to the map's entry point, as DwGame.loadMapAtEntry does.
        const target = world.maps[w.map];
        const solidThere = target.solid.charCodeAt(w.row * target.width + w.col) === 49;
        if (target.entry && (current.overworld || solidThere)) {
            await loadMap(w.map, target.entry.row, target.entry.col);
        } else {
            await loadMap(w.map, w.row, w.col);
        }
    };

    const chestAt = (row: number, col: number) => chests.find((c) => c.row === row && c.col === col);
    const npcAt = (row: number, col: number) => npcs.find((n) => n.row === row && n.col === col);

    const interact = () => {
        if (ui.advance()) return;
        if (ui.talking || busy || !current) return;
        const [ dr, dc ] = DIR_RC[hero.dir];
        const r1 = hero.row + dr;
        const c1 = hero.col + dc;
        const chest = chestAt(r1, c1);
        if (chest) {
            if (chest.open) {
                ui.say('', [ 'The chest is empty.' ]);
                return;
            }
            chest.open = true;
            opened.add(`${current.def.name}:${chest.row},${chest.col}`);
            try {
                localStorage.setItem('w3d-opened', JSON.stringify([ ...opened ]));
            } catch {
                // fine
            }
            const found = chest.kind === 'gold' ? `${chest.contents} gold` : chest.kind === 'empty' || !chest.contents ? '' : pretty(chest.contents);
            ui.say('', [ found ? `Thou hast found ${found}!` : 'The chest is empty.' ]);
            return;
        }
        let npc = npcAt(r1, c1);
        if (!npc && inBounds(r1, c1)) {
            const i = tileIndex(r1, c1);
            const counter = current.info[i].prop === 'counter' || current.def.across.some((a) => a.row === r1 && a.col === c1);
            if (counter) npc = npcAt(r1 + dr, c1 + dc);
            const prop = current.info[i].prop;
            if (!npc && prop === 'sign') {
                const signs = new Map<number, string>([
                    [ 9, 'WEAPONS' ], [ 21, 'ARMOR' ], [ 10, 'INN' ], [ 22, 'INN' ], [ 140, 'ITEMS' ], [ 141, 'SMITHY' ],
                ]);
                ui.say('', [ `The sign reads: ${signs.get(current.def.tiles[i]) ?? 'SHOP'}.` ]);
                return;
            }
        }
        if (npc?.npc) {
            npc.dir = (hero.dir + 2) % 4;
            ui.say(pretty(npc.npc.name.replace(/_?\d+$/, '')).toUpperCase(), linesFor(npc.npc));
            return;
        }
        ui.showToast('There is no one there.');
    };

    // ------------------------------------------------------------------ input
    const heldDir = (): number | undefined => {
        let screen: number | undefined;
        if (keys.has('ArrowUp') || keys.has('KeyW')) screen = 0;
        else if (keys.has('ArrowDown') || keys.has('KeyS')) screen = 2;
        else if (keys.has('ArrowLeft') || keys.has('KeyA')) screen = 3;
        else if (keys.has('ArrowRight') || keys.has('KeyD')) screen = 1;
        else if (ui.touchDir.y < 0) screen = 0;
        else if (ui.touchDir.y > 0) screen = 2;
        else if (ui.touchDir.x < 0) screen = 3;
        else if (ui.touchDir.x > 0) screen = 1;
        if (screen === undefined) return undefined;
        const q = (Math.round(yaw / HALF_PI) % 4 + 4) % 4;
        return (screen - q + 4) % 4;
    };

    const timeLabel = () => {
        const t = (worldTime % 1 + 1) % 1;
        return t < 0.25 || t >= 0.8 ? 'NIGHT' : t < 0.36 ? 'DAWN' : t < 0.68 ? 'DAY' : 'DUSK';
    };
    ui.setButton('time', timeLabel());

    const toggleMapMode = (on = !mapMode) => {
        mapMode = on;
        ui.setButton('map', mapMode ? 'BACK' : 'MAP', mapMode);
    };

    const actions: Record<string, () => void> = {
        time: () => {
            worldTime = (Math.floor(worldTime * 4 + 0.01) + 1) / 4 + 0.15;
            ui.setButton('time', timeLabel());
        },
        map: () => {
            toggleMapMode();
        },
        travel: () => {
            ui.showTravel(!ui.travelOpen);
        },
        look: () => {
            hero.sheetRow = (hero.sheetRow + 1) % 8;
        },
        fly: () => {
            fly = !fly;
            ui.setButton('fly', fly ? 'FLY' : 'WALK', fly);
            ui.showToast(fly ? 'Flying: walls and water no longer stop thee.' : 'Back on foot.');
        },
        music: () => {
            musicOn = !musicOn;
            ui.setButton('music', 'MUSIC', musicOn);
            if (musicOn) playMusic(musicTrack);
            else music.pause();
        },
        help: () => {
            ui.toggleHelp();
        },
    };
    ui.onButton = (id) => {
        actions[id]?.();
    };
    ui.onTouchAction = interact;
    ui.onTravel = (p) => {
        toggleMapMode(false);
        void loadMap('overworld', p.row, p.col).then(() => {
            ui.showBanner(p.name, `${p.sub} · ${p.region}`);
        });
    };

    addEventListener('keydown', (e) => {
        if (ui.travelOpen) {
            if (e.key === 'Escape') ui.showTravel(false);
            return;
        }
        keys.add(e.code);
        switch (e.code) {
            case 'KeyZ':
            case 'Space':
            case 'Enter':
            case 'KeyJ':
                e.preventDefault();
                if (!e.repeat) interact();
                break;
            case 'KeyQ':
                targetYaw += HALF_PI;
                break;
            case 'KeyE':
                targetYaw -= HALF_PI;
                break;
            case 'KeyM':
                actions.map();
                break;
            case 'KeyT':
                e.preventDefault();
                actions.travel();
                break;
            case 'KeyN':
                actions.time();
                break;
            case 'KeyL':
                actions.look();
                break;
            case 'KeyF':
                actions.fly();
                break;
            case 'Escape':
                toggleMapMode(false);
                break;
            case 'Equal':
            case 'NumpadAdd':
                dist = Math.max(6, dist - 2);
                break;
            case 'Minus':
            case 'NumpadSubtract':
                dist = Math.min(60, dist + 2);
                break;
            default:
                if (e.code.startsWith('Arrow')) e.preventDefault();
        }
    });
    addEventListener('keyup', (e) => keys.delete(e.code));
    addEventListener('blur', () => {
        keys.clear();
    });

    let drag: { x: number; y: number; moved: number } | undefined;
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => {
        drag = { x: e.clientX, y: e.clientY, moved: 0 };
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        drag.moved += Math.abs(dx) + Math.abs(e.clientY - drag.y);
        drag.x = e.clientX;
        drag.y = e.clientY;
        yaw -= dx * 0.006;
        targetYaw = yaw;
    });
    canvas.addEventListener('pointerup', (e) => {
        const wasClick = drag && drag.moved < 6;
        drag = undefined;
        if (!wasClick || !mapMode || !current) return;
        // world map: click a spot to jump there
        const ndc = new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        const ray = new THREE.Raycaster();
        ray.setFromCamera(ndc, camera);
        const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
        if (!hit) return;
        const row = Math.floor(hit.z);
        const col = Math.floor(hit.x);
        if (!inBounds(row, col)) return;
        const spot = fly ? { row, col } : clearSpot(row, col);
        if (!fly && blocked(spot.row, spot.col, hero)) {
            ui.showToast('Thou canst not stand there.');
            return;
        }
        hero.place(spot.row, spot.col, current.standH[tileIndex(spot.row, spot.col)]);
        toggleMapMode(false);
    });
    canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        dist = Math.min(mapMode ? 260 : 60, Math.max(6, dist * (1 + Math.sign(e.deltaY) * 0.12)));
    }, { passive: false });

    // ------------------------------------------------------------------ start position
    // Start on the road between Lanternhold Keep and Elderwood Village, where the story begins.
    const startDef = world.maps[params.get('map') ?? 'overworld'] ?? world.maps.overworld;
    const isOverworld = startDef.name === 'overworld';
    const startRow = params.has('row') ? parseInt(params.get('row')!, 10) : isOverworld ? 52 : startDef.entry?.row ?? Math.floor(startDef.height / 2);
    const startCol = params.has('col') ? parseInt(params.get('col')!, 10) : isOverworld ? 48 : startDef.entry?.col ?? Math.floor(startDef.width / 2);
    await loadMap(startDef.name, startRow, startCol, false);
    if (params.has('dist')) dist = parseFloat(params.get('dist')!);
    if (params.get('mapmode') === '1') toggleMapMode(true);
    if (params.get('fly') === '1') actions.fly();
    hero.dir = 2;
    loading?.classList.add('done');
    setTimeout(() => loading?.remove(), 900);
    ui.showBanner('LANTERNS OF AELMOOR', 'The world in three dimensions');
    setTimeout(() => {
        ui.hideHelpIfShown();
    }, 14000);

    // debugging / screenshots
    (window as unknown as Record<string, unknown>).w3d = {
        goto: (map: string, row: number, col: number) => loadMap(map, row, col, false),
        setTime: (t: number) => {
            worldTime = t;
        },
        setView: (y: number, d: number) => {
            yaw = targetYaw = y;
            dist = d;
        },
        world: world,
        info: () => ({ ...renderer.info.render, geometries: renderer.info.memory.geometries, hero: [ hero.row, hero.col, hero.dir ] }),
    };

    // ------------------------------------------------------------------ loop
    const clock = new THREE.Clock();
    let elapsed = 0;
    let frameCount = 0;

    const tick = () => {
        const dt = Math.min(0.05, clock.getDelta());
        elapsed += dt;
        frameCount++;
        if (!params.has('time')) worldTime += dt / 600;
        if (!current) return;
        const def = current.def;

        // hero movement
        if (!busy && !ui.talking && !ui.travelOpen && !mapMode) {
            if (!hero.moving) {
                const d = heldDir();
                if (d !== undefined) {
                    hero.dir = d;
                    const nr = hero.row + DIR_RC[d][0];
                    const nc = hero.col + DIR_RC[d][1];
                    if (!blocked(nr, nc, hero)) {
                        const ty = current.standH[tileIndex(nr, nc)];
                        hero.startStep(d, nr, nc, fly ? Math.max(ty, 0.05) : ty);
                    }
                }
            }
        }
        const wasMoving = hero.moving;
        const run = keys.has('ShiftLeft') || keys.has('ShiftRight');
        hero.update(hero.moving ? dt : 0, (run ? 9 : 5) * (fly ? 1.6 : 1));
        if (!hero.moving) hero.frame = Math.floor(elapsed * 2.5) % 2;
        if (wasMoving && !hero.moving && !fly) void warpCheck();

        // NPCs wander near home
        for (const n of npcs) {
            n.update(dt, 2.6);
            if (n.npc?.wanders && !n.moving && !ui.talking) {
                n.nextWander -= dt;
                if (n.nextWander <= 0) {
                    n.nextWander = 1.2 + Math.random() * 2.8;
                    const d = Math.floor(Math.random() * 4);
                    const nr = n.row + DIR_RC[d][0];
                    const nc = n.col + DIR_RC[d][1];
                    if (Math.abs(nr - n.homeRow) + Math.abs(nc - n.homeCol) <= 4 && !blocked(nr, nc, n)) {
                        n.startStep(d, nr, nc, current.standH[tileIndex(nr, nc)]);
                    } else {
                        n.dir = d;
                    }
                }
            }
        }
        for (const c of chests) {
            if (c.open && c.anim < 1) {
                c.anim = Math.min(1, c.anim + dt * 2.5);
                c.lid.rotation.x = -1.9 * (1 - (1 - c.anim) ** 3);
            }
        }

        // camera, lighting, atmosphere and the frame itself
        yaw += (targetYaw - yaw) * Math.min(1, dt * 8);
        const zone = current.overworld ? zoneAt(hero.row, hero.col) : undefined;
        const biome = zone?.biome ?? (current.outdoor ? '' : 'dungeon');
        hero.root.visible = !mapMode || frameCount % 40 < 30;

        // HUD
        if (zone) {
            const region = regionName(zone.region);
            ui.setLocation(zone.name, `${region?.name ?? ''} · LV ${zone.levels[0]}–${zone.levels[1]}`);
            if (zone.region !== lastRegion) {
                if (lastRegion) ui.showBanner(region?.name ?? zone.region, `Act ${region?.act ?? 1} · Levels ${region?.levels[0] ?? 1}–${region?.levels[1] ?? 1}`);
                lastRegion = zone.region;
                playMusic(musicFor(def, zone.region));
            }
        } else {
            const origin = originOf(def.name);
            ui.setLocation(def.label, origin ? regionName(origin.region)?.name ?? '' : '');
        }
        if (frameCount % 3 === 0) {
            ui.drawMinimap(current.minimap, hero.row, hero.col, current.overworld,
                npcs.map((n) => ({ row: n.row, col: n.col, color: '#7fd0ff' })));
        }
        ui.update(dt);
        stage.frame({ dt, elapsed, current, hero, npcs, worldTime, yaw, dist, mapMode, biome });
    };
    renderer.setAnimationLoop(tick);
};
