/**
 * Buildings for the overworld's towns, keeps, caves and shrines, and furniture for interiors.
 * Everything is built from boxes wearing tiles from tiles.png, so the models share the pixel
 * art's palette and texel size.
 */
import { MeshBuilder, V3, crystal, graves, mul, tree } from './geometry';
import { PropKind, T, hash2 } from './tiles';

export interface Glow {
    x: number;
    y: number;
    z: number;
    color: number;
    size: number;
}

export const LANTERN = 0xffb347;
const EMBER = 0xff6a2a;
const ARCANE = 0xa070ff;
const FROST = 0x8fe4ff;

interface Palette {
    wall: number;
    roof: number;
    trim: number;
    snowRoof?: boolean;
    flat?: boolean;
}

const paletteFor = (biome: string): Palette => {
    switch (biome) {
        case 'desert':
        case 'badlands':
            return { wall: T.sandstone, roof: T.sandFloor, trim: T.woodFloor, flat: true };
        case 'tundra':
            return { wall: T.woodFloor, roof: T.snow, trim: T.iceWall, snowRoof: true };
        case 'swamp':
            return { wall: T.mossyWall, roof: 109, trim: T.woodFloor };
        case 'volcanic':
            return { wall: 115, roof: T.lavaRock, trim: T.cryptWall };
        case 'dusk':
            return { wall: T.duskWall, roof: T.duskFloor, trim: T.cryptWall };
        case 'jungle':
            return { wall: T.vineWall, roof: 77, trim: T.templeFloor };
        case 'crystal':
            return { wall: T.crystalWall, roof: T.crystalFloor, trim: T.stoneFloor };
        case 'blight':
            return { wall: T.cryptWall, roof: T.boneFloor, trim: T.woodFloor };
        case 'coast':
            return { wall: 129, roof: T.roof, trim: 128 };
        default:
            return { wall: T.woodFloor, roof: T.roof, trim: T.wall };
    }
};

/** A small house: walls, a door, a lit window and a gabled (or flat) roof. */
const house = (b: MeshBuilder, x: number, z: number, y: number, w: number, d: number, h: number, p: Palette, glows: Glow[]) => {
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    const z0 = z - d / 2;
    const z1 = z + d / 2;
    b.box(x0, y, z0, x1, y + h, z1, p.roof, p.wall);
    b.box(x0 - 0.02, y, z0 - 0.02, x1 + 0.02, y + 0.06, z1 + 0.02, p.trim, p.trim, 0.8);
    // door + window on the south face
    b.quad([ x - 0.06, y, z1 + 0.005 ], [ x + 0.06, y, z1 + 0.005 ], [ x + 0.06, y + h * 0.62, z1 + 0.005 ], [ x - 0.06, y + h * 0.62, z1 + 0.005 ], T.door, 0.9,
        { u0: 0.2, v0: 0, u1: 0.8, v1: 1 });
    const wx = x0 + w * 0.22;
    b.quad([ wx - 0.04, y + h * 0.45, z1 + 0.006 ], [ wx + 0.04, y + h * 0.45, z1 + 0.006 ], [ wx + 0.04, y + h * 0.7, z1 + 0.006 ],
        [ wx - 0.04, y + h * 0.7, z1 + 0.006 ], 132, [ 1.6, 1.3, 0.8 ], { u0: 0.4, v0: 0.6, u1: 0.6, v1: 0.8 });
    glows.push({ x: wx, y: y + h * 0.58, z: z1 + 0.05, color: LANTERN, size: 0.35 });
    if (p.flat) {
        b.box(x0 - 0.03, y + h, z0 - 0.03, x1 + 0.03, y + h + 0.05, z1 + 0.03, p.roof, p.trim, 0.9);
    } else {
        b.gable(x0, z0, x1, z1, y + h, Math.min(w, d) * 0.45, p.roof, p.wall, p.snowRoof ? 1.05 : 1);
    }
};

const lanternPost = (b: MeshBuilder, x: number, z: number, y: number, glows: Glow[], h = 0.55) => {
    b.box(x - 0.025, y, z - 0.025, x + 0.025, y + h, z + 0.025, T.cryptWall, T.cryptWall, 0.6);
    b.box(x - 0.055, y + h, z - 0.055, x + 0.055, y + h + 0.11, z + 0.055, 132, 132, [ 1.7, 1.35, 0.7 ]);
    glows.push({ x, y: y + h + 0.06, z, color: LANTERN, size: 0.6 });
};

const castle = (b: MeshBuilder, cx: number, cz: number, y: number, wall: number, roof: number, glows: Glow[], glow = LANTERN, scale = 1) => {
    const s = scale;
    const hw = 0.62 * s;
    // curtain walls
    b.box(cx - hw, y, cz - hw, cx + hw, y + 0.42 * s, cz + hw, T.stoneFloor, wall, 0.95);
    // keep
    b.tallBox(cx - 0.28 * s, y, cz - 0.3 * s, cx + 0.28 * s, y + 1.05 * s, cz + 0.18 * s, T.stoneFloor, wall, 1);
    b.pyramid(cx, cz - 0.06 * s, y + 1.05 * s, y + 1.45 * s, 0.32 * s, roof);
    // corner towers with conical roofs
    for (const [ dx, dz ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ]) {
        const tx = cx + dx * hw;
        const tz = cz + dz * hw;
        b.box(tx - 0.13 * s, y, tz - 0.13 * s, tx + 0.13 * s, y + 0.72 * s, tz + 0.13 * s, T.stoneFloor, wall, 1);
        b.pyramid(tx, tz, y + 0.72 * s, y + 1.0 * s, 0.17 * s, roof);
    }
    // crenellations along the front wall
    for (let i = -2; i <= 2; i++) {
        const x = cx + i * 0.22 * s;
        b.box(x - 0.05 * s, y + 0.42 * s, cz + hw - 0.06 * s, x + 0.05 * s, y + 0.5 * s, cz + hw, wall, wall, 0.95);
    }
    // gate and banners
    b.quad([ cx - 0.12 * s, y, cz + hw + 0.005 ], [ cx + 0.12 * s, y, cz + hw + 0.005 ], [ cx + 0.12 * s, y + 0.3 * s, cz + hw + 0.005 ],
        [ cx - 0.12 * s, y + 0.3 * s, cz + hw + 0.005 ], 17, 0.95);
    for (const dx of [ -0.2, 0.2 ]) {
        b.quad([ cx + dx * s - 0.05, y + 0.6 * s, cz + 0.185 * s ], [ cx + dx * s + 0.05, y + 0.6 * s, cz + 0.185 * s ],
            [ cx + dx * s + 0.05, y + 0.95 * s, cz + 0.185 * s ], [ cx + dx * s - 0.05, y + 0.95 * s, cz + 0.185 * s ], T.carpet, 1.1);
    }
    glows.push({ x: cx, y: y + 0.75 * s, z: cz + 0.2 * s, color: glow, size: 0.5 * s });
    glows.push({ x: cx - 0.2 * s, y: y + 0.3 * s, z: cz + hw + 0.05, color: glow, size: 0.35 });
    glows.push({ x: cx + 0.2 * s, y: y + 0.3 * s, z: cz + hw + 0.05, color: glow, size: 0.35 });
};

const tower = (b: MeshBuilder, cx: number, cz: number, y: number, wall: number, glows: Glow[], h = 1.9, glow = LANTERN) => {
    b.tallBox(cx - 0.22, y, cz - 0.22, cx + 0.22, y + h, cz + 0.22, T.stoneFloor, wall, 1);
    b.box(cx - 0.28, y + h, cz - 0.28, cx + 0.28, y + h + 0.1, cz + 0.28, T.stoneFloor, wall, 0.9);
    for (const [ dx, dz ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ]) {
        b.box(cx + dx * 0.22 - 0.05, y + h + 0.1, cz + dz * 0.22 - 0.05, cx + dx * 0.22 + 0.05, y + h + 0.2, cz + dz * 0.22 + 0.05, wall, wall);
    }
    for (const yy of [ h * 0.45, h * 0.8 ]) {
        b.quad([ cx - 0.04, y + yy, cz + 0.225 ], [ cx + 0.04, y + yy, cz + 0.225 ], [ cx + 0.04, y + yy + 0.12, cz + 0.225 ], [ cx - 0.04, y + yy + 0.12, cz + 0.225 ],
            132, [ 1.6, 1.3, 0.8 ], { u0: 0.4, v0: 0.6, u1: 0.6, v1: 0.8 });
    }
    glows.push({ x: cx, y: y + h + 0.25, z: cz, color: glow, size: 0.7 });
};

const caveMouth = (b: MeshBuilder, cx: number, cz: number, y: number, mine: boolean, glows: Glow[]) => {
    b.pyramid(cx, cz - 0.1, y, y + 0.85, 0.62, T.mountain, 0.25, 0.9, T.mountain);
    b.quad([ cx - 0.2, y, cz + 0.38 ], [ cx + 0.2, y, cz + 0.38 ], [ cx + 0.16, y + 0.34, cz + 0.3 ], [ cx - 0.16, y + 0.34, cz + 0.3 ], 23, 0.2);
    if (mine) {
        b.box(cx - 0.25, y, cz + 0.36, cx - 0.19, y + 0.42, cz + 0.42, T.woodFloor, T.woodFloor, 0.8);
        b.box(cx + 0.19, y, cz + 0.36, cx + 0.25, y + 0.42, cz + 0.42, T.woodFloor, T.woodFloor, 0.8);
        b.box(cx - 0.28, y + 0.38, cz + 0.36, cx + 0.28, y + 0.44, cz + 0.42, T.woodFloor, T.woodFloor, 0.8);
        b.box(cx - 0.05, y, cz + 0.42, cx + 0.05, y + 0.02, cz + 0.62, T.cryptWall, T.cryptWall, 0.6);
    }
    lanternPost(b, cx + 0.32, cz + 0.42, y, glows, 0.3);
};

const shrine = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[]) => {
    b.box(cx - 0.4, y, cz - 0.4, cx + 0.4, y + 0.08, cz + 0.4, T.templeFloor, T.stoneFloor, 1);
    b.box(cx - 0.3, y + 0.08, cz - 0.3, cx + 0.3, y + 0.14, cz + 0.3, T.templeFloor, T.stoneFloor, 1.05);
    for (const [ dx, dz ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ]) {
        b.box(cx + dx * 0.24 - 0.04, y + 0.14, cz + dz * 0.24 - 0.04, cx + dx * 0.24 + 0.04, y + 0.7, cz + dz * 0.24 + 0.04, 135, 135, 1);
    }
    b.pyramid(cx, cz, y + 0.7, y + 0.95, 0.34, T.roof, 0, 1);
    b.box(cx - 0.06, y + 0.14, cz - 0.06, cx + 0.06, y + 0.38, cz + 0.06, 131, T.stoneFloor);
    b.box(cx - 0.07, y + 0.38, cz - 0.07, cx + 0.07, y + 0.52, cz + 0.07, 132, 132, [ 1.9, 1.5, 0.8 ]);
    glows.push({ x: cx, y: y + 0.46, z: cz, color: LANTERN, size: 1.1 });
};

const ruin = (b: MeshBuilder, cx: number, cz: number, y: number, seed: number) => {
    b.box(cx - 0.5, y, cz - 0.5, cx + 0.5, y + 0.05, cz + 0.5, T.mudFloor, T.mossyWall, 0.9);
    for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        const x = cx + Math.cos(a) * 0.36;
        const z = cz + Math.sin(a) * 0.36;
        const h = 0.25 + hash2(cx * 3 + i, cz, seed) * 0.8;
        b.box(x - 0.07, y, z - 0.07, x + 0.07, y + h, z + 0.07, T.mossyWall, T.mossyWall, 0.95);
    }
    b.box(cx - 0.4, y + 0.6, cz - 0.42, cx + 0.15, y + 0.7, cz - 0.3, T.mossyWall, T.mossyWall, 0.9);
    b.box(cx + 0.05, y, cz + 0.05, cx + 0.25, y + 0.1, cz + 0.2, T.mossyWall, T.mossyWall, 0.8);
};

const temple = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[]) => {
    let w = 0.62;
    let yy = y;
    for (let i = 0; i < 4; i++) {
        b.box(cx - w, yy, cz - w, cx + w, yy + 0.2, cz + w, T.templeFloor, T.vineWall, 1 - i * 0.03);
        yy += 0.2;
        w -= 0.12;
    }
    b.box(cx - 0.1, y, cz + 0.2, cx + 0.1, yy - 0.02, cz + 0.66, 7, T.templeFloor, 1);
    b.box(cx - 0.12, yy, cz - 0.12, cx + 0.12, yy + 0.22, cz + 0.12, 151, T.vineWall);
    glows.push({ x: cx, y: yy + 0.3, z: cz, color: 0x9dff9d, size: 0.8 });
};

const crypt = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[], seed: number) => {
    b.box(cx - 0.3, y, cz - 0.32, cx + 0.3, y + 0.5, cz + 0.2, T.cryptWall, T.cryptWall, 0.9);
    b.pyramid(cx, cz - 0.06, y + 0.5, y + 0.78, 0.34, T.cryptWall, 0, 0.85);
    b.quad([ cx - 0.1, y, cz + 0.205 ], [ cx + 0.1, y, cz + 0.205 ], [ cx + 0.1, y + 0.3, cz + 0.205 ], [ cx - 0.1, y + 0.3, cz + 0.205 ], 17, 0.8);
    graves(b, cx - 0.35, cz + 0.35, y, seed);
    graves(b, cx + 0.35, cz + 0.35, y, seed + 9);
    glows.push({ x: cx, y: y + 0.35, z: cz + 0.25, color: 0x9be7c4, size: 0.4 });
};

const farm = (b: MeshBuilder, cx: number, cz: number, y: number, p: Palette, glows: Glow[]) => {
    house(b, cx - 0.2, cz - 0.15, y, 0.5, 0.42, 0.34, { ...p, roof: T.carpet }, glows);
    for (let i = 0; i < 3; i++) {
        const z = cz + 0.18 + i * 0.12;
        b.box(cx + 0.08, y, z - 0.035, cx + 0.55, y + 0.06, z + 0.035, 144, 144, 1);
    }
    for (let i = 0; i < 5; i++) {
        const x = cx - 0.55 + i * 0.25;
        b.box(x - 0.02, y, cz + 0.55, x + 0.02, y + 0.18, cz + 0.59, T.woodFloor, T.woodFloor, 0.8);
    }
    b.box(cx - 0.55, y + 0.1, cz + 0.555, cx + 0.5, y + 0.14, cz + 0.585, T.woodFloor, T.woodFloor, 0.8);
};

const camp = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[]) => {
    for (const [ dx, dz ] of [ [ -0.28, -0.2 ], [ 0.3, -0.12 ] ]) {
        b.gable(cx + dx - 0.2, cz + dz - 0.17, cx + dx + 0.2, cz + dz + 0.17, y, 0.32, T.sandFloor, T.carpet, 1);
    }
    b.box(cx - 0.08, y, cz + 0.18, cx + 0.08, y + 0.05, cz + 0.32, 14, T.cryptWall, 0.7);
    glows.push({ x: cx, y: y + 0.14, z: cz + 0.25, color: EMBER, size: 0.75 });
};

const fort = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[]) => {
    for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        if (i === 3) continue;
        const x = cx + Math.cos(a) * 0.55;
        const z = cz + Math.sin(a) * 0.55;
        b.box(x - 0.07, y, z - 0.07, x + 0.07, y + 0.5, z + 0.07, T.woodFloor, T.woodFloor, 0.85);
        b.pyramid(x, z, y + 0.5, y + 0.6, 0.07, T.woodFloor, 0, 0.8);
    }
    tower(b, cx, cz - 0.1, y, T.woodFloor, glows, 0.9);
};

const portal = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[], color: number = ARCANE, tile: number = T.duskWall) => {
    b.box(cx - 0.45, y, cz - 0.08, cx - 0.3, y + 0.95, cz + 0.08, tile, tile, 1);
    b.box(cx + 0.3, y, cz - 0.08, cx + 0.45, y + 0.95, cz + 0.08, tile, tile, 1);
    b.box(cx - 0.5, y + 0.95, cz - 0.1, cx + 0.5, y + 1.1, cz + 0.1, tile, tile, 1.05);
    b.quad([ cx - 0.3, y, cz ], [ cx + 0.3, y, cz ], [ cx + 0.3, y + 0.95, cz ], [ cx - 0.3, y + 0.95, cz ], 94, [ 1.4, 1.1, 1.8 ]);
    b.quad([ cx + 0.3, y, cz ], [ cx - 0.3, y, cz ], [ cx - 0.3, y + 0.95, cz ], [ cx + 0.3, y + 0.95, cz ], 94, [ 1.4, 1.1, 1.8 ]);
    glows.push({ x: cx, y: y + 0.5, z: cz, color, size: 1.3 });
};

const spire = (b: MeshBuilder, cx: number, cz: number, y: number, tile: number, glows: Glow[], color: number, h = 1.8) => {
    b.box(cx - 0.36, y, cz - 0.36, cx + 0.36, y + 0.16, cz + 0.36, tile, tile, 0.9);
    b.pyramid(cx, cz, y + 0.16, y + h, 0.24, tile, 0.18, 1, tile);
    for (const [ dx, dz ] of [ [ -1, 0 ], [ 1, 0 ], [ 0, 1 ] ]) {
        b.pyramid(cx + dx * 0.3, cz + dz * 0.3, y + 0.16, y + h * 0.5, 0.1, tile, 0, 0.95);
    }
    glows.push({ x: cx, y: y + h + 0.05, z: cz, color, size: 0.9 });
};

const forge = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[]) => {
    b.box(cx - 0.45, y, cz - 0.35, cx + 0.45, y + 0.5, cz + 0.3, T.lavaRock, 115, 1);
    b.box(cx + 0.18, y + 0.5, cz - 0.25, cx + 0.34, y + 1.2, cz - 0.09, 115, 115, 0.9);
    b.quad([ cx - 0.2, y, cz + 0.305 ], [ cx + 0.05, y, cz + 0.305 ], [ cx + 0.05, y + 0.28, cz + 0.305 ], [ cx - 0.2, y + 0.28, cz + 0.305 ], 14, [ 1.6, 1.2, 0.9 ]);
    glows.push({ x: cx - 0.07, y: y + 0.15, z: cz + 0.36, color: EMBER, size: 0.8 });
    glows.push({ x: cx + 0.26, y: y + 1.25, z: cz - 0.17, color: EMBER, size: 0.6 });
};

const town = (b: MeshBuilder, cx: number, cz: number, y: number, biome: string, glows: Glow[], seed: number, count = 4) => {
    const p = paletteFor(biome);
    const spots: [ number, number, number, number ][] = [ [ -0.32, -0.3, 0.42, 0.36 ], [ 0.3, -0.28, 0.38, 0.34 ], [ -0.3, 0.3, 0.36, 0.32 ], [ 0.32, 0.32, 0.4, 0.34 ] ];
    for (let i = 0; i < Math.min(count, spots.length); i++) {
        const [ dx, dz, w, d ] = spots[i];
        const h = 0.3 + hash2(cx + i, cz, seed) * 0.16;
        house(b, cx + dx, cz + dz, y, w, d, h, p, glows);
    }
    if (count >= 4) {
        b.box(cx - 0.08, y, cz - 0.08, cx + 0.08, y + 0.12, cz + 0.08, 150, T.stoneFloor, 1);
    }
    lanternPost(b, cx + 0.05, cz + 0.05, y, glows, 0.42);
};

const port = (b: MeshBuilder, cx: number, cz: number, y: number, glows: Glow[], seed: number) => {
    town(b, cx, cz - 0.1, y, 'coast', glows, seed, 3);
    b.box(cx + 0.1, y - 0.12, cz + 0.42, cx + 0.32, y - 0.06, cz + 0.95, 128, T.woodFloor, 0.9);
    b.box(cx + 0.4, y - 0.2, cz + 0.6, cx + 0.62, y - 0.08, cz + 0.95, 129, 129, 0.9);
    b.box(cx + 0.5, y - 0.08, cz + 0.76, cx + 0.52, y + 0.45, cz + 0.78, T.woodFloor, T.woodFloor, 0.8);
    b.quad([ cx + 0.51, y + 0.05, cz + 0.62 ], [ cx + 0.51, y + 0.05, cz + 0.92 ], [ cx + 0.51, y + 0.42, cz + 0.88 ], [ cx + 0.51, y + 0.42, cz + 0.66 ], T.sandFloor, 1.1);
};

/** Picks the right building for a landmark or site by its kind, its overworld tile and biome. */
export const landmarkModel = (b: MeshBuilder, kind: string, tile: number, cx: number, cz: number, y: number, biome: string, glows: Glow[], seed: number) => {
    const byTile = new Map<number, string>([
        [ 24, 'keep' ], [ 36, 'keep' ], [ 35, 'darkKeep' ], [ 47, 'ruin' ], [ 25, 'town' ], [ 37, 'town' ], [ 30, 'cave' ], [ 42, 'mine' ],
        [ 31, 'shrine' ], [ 43, 'shrine' ], [ 95, 'shrine' ], [ 96, 'tower' ], [ 97, 'sandSpire' ], [ 98, 'village' ], [ 99, 'port' ],
        [ 100, 'icePalace' ], [ 101, 'forge' ], [ 102, 'temple' ], [ 103, 'crypt' ], [ 104, 'crystalCity' ], [ 105, 'darkKeep' ], [ 108, 'town' ],
        [ 111, 'town' ],
    ]);
    const fromTile = byTile.get(tile);
    const k = fromTile && ![ 'dungeon', 'raid', 'gatehall', 'tower' ].includes(kind) ? fromTile : kind;
    switch (k) {
        case 'keep':
            castle(b, cx, cz, y, T.wall, T.roof, glows);
            return;
        case 'darkKeep':
            castle(b, cx, cz, y, T.duskWall, T.duskFloor, glows, ARCANE, 1.25);
            return;
        case 'fort':
            fort(b, cx, cz, y, glows);
            return;
        case 'town':
            town(b, cx, cz, y, biome, glows, seed, 4);
            return;
        case 'village':
            town(b, cx, cz, y, biome, glows, seed, 3);
            return;
        case 'port':
            port(b, cx, cz, y, glows, seed);
            return;
        case 'farm':
            farm(b, cx, cz, y, paletteFor(biome), glows);
            return;
        case 'camp':
            camp(b, cx, cz, y, glows);
            return;
        case 'cave':
        case 'dungeon':
            caveMouth(b, cx, cz, y, false, glows);
            return;
        case 'mine':
            caveMouth(b, cx, cz, y, true, glows);
            return;
        case 'shrine':
            shrine(b, cx, cz, y, glows);
            return;
        case 'tower':
            tower(b, cx, cz, y, T.cryptWall, glows, 1.9 + hash2(cx, cz, seed) * 0.5);
            return;
        case 'watchtower':
            tower(b, cx, cz, y, T.woodFloor, glows, 1.1);
            return;
        case 'ruin':
            ruin(b, cx, cz, y, seed);
            return;
        case 'temple':
            temple(b, cx, cz, y, glows);
            return;
        case 'crypt':
        case 'catacomb':
            crypt(b, cx, cz, y, glows, seed);
            return;
        case 'raid':
            portal(b, cx, cz, y, glows);
            return;
        case 'gatehall':
            portal(b, cx, cz, y, glows, LANTERN, T.wall);
            return;
        case 'sandSpire':
            spire(b, cx, cz, y, T.sandstone, glows, LANTERN, 2.0);
            return;
        case 'icePalace':
            spire(b, cx, cz, y, T.iceWall, glows, FROST, 1.7);
            return;
        case 'crystalCity':
            spire(b, cx, cz, y, T.crystalWall, glows, FROST, 1.6);
            crystal(b, cx, cz, y, seed, 1.3);
            return;
        case 'forge':
            forge(b, cx, cz, y, glows);
            return;
        default:
            town(b, cx, cz, y, biome, glows, seed, 2);
    }
};

// ------------------------------------------------------------------------------------ interiors

/** Furniture and fittings inside towns, castles and dungeons. y is the floor height. */
export const interiorProp = (b: MeshBuilder, prop: PropKind, tile: number, floor: number, cx: number, cz: number, y: number, glows: Glow[], seed: number) => {
    const x0 = cx - 0.5;
    const z0 = cz - 0.5;
    const x1 = cx + 0.5;
    const z1 = cz + 0.5;
    b.quad([ x0, y, z1 ], [ x1, y, z1 ], [ x1, y, z0 ], [ x0, y, z0 ], floor, 1);
    const wood = T.woodFloor;
    switch (prop) {
        case 'chestTile':
            return;
        case 'counter':
            b.box(x0, y, z0 + 0.1, x1, y + 0.5, z1 - 0.1, tile, wood, 1);
            return;
        case 'hearth':
            b.box(x0 + 0.05, y, z0 + 0.05, x1 - 0.05, y + 0.8, z1 - 0.05, T.wall, tile, 1);
            glows.push({ x: cx, y: y + 0.25, z: z1, color: EMBER, size: 0.9 });
            return;
        case 'bookshelf':
            b.box(x0 + 0.04, y, z0 + 0.2, x1 - 0.04, y + 1.0, z1 - 0.2, wood, tile, 1);
            return;
        case 'barrels':
            for (const [ dx, dz ] of [ [ -0.2, -0.15 ], [ 0.2, 0.05 ], [ -0.1, 0.25 ] ]) {
                b.box(cx + dx - 0.15, y, cz + dz - 0.15, cx + dx + 0.15, y + 0.42, cz + dz + 0.15, tile, tile, 1, false);
            }
            return;
        case 'bed':
            b.box(x0 + 0.1, y, z0 + 0.05, x1 - 0.1, y + 0.3, z1 - 0.05, tile, wood, 1);
            b.box(x0 + 0.1, y + 0.3, z0 + 0.05, x1 - 0.1, y + 0.55, z0 + 0.12, wood, wood, 0.9);
            return;
        case 'table':
            b.box(x0 + 0.06, y + 0.38, z0 + 0.06, x1 - 0.06, y + 0.45, z1 - 0.06, tile, wood, 1);
            for (const [ dx, dz ] of [ [ -1, -1 ], [ 1, -1 ], [ -1, 1 ], [ 1, 1 ] ]) {
                b.box(cx + dx * 0.36 - 0.03, y, cz + dz * 0.36 - 0.03, cx + dx * 0.36 + 0.03, y + 0.38, cz + dz * 0.36 + 0.03, wood, wood, 0.7);
            }
            return;
        case 'pedestal':
            b.box(cx - 0.15, y, cz - 0.15, cx + 0.15, y + 0.55, cz + 0.15, tile, T.templeFloor, 1);
            glows.push({ x: cx, y: y + 0.7, z: cz, color: LANTERN, size: 1.0 });
            return;
        case 'altar':
            b.box(x0 + 0.1, y, z0 + 0.15, x1 - 0.1, y + 0.5, z1 - 0.15, tile, T.cryptWall, 1);
            glows.push({ x: cx, y: y + 0.62, z: cz, color: 0x9be7c4, size: 0.6 });
            return;
        case 'throne':
            b.box(cx - 0.3, y, cz - 0.3, cx + 0.3, y + 0.35, cz + 0.3, T.carpet, tile, 1);
            b.box(cx - 0.3, y + 0.35, cz - 0.3, cx + 0.3, y + 1.0, cz - 0.18, tile, tile, 1.05);
            return;
        case 'well':
            for (const [ ax, az, bx, bz ] of [ [ -0.3, -0.3, 0.3, -0.2 ], [ -0.3, 0.2, 0.3, 0.3 ], [ -0.3, -0.2, -0.2, 0.2 ], [ 0.2, -0.2, 0.3, 0.2 ] ]) {
                b.box(cx + ax, y, cz + az, cx + bx, y + 0.35, cz + bz, T.stoneFloor, T.wall, 1);
            }
            b.quad([ cx - 0.2, y + 0.2, cz + 0.2 ], [ cx + 0.2, y + 0.2, cz + 0.2 ], [ cx + 0.2, y + 0.2, cz - 0.2 ], [ cx - 0.2, y + 0.2, cz - 0.2 ], T.water, 0.8);
            b.gable(cx - 0.32, cz - 0.32, cx + 0.32, cz + 0.32, y + 0.75, 0.2, T.roof, wood, 1);
            b.box(cx - 0.3, y + 0.35, cz - 0.02, cx - 0.26, y + 0.75, cz + 0.02, wood, wood, 0.8);
            b.box(cx + 0.26, y + 0.35, cz - 0.02, cx + 0.3, y + 0.75, cz + 0.02, wood, wood, 0.8);
            return;
        case 'fountain':
            b.box(x0 + 0.05, y, z0 + 0.05, x1 - 0.05, y + 0.3, z1 - 0.05, T.water, T.stoneFloor, 1);
            b.box(cx - 0.08, y + 0.3, cz - 0.08, cx + 0.08, y + 0.7, cz + 0.08, T.stoneFloor, T.stoneFloor, 1);
            glows.push({ x: cx, y: y + 0.7, z: cz, color: FROST, size: 0.5 });
            return;
        case 'fence':
            for (const dx of [ -0.4, 0, 0.4 ]) {
                b.box(cx + dx - 0.04, y, cz - 0.04, cx + dx + 0.04, y + 0.42, cz + 0.04, wood, wood, 0.85);
            }
            b.box(x0, y + 0.22, cz - 0.03, x1, y + 0.28, cz + 0.03, wood, wood, 0.85);
            b.box(x0, y + 0.34, cz - 0.03, x1, y + 0.4, cz + 0.03, wood, wood, 0.85);
            return;
        case 'flowers':
            b.box(x0 + 0.04, y, z0 + 0.04, x1 - 0.04, y + 0.12, z1 - 0.04, tile, T.woodFloor, 1);
            return;
        case 'pillar':
            b.box(cx - 0.32, y, cz - 0.32, cx + 0.32, y + 0.1, cz + 0.32, T.stoneFloor, T.stoneFloor, 0.9);
            b.box(cx - 0.22, y + 0.1, cz - 0.22, cx + 0.22, y + 1.15, cz + 0.22, tile, tile, 1);
            b.box(cx - 0.3, y + 1.15, cz - 0.3, cx + 0.3, y + 1.25, cz + 0.3, T.stoneFloor, T.stoneFloor, 1);
            return;
        case 'statue':
            b.box(cx - 0.3, y, cz - 0.3, cx + 0.3, y + 0.25, cz + 0.3, T.stoneFloor, T.wall, 1);
            b.box(cx - 0.14, y + 0.25, cz - 0.1, cx + 0.14, y + 0.85, cz + 0.1, tile, tile, 0.95);
            b.box(cx - 0.09, y + 0.85, cz - 0.09, cx + 0.09, y + 1.05, cz + 0.09, tile, tile, 1);
            return;
        case 'lantern':
            lanternPost(b, cx, cz, y, glows, 0.75);
            return;
        case 'crystal':
            crystal(b, cx, cz, y, seed, 1.4);
            glows.push({ x: cx, y: y + 0.5, z: cz, color: FROST, size: 0.6 });
            return;
        default:
            b.box(x0 + 0.1, y, z0 + 0.1, x1 - 0.1, y + 0.5, z1 - 0.1, tile, tile, 1);
    }
};

/** A lone tree (border forests of towns and dungeons). */
export { tree };

/** The two halves of a treasure chest (built separately so the lid can open). */
export const chestParts = (): { base: MeshBuilder; lid: MeshBuilder } => {
    const base = new MeshBuilder();
    const lid = new MeshBuilder();
    const gold: V3 = [ 1.4, 1.1, 0.5 ];
    base.box(-0.26, 0, -0.18, 0.26, 0.24, 0.18, T.woodFloor, T.woodFloor, 0.95);
    base.box(-0.27, 0.16, -0.19, 0.27, 0.2, 0.19, 132, 132, mul(gold, 0.8));
    lid.box(-0.27, 0, -0.36, 0.27, 0.12, 0, T.woodFloor, T.woodFloor, 1.05);
    lid.box(-0.04, -0.06, -0.025, 0.04, 0.05, 0.005, 132, 132, gold);
    return { base, lid };
};
