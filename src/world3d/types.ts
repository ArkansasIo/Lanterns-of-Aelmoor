/** Shapes of the data written by tools/world3d/exportWorld.spec.ts. */

export interface Cell {
    row: number;
    col: number;
}

export interface NpcDef extends Cell {
    name: string;
    type: string;
    wanders: boolean;
    dir?: string;
    lines: string[];
}

export interface ChestDef extends Cell {
    kind: string;
    contents: string;
}

export interface WarpDef extends Cell {
    name: string;
    map: string;
    r0: number;
    c0: number;
    rows: number;
    cols: number;
}

export interface MapDef {
    name: string;
    label: string;
    width: number;
    height: number;
    /** 0-based indices into tiles.png, -1 for nothing. */
    tiles: number[];
    /** '1' for every solid tile. */
    solid: string;
    npcs: NpcDef[];
    chests: ChestDef[];
    /** Tiles the hero can talk across (shop counters). */
    across: Cell[];
    warps: WarpDef[];
    entry?: Cell;
}

export interface RegionDef {
    id: string;
    name: string;
    biome: string;
    levels: [ number, number ];
    act: number;
}

export interface ZoneDef extends Cell {
    name: string;
    region: string;
    biome: string;
    levels: [ number, number ];
}

export interface LandmarkDef extends Cell {
    name: string;
    kind: string;
    region: string;
    map: string;
}

export interface SiteDef extends Cell {
    id: number;
    kind: string;
    name: string;
    region: string;
    level: number;
    floors: number;
    biome: string;
    map: string;
}

export interface WorldDef {
    regions: RegionDef[];
    zones: ZoneDef[];
    landmarks: LandmarkDef[];
    sites: SiteDef[];
    duskBarrier: Cell;
    maps: Record<string, MapDef>;
}
