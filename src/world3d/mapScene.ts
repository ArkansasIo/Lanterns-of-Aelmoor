/**
 * Turns one exported map into a 3D scene: raised terrain wearing the original tiles, voxel
 * trees and mountains, buildings for landmarks and furniture for interiors, glows and labels.
 */
import * as THREE from 'three';
import { MeshBuilder, crystal, graves, hill, mountain, tree } from './geometry';
import { Glow, interiorProp, landmarkModel } from './models';
import { TileInfo, hash2, interiorTile, isOutdoorMap, overworldTile } from './tiles';
import { MapDef, WorldDef } from './types';

export interface SharedResources {
    atlas: THREE.Texture;
    material: THREE.Material;
    waterMaterial: THREE.Material;
    lavaMaterial: THREE.Material;
    glowTexture: THREE.Texture;
    tileColors: string[];
}

export interface MapScene {
    def: MapDef;
    group: THREE.Group;
    /** Height the hero stands at on each tile. */
    standH: Float32Array;
    info: TileInfo[];
    outdoor: boolean;
    overworld: boolean;
    glowMaterials: THREE.PointsMaterial[];
    labels: { sprite: THREE.Sprite; row: number; col: number; major: boolean }[];
    minimap: HTMLCanvasElement;
    /** Biome at each overworld tile (for fog, particles). */
    biomeAt?: (row: number, col: number) => string;
    dispose: () => void;
}

const DIRS: [ number, number ][] = [ [ -1, 0 ], [ 1, 0 ], [ 0, -1 ], [ 0, 1 ] ];

const sideQuad = (b: MeshBuilder, dir: number, r: number, c: number, lo: number, hi: number, tile: number, shade: number) => {
    const sub = { u0: 0, v0: Math.max(0, 1 - (hi - lo)), u1: 1, v1: 1 };
    switch (dir) {
        case 0: // north
            b.quad([ c + 1, lo, r ], [ c, lo, r ], [ c, hi, r ], [ c + 1, hi, r ], tile, shade * 0.78, sub);
            break;
        case 1: // south
            b.quad([ c, lo, r + 1 ], [ c + 1, lo, r + 1 ], [ c + 1, hi, r + 1 ], [ c, hi, r + 1 ], tile, shade * 0.95, sub);
            break;
        case 2: // west
            b.quad([ c, lo, r ], [ c, lo, r + 1 ], [ c, hi, r + 1 ], [ c, hi, r ], tile, shade * 0.74, sub);
            break;
        default: // east
            b.quad([ c + 1, lo, r + 1 ], [ c + 1, lo, r ], [ c + 1, hi, r ], [ c + 1, hi, r + 1 ], tile, shade * 0.86, sub);
    }
};

/** Draws side faces in unit-high slices so tall walls repeat their tile rather than stretch it. */
const sides = (b: MeshBuilder, dir: number, r: number, c: number, lo: number, hi: number, tile: number, shade: number) => {
    let top = hi;
    while (top - lo > 1.001) {
        sideQuad(b, dir, r, c, top - 1, top, tile, shade);
        top -= 1;
    }
    if (top > lo + 0.001) sideQuad(b, dir, r, c, lo, top, tile, shade);
};

const textSprite = (text: string, color: string, major: boolean): THREE.Sprite => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d')!;
    const px = major ? 28 : 22;
    ctx.font = `${px}px Aelmoor, monospace`;
    const w = Math.ceil(ctx.measureText(text).width) + 16;
    c.width = w;
    c.height = px + 14;
    ctx.font = `${px}px Aelmoor, monospace`;
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(6,8,16,0.95)';
    ctx.strokeText(text, 8, c.height / 2);
    ctx.fillStyle = color;
    ctx.fillText(text, 8, c.height / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false });
    const s = new THREE.Sprite(mat);
    const k = major ? 0.00085 : 0.0007;
    s.scale.set(c.width * k, c.height * k, 1);
    s.center.set(0.5, 0);
    s.renderOrder = 10;
    return s;
};

const glowPoints = (glows: Glow[], tex: THREE.Texture): { points: THREE.Points[]; materials: THREE.PointsMaterial[] } => {
    const buckets = [ 0.45, 0.75, 1.2 ];
    const points: THREE.Points[] = [];
    const materials: THREE.PointsMaterial[] = [];
    buckets.forEach((size, bi) => {
        const set = glows.filter((g) => {
            const nearest = buckets.reduce((best, s, i) => Math.abs(s - g.size) < Math.abs(buckets[best] - g.size) ? i : best, 0);
            return nearest === bi;
        });
        if (!set.length) return;
        const pos = new Float32Array(set.length * 3);
        const col = new Float32Array(set.length * 3);
        const c = new THREE.Color();
        set.forEach((g, i) => {
            pos.set([ g.x, g.y, g.z ], i * 3);
            c.setHex(g.color);
            col.set([ c.r, c.g, c.b ], i * 3);
        });
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const mat = new THREE.PointsMaterial({
            size: size * 1.4, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
        });
        const p = new THREE.Points(geo, mat);
        p.renderOrder = 5;
        points.push(p);
        materials.push(mat);
    });
    return { points, materials };
};

const mesh = (b: MeshBuilder, material: THREE.Material, shadows: boolean): THREE.Mesh | undefined => {
    if (b.empty) return undefined;
    const m = new THREE.Mesh(b.build(), material);
    m.castShadow = shadows;
    m.receiveShadow = true;
    return m;
};

export const buildMapScene = (def: MapDef, world: WorldDef, res: SharedResources): MapScene => {
    const overworld = def.name === 'overworld';
    const W = def.width;
    const H = def.height;
    const solidAt = (i: number) => def.solid.charCodeAt(i) === 49;
    const info: TileInfo[] = def.tiles.map((t, i) => overworld ? overworldTile(t) : interiorTile(t, solidAt(i)));
    const outdoor = overworld || isOutdoorMap(def.tiles);

    // Floor under props/landmarks: the most common flat neighbour.
    const groundFor = (r: number, c: number, fallback: number): number => {
        const counts = new Map<number, number>();
        for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
                const rr = r + dr;
                const cc = c + dc;
                if (rr < 0 || cc < 0 || rr >= H || cc >= W) continue;
                const n = info[rr * W + cc];
                if (n.shape === 'flat' || n.shape === 'forest') counts.set(n.top, (counts.get(n.top) ?? 0) + 1);
            }
        }
        let best = fallback;
        let bestN = 0;
        counts.forEach((n, t) => {
            if (n > bestN) {
                best = t;
                bestN = n;
            }
        });
        return best;
    };

    const baseH = new Float32Array(W * H);
    const standH = new Float32Array(W * H);
    info.forEach((inf, i) => {
        let h = inf.h;
        if (inf.shape === 'hill') h = 0.16;
        if (inf.shape === 'prop') h = 0;
        if (inf.shape === 'void') h = overworld ? -0.3 : -2;
        baseH[i] = h;
        standH[i] = inf.shape === 'hill' ? 0.4 : inf.shape === 'mountain' ? h + 0.9 : inf.shape === 'prop' || inf.shape === 'wall' || inf.shape === 'block' ? inf.h : Math.max(h, inf.shape === 'water' ? -0.1 : h);
    });

    const terrain = new MeshBuilder();
    const scenery = new MeshBuilder();
    const water = new MeshBuilder();
    const lava = new MeshBuilder();
    const glows: Glow[] = [];
    const edge = overworld ? -0.3 : -2;

    const PAD = overworld ? 0 : 10;
    for (let r = -PAD; r < H + PAD; r++) {
        for (let c = -PAD; c < W + PAD; c++) {
            const inside = r >= 0 && c >= 0 && r < H && c < W;
            const i = Math.min(H - 1, Math.max(0, r)) * W + Math.min(W - 1, Math.max(0, c));
            const inf = info[i];
            if (!inside && (inf.shape === 'prop' || inf.shape === 'landmark')) continue;
            if (inf.shape === 'void') continue;
            const h = baseH[i];
            const shade = 0.95 + hash2(r, c, 7) * 0.08;
            const cx = c + 0.5;
            const cz = r + 0.5;
            let top = inf.top;
            if (inf.shape === 'landmark') top = groundFor(r, c, 26);
            if (inf.shape === 'prop') top = groundFor(r, c, 0);
            const target = inf.shape === 'water' ? water : inf.shape === 'lava' ? lava : terrain;
            if (inf.shape !== 'prop') {
                target.quad([ c, h, r + 1 ], [ c + 1, h, r + 1 ], [ c + 1, h, r ], [ c, h, r ], top, shade);
            }
            for (let d = 0; d < 4; d++) {
                const rr = r + DIRS[d][0];
                const cc = c + DIRS[d][1];
                const nh = overworld ? rr < 0 || cc < 0 || rr >= H || cc >= W ? edge : baseH[rr * W + cc]
                    : rr < -PAD || cc < -PAD || rr >= H + PAD || cc >= W + PAD ? edge : baseH[Math.min(H - 1, Math.max(0, rr)) * W + Math.min(W - 1, Math.max(0, cc))];
                if (nh < h - 0.001) {
                    sides(target === terrain ? terrain : target, d, r, c, nh, h, inf.side, 1);
                }
            }
            const seed = overworld ? 1 : def.name.length;
            switch (inf.shape) {
                case 'mountain':
                    mountain(scenery, inf.top, cx, cz, h, seed, !overworld);
                    break;
                case 'hill':
                    hill(terrain, inf.top, cx, cz, h, 0.4);
                    break;
                case 'forest':
                    tree(scenery, inf.tree!, cx, cz, h, seed);
                    if (overworld && inf.tree === 'oak' && hash2(r, c, 3) < 0.55) {
                        tree(scenery, 'oak', cx + 0.28, cz - 0.24, h, seed + 5, 0.7);
                    }
                    break;
                case 'prop':
                    if (overworld) {
                        terrain.quad([ c, h, r + 1 ], [ c + 1, h, r + 1 ], [ c + 1, h, r ], [ c, h, r ], inf.top, shade);
                        if (inf.prop === 'crystal') {
                            crystal(scenery, cx, cz, h, seed);
                            if (hash2(r, c, 9) < 0.15) glows.push({ x: cx, y: h + 0.4, z: cz, color: 0x8fe4ff, size: 0.45 });
                        } else {
                            graves(scenery, cx, cz, h, seed + c);
                        }
                    } else {
                        interiorProp(scenery, inf.prop!, inf.top, top, cx, cz, 0, glows, seed + i);
                    }
                    break;
                case 'lava':
                    if (hash2(r, c, 11) < 0.06) glows.push({ x: cx, y: h + 0.2, z: cz, color: 0xff6a2a, size: 0.75 });
                    break;
                default:
                    break;
            }
        }
    }

    // Overworld buildings: every landmark and site gets a model.
    const labels: MapScene['labels'] = [];
    const group = new THREE.Group();
    const biomeAt = overworld ? biomeLookup(world) : undefined;
    if (overworld) {
        const placed = new Set<number>();
        const place = (row: number, col: number, kind: string, name: string, major: boolean) => {
            const i = row * W + col;
            if (placed.has(i)) return;
            placed.add(i);
            const y = Math.max(0.05, baseH[i]);
            landmarkModel(scenery, kind, def.tiles[i], col + 0.5, row + 0.5, y, biomeAt!(row, col), glows, i);
            const s = textSprite(name, major ? '#ffd27a' : '#e8e2cf', major);
            s.position.set(col + 0.5, y + (major ? 1.6 : 1.15), row + 0.5);
            labels.push({ sprite: s, row, col, major });
            group.add(s);
        };
        for (const lm of world.landmarks) place(lm.row, lm.col, lm.kind, lm.name, lm.kind === 'town' || lm.kind === 'keep');
        for (const s of world.sites) place(s.row, s.col, s.kind, s.name, s.kind === 'town');
        info.forEach((inf, i) => {
            if (inf.shape === 'landmark' && !placed.has(i)) {
                placed.add(i);
                landmarkModel(scenery, '', def.tiles[i], i % W + 0.5, Math.floor(i / W) + 0.5, 0.05, biomeAt!(Math.floor(i / W), i % W), glows, i);
            }
        });
        // The Dusk Barrier around Duskmoor.
        const db = world.duskBarrier;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(7, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
            uniforms: { uTime: { value: 0 } },
            vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vY = position.y; gl_Position = projectionMatrix*mv; }',
            fragmentShader: 'uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vY; void main(){ float f = pow(1.0-abs(dot(vN,vV)),2.5); float band = 0.5+0.5*sin(vY*3.0-uTime*1.5); gl_FragColor = vec4(vec3(0.55,0.3,1.0)*(f*0.55+band*0.05), 1.0); }',
        }));
        dome.name = 'duskDome';
        dome.position.set(db.col + 0.5, -0.2, db.row + 0.5);
        group.add(dome);
        glows.push({ x: db.col + 0.5, y: 3, z: db.row + 0.5, color: 0xa070ff, size: 1.2 });
    }

    for (const m of [ mesh(terrain, res.material, false), mesh(scenery, res.material, true), mesh(water, res.waterMaterial, false), mesh(lava, res.lavaMaterial, false) ]) {
        if (m) group.add(m);
    }
    const { points, materials } = glowPoints(glows, res.glowTexture);
    points.forEach((p) => group.add(p));

    // Minimap
    const minimap = document.createElement('canvas');
    minimap.width = W;
    minimap.height = H;
    const mctx = minimap.getContext('2d')!;
    mctx.fillStyle = '#05070c';
    mctx.fillRect(0, 0, W, H);
    for (let i = 0; i < W * H; i++) {
        const t = def.tiles[i];
        if (t < 0 || t === 23) continue;
        mctx.fillStyle = res.tileColors[t] ?? '#000';
        mctx.fillRect(i % W, Math.floor(i / W), 1, 1);
        if (!overworld && info[i].shape === 'wall') {
            mctx.fillStyle = 'rgba(0,0,0,0.45)';
            mctx.fillRect(i % W, Math.floor(i / W), 1, 1);
        }
    }
    if (overworld) {
        mctx.fillStyle = '#ffd27a';
        for (const lm of world.landmarks) mctx.fillRect(lm.col - 1, lm.row - 1, 3, 3);
    }

    return {
        def, group, standH, info, outdoor, overworld, glowMaterials: materials, labels, minimap, biomeAt,
        dispose: () => {
            group.traverse((o) => {
                if (o instanceof THREE.Mesh) {
                    (o.geometry as THREE.BufferGeometry).dispose();
                } else if (o instanceof THREE.Points) {
                    (o.geometry as THREE.BufferGeometry).dispose();
                }
                if (o instanceof THREE.Sprite) {
                    const m = o.material;
                    m.map?.dispose();
                    m.dispose();
                }
            });
            materials.forEach((m) => {
                m.dispose();
            });
        },
    };
};

/** Biome of the zone nearest to each overworld tile. */
const biomeLookup = (world: WorldDef): (row: number, col: number) => string => {
    const cache = new Map<number, string>();
    return (row, col) => {
        const key = row * 1000 + col;
        const hit = cache.get(key);
        if (hit) return hit;
        let best = 'grassland';
        let bestD = Infinity;
        for (const z of world.zones) {
            const d = (z.row - row) ** 2 + (z.col - col) ** 2;
            if (d < bestD) {
                bestD = d;
                best = z.biome;
            }
        }
        cache.set(key, best);
        return best;
    };
};
