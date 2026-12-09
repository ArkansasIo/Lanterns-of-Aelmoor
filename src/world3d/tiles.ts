/**
 * How each tile of tiles.png (see tools/art/tile_index.json) is raised into 3D.
 */

export type Shape = 'flat' | 'water' | 'lava' | 'hill' | 'mountain' | 'forest' | 'block' | 'wall' | 'void' | 'landmark' | 'prop';

export type TreeKind = 'oak' | 'snow' | 'jungle' | 'dead' | 'briar' | 'dusk' | 'mangrove' | 'reeds';

export type PropKind = 'crystal' | 'graves' | 'lantern' | 'pillar' | 'statue' | 'barrels' | 'chestTile' | 'fountain' | 'well' |
    'fence' | 'bed' | 'table' | 'flowers' | 'altar' | 'pedestal' | 'throne' | 'hearth' | 'bookshelf' | 'counter' | 'door' | 'sign';

export interface TileInfo {
    shape: Shape;
    /** Height of the walkable top (or the block's top). */
    h: number;
    /** Tile drawn on the top face. */
    top: number;
    /** Tile drawn on side faces. */
    side: number;
    tree?: TreeKind;
    prop?: PropKind;
}

export const T = {
    stoneFloor: 0, wall: 1, brickFloor: 3, chest: 4, door: 5, caveFloor: 11, gravel: 12, grass: 26, forest: 27, hills: 28,
    mountain: 29, desert: 32, swamp: 33, bridge: 34, water: 48, deepWater: 68, snow: 72, ice: 75, jungleFloor: 78,
    ash: 79, lava: 80, blight: 84, beach: 87, duskGround: 92, iceWall: 113, lavaRock: 114, mudFloor: 116, sandFloor: 118,
    boneFloor: 120, cryptWall: 121, crystalFloor: 122, crystalWall: 123, duskFloor: 124, duskWall: 125, templeFloor: 126,
    vineWall: 127, roof: 146, cobble: 147, woodFloor: 148, path: 149, snowFloor: 152, carpet: 133, sandstone: 119, mossyWall: 117,
} as const;

export const ATLAS = { width: 407, height: 254, columns: 24, stride: 17 };

const WATER = new Set([ 48, 68, 69, 70, 71, 88, 134, ...Array.from({ length: 19 }, (u, i) => 49 + i) ]);
const MOUNTAINS = new Set([ 29, 41, 76, 81 ]);
const HILLS = new Set([ 28, 40, 74, 82, 90 ]);
const TREES = new Map<number, TreeKind>([
    [ 27, 'oak' ], [ 39, 'oak' ], [ 73, 'snow' ], [ 77, 'jungle' ], [ 83, 'dead' ], [ 89, 'briar' ], [ 93, 'dusk' ], [ 110, 'mangrove' ],
    [ 109, 'reeds' ],
]);
/** Ground drawn under each kind of tree. */
export const TREE_GROUND: Record<TreeKind, number> = {
    oak: T.grass, snow: T.snow, jungle: T.jungleFloor, dead: T.blight, briar: T.grass, dusk: T.duskGround, mangrove: T.swamp, reeds: T.swamp,
};
/** Tiles that are buildings, caves or shrines on the overworld. */
export const LANDMARK_TILES = new Set([ 24, 25, 30, 31, 35, 36, 37, 42, 43, 47, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 108, 111 ]);
const WALLS = new Set([ 1, 113, 115, 117, 119, 121, 123, 125, 127, 129, 9, 10, 21, 22, 140, 141, 5, 17, 23 ]);

/** Earth shown on the sides of raised ground. */
const sideFor = (top: number): number => {
    if ([ T.desert, 44, 91, T.beach, 97, T.sandFloor ].includes(top)) return T.sandFloor;
    if ([ T.snow, 74, 75, 76, 106, 152, 73 ].includes(top)) return T.snowFloor;
    if ([ 29, 41, 30, 42, 1 ].includes(top)) return T.wall;
    if ([ 79, 80, 81, 82 ].includes(top)) return T.lavaRock;
    if ([ 92, 93, 94, 124, 155 ].includes(top)) return T.duskFloor;
    if ([ 84, 85, 83, 154 ].includes(top)) return T.boneFloor;
    if ([ 86, 122 ].includes(top)) return T.crystalFloor;
    return T.mudFloor;
};

export const overworldTile = (t: number): TileInfo => {
    if (t < 0 || t === 23) return { shape: 'void', h: -0.3, top: t, side: t };
    if (WATER.has(t)) return { shape: 'water', h: -0.22, top: t, side: T.water };
    if (t === 106) return { shape: 'flat', h: -0.12, top: t, side: T.snowFloor };
    if (t === 34 || t === 46) return { shape: 'flat', h: -0.04, top: t, side: T.woodFloor };
    if (t === 80) return { shape: 'lava', h: -0.1, top: t, side: T.lavaRock };
    if (MOUNTAINS.has(t)) return { shape: 'mountain', h: 0.22, top: t, side: sideFor(t) };
    if (HILLS.has(t)) return { shape: 'hill', h: 0.34, top: t, side: sideFor(t) };
    const tree = TREES.get(t);
    if (tree) return { shape: 'forest', h: tree === 'mangrove' || tree === 'reeds' ? -0.04 : 0.05, top: TREE_GROUND[tree], side: sideFor(TREE_GROUND[tree]), tree };
    if (LANDMARK_TILES.has(t)) return { shape: 'landmark', h: 0.05, top: T.grass, side: T.mudFloor };
    if (t === 86) return { shape: 'prop', h: 0.05, top: 107, side: T.crystalFloor, prop: 'crystal' };
    if (t === 85) return { shape: 'prop', h: 0.05, top: T.blight, side: T.boneFloor, prop: 'graves' };
    if (t === 33 || t === 45) return { shape: 'flat', h: -0.05, top: t, side: T.mudFloor };
    if (t === 91 || t === 44) return { shape: 'flat', h: 0.1, top: t, side: T.sandFloor };
    return { shape: 'flat', h: 0.05, top: t, side: sideFor(t) };
};

const FURNITURE = new Map<number, { prop: PropKind; h: number }>([
    [ 2, { prop: 'counter', h: 0.5 } ], [ 13, { prop: 'counter', h: 0.5 } ], [ 14, { prop: 'hearth', h: 0.8 } ],
    [ 136, { prop: 'bookshelf', h: 1.0 } ], [ 137, { prop: 'barrels', h: 0.55 } ], [ 138, { prop: 'bed', h: 0.35 } ],
    [ 139, { prop: 'table', h: 0.45 } ], [ 131, { prop: 'pedestal', h: 0.6 } ], [ 151, { prop: 'altar', h: 0.55 } ],
    [ 130, { prop: 'throne', h: 0.9 } ], [ 150, { prop: 'well', h: 0.45 } ], [ 142, { prop: 'fountain', h: 0.45 } ],
    [ 145, { prop: 'fence', h: 0.45 } ], [ 144, { prop: 'flowers', h: 0.12 } ], [ 135, { prop: 'pillar', h: 1.1 } ],
    [ 143, { prop: 'statue', h: 1.0 } ], [ 132, { prop: 'lantern', h: 1.0 } ], [ 86, { prop: 'crystal', h: 0.8 } ], [ 4, { prop: 'chestTile', h: 0 } ],
    [ 16, { prop: 'chestTile', h: 0 } ],
]);

/** Tiles inside towns, castles and dungeons: solid tiles become walls, furniture or scenery. */
export const interiorTile = (t: number, solid: boolean): TileInfo => {
    if (t < 0 || t === 23) return { shape: 'void', h: 0, top: t, side: t };
    if (WATER.has(t)) return { shape: 'water', h: -0.22, top: t, side: T.water };
    if (t === 80) return { shape: 'lava', h: -0.1, top: t, side: T.lavaRock };
    const furn = FURNITURE.get(t);
    if (furn) return { shape: 'prop', h: furn.h, top: t, side: t, prop: furn.prop };
    const tree = TREES.get(t);
    if (tree) return { shape: 'forest', h: 0.02, top: TREE_GROUND[tree], side: TREE_GROUND[tree], tree };
    if (MOUNTAINS.has(t)) return { shape: 'mountain', h: 0.1, top: t, side: T.wall };
    if (WALLS.has(t)) {
        const prop: PropKind | undefined = t === 5 || t === 17 ? 'door' : [ 9, 10, 21, 22, 140, 141 ].includes(t) ? 'sign' : undefined;
        return { shape: 'wall', h: 1.0, top: [ 9, 10, 21, 22, 140, 141, 5, 17 ].includes(t) ? T.wall : t, side: t, prop };
    }
    if (solid) return { shape: 'block', h: 0.55, top: t, side: t };
    if (t === 33) return { shape: 'flat', h: -0.04, top: t, side: T.mudFloor };
    return { shape: 'flat', h: 0, top: t, side: sideFor(t) };
};

/** Tiles that mean "outdoors" (towns, camps) rather than a dark dungeon. */
const OUTDOOR = new Set([ 26, 27, 32, 33, 72, 73, 77, 78, 79, 84, 87, 92, 93, 107, 147, 149, 144, 145 ]);

export const isOutdoorMap = (tiles: number[]): boolean => {
    let outdoor = 0;
    let total = 0;
    for (const t of tiles) {
        if (t < 0) continue;
        total++;
        if (OUTDOOR.has(t)) outdoor++;
    }
    return outdoor / Math.max(1, total) > 0.12;
};

/** Average colour of every tile, for the minimap. */
export const tileColors = (atlas: HTMLImageElement): string[] => {
    const c = document.createElement('canvas');
    c.width = atlas.width;
    c.height = atlas.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(atlas, 0, 0);
    const out: string[] = [];
    for (let t = 0; t < 360; t++) {
        const x = t % ATLAS.columns * ATLAS.stride;
        const y = Math.floor(t / ATLAS.columns) * ATLAS.stride;
        if (y + 16 > atlas.height) {
            out.push('#000');
            continue;
        }
        const d = ctx.getImageData(x, y, 16, 16).data;
        let r = 0;
        let g = 0;
        let b = 0;
        for (let i = 0; i < d.length; i += 4) {
            r += d[i];
            g += d[i + 1];
            b += d[i + 2];
        }
        const n = d.length / 4;
        out.push(`rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)})`);
    }
    return out;
};

/** Deterministic 0..1 noise per tile. */
export const hash2 = (a: number, b: number, salt = 0): number => {
    let h = Math.imul(a * 374761393 + b * 668265263 + salt * 2147483647, 1274126177);
    h = Math.imul(h ^ h >>> 13, 1274126177);
    return ((h ^ h >>> 16) >>> 0) / 4294967296;
};
