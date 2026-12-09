/**
 * Play Lanterns of Aelmoor in 3D. The real game engine runs underneath on its own canvas: it
 * owns every rule, screen and save (title, character creation, the COMMAND menu and all its
 * submenus, battles, shops, inns, doors, stairs, chests, cutscenes). While the hero roams, the
 * engine leaves its map layer transparent (DwGame.world3d) and this module draws the live map,
 * hero, NPCs and chests in 3D underneath the engine's HUD and windows.
 */
import { FadeOutInState } from 'gtp';
import * as THREE from 'three';
import { Actor } from './actors';
import { loadFont, loadImage, loadWorld } from './assets';
import { MapScene, buildMapScene } from './mapScene';
import { createStage, worldInfo } from './stage';
import { MapDef } from './types';
import { BattleTransitionState } from '@/app/dw/BattleTransitionState';
import { DwGame } from '@/app/dw/DwGame';
import { DwMap } from '@/app/dw/DwMap';
import { LoadingState } from '@/app/dw/LoadingState';
import { toRowAndColumn } from '@/app/dw/LocationString';
import { Npc } from '@/app/dw/Npc';
import { getNpcSpriteRow } from '@/app/dw/NpcType';
import { RoamingState } from '@/app/dw/RoamingState';
import { MINUTES_PER_DAY } from '@/app/dw/aelmoor/features';
import { installEmbedFocus, installErrorReporter } from '@/app/dw/embedHelpers';
import { controllers } from '@/app/dw/engine/systems/input/Controllers';

const HALF_PI = Math.PI / 2;

interface ChestView {
    group: THREE.Group;
    lid: THREE.Object3D;
    opening: number;
    gone: boolean;
}

/** Quick hash of a map's tile layers, so opened doors and changed tiles rebuild the scene. */
const signature = (map: DwMap): number => {
    let h = 2166136261;
    for (const name of [ 'tileLayer', 'tileLayer2' ]) {
        const data = map.getLayerIfExists(name)?.data;
        if (!Array.isArray(data)) continue;
        for (let i = 0; i < data.length; i++) {
            h = Math.imul(h ^ data[i] + i, 16777619);
        }
    }
    return h >>> 0;
};

/** The live engine map as the 3D builder's map description. */
const liveDef = (map: DwMap, game: DwGame, label: string): MapDef => {
    const base = map.getLayer('tileLayer').data as number[];
    const top = map.getLayerIfExists('tileLayer2')?.data as number[] | undefined;
    const coll = map.getLayer('collisionLayer').data as number[];
    // the collision layer also marks where the hero and NPCs stand; those tiles are floor
    const occupied = new Set<number>([ game.hero.mapRow * map.width + game.hero.mapCol,
        ...map.npcs.map((n) => n.mapRow * map.width + n.mapCol) ]);
    return {
        name: map.name, label, width: map.width, height: map.height,
        tiles: base.map((g, i) => {
            const t = top && top[i] > 0 ? top[i] : g;
            return t > 0 && t < 361 ? t - 1 : -1;
        }),
        solid: coll.map((v, i) => v && !occupied.has(i) ? '1' : '0').join(''),
        npcs: [], chests: [], across: [], warps: [],
    };
};

export const startPlay = async(): Promise<void> => {
    document.documentElement.classList.add('w3d-play');
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'css/dw.css';
    document.head.prepend(css);

    // The real game, booted exactly as src/app/dw.ts does.
    const game = new DwGame({ parent: 'parent', scale: 3, width: 1200, height: 800, keyRefreshMillis: 300, targetFps: 60 });
    game.setState(new LoadingState(game));
    controllers.install(game);
    installEmbedFocus();
    installErrorReporter(game);
    if (new URLSearchParams(location.search).has('debug')) {
        (window as unknown as { aelmoorGame: DwGame }).aelmoorGame = game;
    }
    game.start();

    const host = document.getElementById('w3d')!;
    const [ world, atlasImg, npcImg, heroImg ] = await Promise.all([
        loadWorld(), loadImage('tiles', 'res/tiles.png'), loadImage('npcs', 'res/npcs.png'), loadImage('hero', 'res/hero.png'), loadFont(),
    ]);
    document.getElementById('w3d-loading')?.remove();
    const stage = createStage(host, atlasImg, npcImg, heroImg);
    const info = worldInfo(world);
    const canvas3d = stage.renderer.domElement;

    let enabled = localStorage.getItem('w3d-view') !== '2d';
    let yaw = 0;
    let targetYaw = 0;
    let dist = 17;
    const quadrant = () => (Math.round(targetYaw / HALF_PI) % 4 + 4) % 4;
    const roaming = () => {
        const s = game.state as unknown;
        return s instanceof RoamingState && (s as unknown as { substate: string }).substate === 'ROAMING';
    };

    // Arrow keys, the touch d-pad, gamepad and mouse-walk all move relative to the camera.
    const im = game.inputManager;
    const raw = [ im.up.bind(im), im.right.bind(im), im.down.bind(im), im.left.bind(im) ];
    const turn = () => enabled && roaming() ? quadrant() : 0;
    im.up = (clear?: boolean) => raw[turn() % 4](clear);
    im.right = (clear?: boolean) => raw[(1 + turn()) % 4](clear);
    im.down = (clear?: boolean) => raw[(2 + turn()) % 4](clear);
    im.left = (clear?: boolean) => raw[(3 + turn()) % 4](clear);

    // ------------------------------------------------------------------ 3D controls
    const bar = document.createElement('div');
    bar.className = 'w3d-playbar';
    const buttons: [ string, string, () => void ][] = [
        [ '◀', 'Turn the camera left ( , )', () => {
            targetYaw += HALF_PI;
        } ],
        [ '▶', 'Turn the camera right ( . )', () => {
            targetYaw -= HALF_PI;
        } ],
        [ '−', 'Zoom out ( - )', () => {
            dist = Math.min(40, dist + 3);
        } ],
        [ '+', 'Zoom in ( = )', () => {
            dist = Math.max(7, dist - 3);
        } ],
        [ enabled ? '2D' : '3D', 'Switch between the 3D world and the classic 2D view (F3)', () => {
            setEnabled(!enabled);
        } ],
    ];
    const toggleBtn: HTMLButtonElement[] = [];
    for (const [ label, title, run ] of buttons) {
        const b = document.createElement('button');
        b.className = 'w3d-btn';
        b.textContent = label;
        b.title = title;
        b.addEventListener('click', (e) => {
            e.preventDefault();
            run();
            b.blur();
            game.canvas.focus();
        });
        bar.append(b);
        toggleBtn.push(b);
    }
    document.body.append(bar);

    const setEnabled = (on: boolean) => {
        enabled = on;
        game.world3d = on;
        toggleBtn[4].textContent = on ? '2D' : '3D';
        for (const b of toggleBtn.slice(0, 4)) b.disabled = !on;
        try {
            localStorage.setItem('w3d-view', on ? '3d' : '2d');
        } catch {
            // optional
        }
    };
    setEnabled(enabled);

    addEventListener('keydown', (e) => {
        if (e.code === 'F3') {
            e.preventDefault();
            setEnabled(!enabled);
            return;
        }
        if (!enabled || !(game.state instanceof RoamingState)) return;
        switch (e.code) {
            case 'Comma':
            case 'BracketLeft':
                targetYaw += HALF_PI;
                break;
            case 'Period':
            case 'BracketRight':
                targetYaw -= HALF_PI;
                break;
            case 'Minus':
            case 'NumpadSubtract':
                dist = Math.min(40, dist + 3);
                break;
            case 'Equal':
            case 'NumpadAdd':
                dist = Math.max(7, dist - 3);
                break;
            default:
        }
    }, true);

    // ------------------------------------------------------------------ live scene
    const hero = new Actor(stage.heroSheet, true, 0, 0, 0);
    stage.scene.add(hero.root);
    const npcViews = new Map<Npc, Actor>();
    const chestViews = new Map<string, ChestView>();
    let current: MapScene | undefined;
    let currentSig = 0;
    let frameCount = 0;
    const clock = new THREE.Clock();
    let elapsed = 0;

    const clearActors = () => {
        npcViews.forEach((a) => {
            stage.scene.remove(a.root);
            a.dispose();
        });
        npcViews.clear();
        chestViews.forEach((c) => stage.scene.remove(c.group));
        chestViews.clear();
    };

    const heightAt = (row: number, col: number): number => {
        if (!current) return 0;
        const { width, height } = current.def;
        const at = (r: number, c: number) => current!.standH[Math.min(height - 1, Math.max(0, r)) * width + Math.min(width - 1, Math.max(0, c))];
        const r0 = Math.floor(row);
        const c0 = Math.floor(col);
        const fr = row - r0;
        const fc = col - c0;
        const top = at(r0, c0) * (1 - fc) + at(r0, c0 + 1) * fc;
        const bottom = at(r0 + 1, c0) * (1 - fc) + at(r0 + 1, c0 + 1) * fc;
        return Math.max(-0.1, top * (1 - fr) + bottom * fr);
    };

    const syncScene = (map: DwMap) => {
        const sig = frameCount % 20 === 0 || map.name !== current?.def.name ? signature(map) : currentSig;
        if (map.name === current?.def.name && sig === currentSig) return;
        if (current) {
            stage.scene.remove(current.group);
            current.dispose();
        }
        if (map.name !== current?.def.name) clearActors();
        const label = world.maps[map.name]?.label ?? map.name;
        current = buildMapScene(liveDef(map, game, label), world, stage.res);
        currentSig = sig;
        stage.scene.add(current.group);
        hero.root.scale.setScalar(current.overworld ? 0.88 : 1);
        stage.snap();
    };

    const syncActors = (map: DwMap) => {
        const ts = game.getTileSize();
        const h = game.hero;
        hero.sheetRow = game.heroLook % 8;
        hero.row = h.mapRow + h.yOffs / ts;
        hero.col = h.mapCol + h.xOffs / ts;
        hero.dir = h.direction;
        hero.y = heightAt(hero.row, hero.col);
        hero.frame = h.isMoving() ? Math.floor(elapsed * 6) % 2 : Math.floor(elapsed * 2.5) % 2;

        const live = new Set<Npc>();
        for (const npc of map.npcs) {
            if (npc.mapRow < 0 || npc.mapCol < 0) continue;
            live.add(npc);
            let a = npcViews.get(npc);
            if (!a) {
                a = new Actor(stage.npcSheet, false, getNpcSpriteRow(npc.type), npc.mapRow, npc.mapCol);
                npcViews.set(npc, a);
                stage.scene.add(a.root);
            }
            a.row = npc.mapRow + npc.yOffs / ts;
            a.col = npc.mapCol + npc.xOffs / ts;
            a.dir = npc.direction;
            a.y = heightAt(a.row, a.col);
            a.frame = Math.floor(elapsed * 3) % 2;
        }
        npcViews.forEach((a, npc) => {
            if (!live.has(npc)) {
                stage.scene.remove(a.root);
                a.dispose();
                npcViews.delete(npc);
            }
        });

        // Chests: closed ones from the engine; a taken chest opens its lid and stays open.
        const present = new Set<string>();
        map.chests.forEach((chest) => {
            present.add(chest.location);
            if (chestViews.has(chest.location)) return;
            const { row, col } = toRowAndColumn(chest.location);
            const group = new THREE.Group();
            const base = new THREE.Mesh(stage.chestBaseGeo, stage.material);
            base.castShadow = true;
            const pivot = new THREE.Group();
            pivot.position.set(0, 0.24, 0.18);
            pivot.add(new THREE.Mesh(stage.chestLidGeo, stage.material));
            group.add(base, pivot);
            group.position.set(col + 0.5, heightAt(row, col), row + 0.5);
            stage.scene.add(group);
            chestViews.set(chest.location, { group, lid: pivot, opening: 0, gone: false });
        });
        chestViews.forEach((c, loc) => {
            if (!present.has(loc)) c.gone = true;
            if (c.gone && c.opening < 1) {
                c.opening = Math.min(1, c.opening + 0.06);
                c.lid.rotation.x = -1.9 * (1 - (1 - c.opening) ** 3);
            }
        });
        return [ ...npcViews.values() ];
    };

    /** States where the hero is out in the world (the engine's windows draw over the 3D view). */
    const inWorld = () => {
        const s = game.state as unknown;
        return s instanceof RoamingState || s instanceof BattleTransitionState || s instanceof FadeOutInState;
    };

    const tick = () => {
        const dt = Math.min(0.05, clock.getDelta());
        elapsed += dt;
        frameCount++;
        let map: DwMap | undefined;
        try {
            map = game.getMap();
        } catch {
            map = undefined;
        }
        const show = enabled && !!map && inWorld();
        canvas3d.style.visibility = show ? 'visible' : 'hidden';
        bar.classList.toggle('hidden', !roaming());
        if (!show || !map) return;
        syncScene(map);
        if (!current) return;
        const npcs = syncActors(map);
        yaw += (targetYaw - yaw) * Math.min(1, dt * 8);
        const story = game.story as { clock?: number } | undefined;
        const minutes = story?.clock ?? 8 * 60;
        const worldTime = (minutes % MINUTES_PER_DAY + MINUTES_PER_DAY) % MINUTES_PER_DAY / MINUTES_PER_DAY;
        const dark = !!map.propertiesByName.get('requiresTorch');
        const lanternReach = game.getGlowSteps() > 0 ? 1 : game.getUsingTorch() ? 0.6 : dark ? 0.12 : 0.8;
        const biome = current.overworld ? info.zoneAt(hero.row, hero.col).biome : current.outdoor ? '' : 'dungeon';
        stage.frame({ dt, elapsed, current, hero, npcs, worldTime, yaw, dist, mapMode: false, biome, lanternReach, dark });
    };
    stage.renderer.setAnimationLoop(tick);
};
