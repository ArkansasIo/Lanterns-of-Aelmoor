import * as THREE from 'three';
import { ATLAS, T, TreeKind, hash2 } from './tiles';

export type V3 = [ number, number, number ];

/** Part of a tile in tile space: (0,0) bottom-left, (1,1) top-right. */
export interface SubRect {
    u0: number;
    v0: number;
    u1: number;
    v1: number;
}

const FULL: SubRect = { u0: 0, v0: 0, u1: 1, v1: 1 };
const INSET = 0.03;

const atlasUv = (t: number, fu: number, fv: number): [ number, number ] => {
    const x0 = t % ATLAS.columns * ATLAS.stride;
    const y0 = Math.floor(t / ATLAS.columns) * ATLAS.stride;
    const px = x0 + INSET + fu * (16 - INSET * 2);
    const py = y0 + 16 - (INSET + fv * (16 - INSET * 2));
    return [ px / ATLAS.width, 1 - py / ATLAS.height ];
};

/**
 * Collects textured quads that all sample tiles.png, then turns them into one BufferGeometry.
 * Each quad also carries a shade (vertex colour) for cheap ambient occlusion and tinting.
 */
export class MeshBuilder {
    private readonly pos: number[] = [];
    private readonly nor: number[] = [];
    private readonly uv: number[] = [];
    private readonly col: number[] = [];
    private readonly idx: number[] = [];

    get empty(): boolean {
        return this.idx.length === 0;
    }

    /** a, b, c, d go bottom-left, bottom-right, top-right, top-left as seen from the front. */
    quad(a: V3, b: V3, c: V3, d: V3, tile: number, shade: number | V3 = 1, r: SubRect = FULL) {
        const base = this.pos.length / 3;
        const ux = b[0] - a[0];
        const uy = b[1] - a[1];
        const uz = b[2] - a[2];
        const vx = d[0] - a[0];
        const vy = d[1] - a[1];
        const vz = d[2] - a[2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        const uvs = [ atlasUv(tile, r.u0, r.v0), atlasUv(tile, r.u1, r.v0), atlasUv(tile, r.u1, r.v1), atlasUv(tile, r.u0, r.v1) ];
        const s: V3 = typeof shade === 'number' ? [ shade, shade, shade ] : shade;
        [ a, b, c, d ].forEach((p, i) => {
            this.pos.push(p[0], p[1], p[2]);
            this.nor.push(nx, ny, nz);
            this.uv.push(uvs[i][0], uvs[i][1]);
            this.col.push(s[0], s[1], s[2]);
        });
        this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    tri(a: V3, b: V3, c: V3, tile: number, shade: number | V3 = 1) {
        const base = this.pos.length / 3;
        const ux = b[0] - a[0];
        const uy = b[1] - a[1];
        const uz = b[2] - a[2];
        const vx = c[0] - a[0];
        const vy = c[1] - a[1];
        const vz = c[2] - a[2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;
        const uvs = [ atlasUv(tile, 0, 0), atlasUv(tile, 1, 0), atlasUv(tile, 0.5, 1) ];
        const s: V3 = typeof shade === 'number' ? [ shade, shade, shade ] : shade;
        [ a, b, c ].forEach((p, i) => {
            this.pos.push(p[0], p[1], p[2]);
            this.nor.push(nx, ny, nz);
            this.uv.push(uvs[i][0], uvs[i][1]);
            this.col.push(s[0], s[1], s[2]);
        });
        this.idx.push(base, base + 1, base + 2);
    }

    /** Axis-aligned box. Side faces show as much of the tile as the box is tall (whole tile above 1). */
    box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, top: number, side: number, shade: number | V3 = 1, bottom = false) {
        const h = y1 - y0;
        const r: SubRect = { u0: 0, v0: Math.max(0, 1 - h), u1: 1, v1: 1 };
        this.quad([ x0, y1, z1 ], [ x1, y1, z1 ], [ x1, y1, z0 ], [ x0, y1, z0 ], top, shade);
        this.quad([ x0, y0, z1 ], [ x1, y0, z1 ], [ x1, y1, z1 ], [ x0, y1, z1 ], side, mul(shade, 0.92), r);
        this.quad([ x1, y0, z0 ], [ x0, y0, z0 ], [ x0, y1, z0 ], [ x1, y1, z0 ], side, mul(shade, 0.8), r);
        this.quad([ x1, y0, z1 ], [ x1, y0, z0 ], [ x1, y1, z0 ], [ x1, y1, z1 ], side, mul(shade, 0.86), r);
        this.quad([ x0, y0, z0 ], [ x0, y0, z1 ], [ x0, y1, z1 ], [ x0, y1, z0 ], side, mul(shade, 0.74), r);
        if (bottom) {
            this.quad([ x0, y0, z0 ], [ x1, y0, z0 ], [ x1, y0, z1 ], [ x0, y0, z1 ], side, mul(shade, 0.6));
        }
    }

    /** A box with tall sides tiled once per unit of height. */
    tallBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, top: number, side: number, shade: number | V3 = 1) {
        let y = y0;
        while (y1 - y > 1.001) {
            this.box(x0, y, z0, x1, y + 1, z1, top, side, shade);
            y += 1;
        }
        this.box(x0, y, z0, x1, y1, z1, top, side, shade);
    }

    /** Four-sided pyramid (or frustum when topScale > 0). */
    pyramid(cx: number, cz: number, y0: number, y1: number, half: number, tile: number, topScale = 0, shade: number | V3 = 1, topTile = tile) {
        const t = half * topScale;
        const b: V3[] = [ [ cx - half, y0, cz + half ], [ cx + half, y0, cz + half ], [ cx + half, y0, cz - half ], [ cx - half, y0, cz - half ] ];
        if (t <= 0) {
            const apex: V3 = [ cx, y1, cz ];
            const shades = [ 0.95, 0.85, 0.7, 0.8 ];
            for (let i = 0; i < 4; i++) {
                this.tri(b[i], b[(i + 1) % 4], apex, tile, mul(shade, shades[i]));
            }
            return;
        }
        const top: V3[] = [ [ cx - t, y1, cz + t ], [ cx + t, y1, cz + t ], [ cx + t, y1, cz - t ], [ cx - t, y1, cz - t ] ];
        const shades = [ 0.95, 0.85, 0.7, 0.8 ];
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            this.quad(b[i], b[j], top[j], top[i], tile, mul(shade, shades[i]));
        }
        this.quad(top[0], top[1], top[2], top[3], topTile, shade);
    }

    /** Gabled roof along x over a box from x0..x1, z0..z1 at height y. */
    gable(x0: number, z0: number, x1: number, z1: number, y: number, peak: number, tile: number, gableTile: number, shade: number | V3 = 1) {
        const zm = (z0 + z1) / 2;
        const o = 0.08;
        this.quad([ x0 - o, y - 0.04, z1 + o ], [ x1 + o, y - 0.04, z1 + o ], [ x1 + o, y + peak, zm ], [ x0 - o, y + peak, zm ], tile, mul(shade, 1.0));
        this.quad([ x1 + o, y - 0.04, z0 - o ], [ x0 - o, y - 0.04, z0 - o ], [ x0 - o, y + peak, zm ], [ x1 + o, y + peak, zm ], tile, mul(shade, 0.75));
        this.tri([ x1, y, z1 ], [ x1, y, z0 ], [ x1, y + peak, zm ], gableTile, mul(shade, 0.85));
        this.tri([ x0, y, z0 ], [ x0, y, z1 ], [ x0, y + peak, zm ], gableTile, mul(shade, 0.72));
    }

    build(): THREE.BufferGeometry {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
        g.setIndex(this.idx);
        g.computeBoundingSphere();
        return g;
    }
}

export const mul = (s: number | V3, k: number): V3 => typeof s === 'number' ? [ s * k, s * k, s * k ] : [ s[0] * k, s[1] * k, s[2] * k ];

// ------------------------------------------------------------------------------------ scenery

const TRUNK = T.woodFloor;

/** A voxel tree whose leaves wear the forest tile, so it keeps the 2D art's palette. */
export const tree = (b: MeshBuilder, kind: TreeKind, cx: number, cz: number, y: number, seed: number, scale = 1) => {
    const r = (k: number) => hash2(cx * 7 + k, cz * 13, seed);
    const s = scale * (0.8 + r(1) * 0.4);
    const ox = (r(2) - 0.5) * 0.3;
    const oz = (r(3) - 0.5) * 0.3;
    const x = cx + ox;
    const z = cz + oz;
    const leaf = { oak: 27, snow: 73, jungle: 77, dead: 83, briar: 89, dusk: 93, mangrove: 110, reeds: 109 }[kind];
    switch (kind) {
        case 'reeds':
            for (let i = 0; i < 4; i++) {
                const rx = x + (r(10 + i) - 0.5) * 0.7;
                const rz = z + (r(20 + i) - 0.5) * 0.7;
                b.box(rx - 0.03, y, rz - 0.03, rx + 0.03, y + 0.3 + r(30 + i) * 0.25, rz + 0.03, leaf, leaf, 0.9);
            }
            return;
        case 'briar':
            b.box(x - 0.42 * s, y, z - 0.42 * s, x + 0.42 * s, y + 0.38 * s, z + 0.42 * s, leaf, leaf, 0.95);
            b.box(x - 0.25 * s, y + 0.38 * s, z - 0.25 * s, x + 0.25 * s, y + 0.55 * s, z + 0.25 * s, leaf, leaf, 1);
            return;
        case 'dead': {
            const h = 0.75 * s;
            b.box(x - 0.06, y, z - 0.06, x + 0.06, y + h, z + 0.06, 83, TRUNK, [ 0.6, 0.55, 0.65 ]);
            b.box(x - 0.3 * s, y + h * 0.6, z - 0.04, x + 0.3 * s, y + h * 0.68, z + 0.04, 83, TRUNK, [ 0.6, 0.55, 0.65 ]);
            b.box(x - 0.04, y + h * 0.75, z - 0.24 * s, x + 0.04, y + h * 0.82, z + 0.24 * s, 83, TRUNK, [ 0.6, 0.55, 0.65 ]);
            b.box(x - 0.18 * s, y + h, z - 0.18 * s, x + 0.18 * s, y + h + 0.16 * s, z + 0.18 * s, leaf, leaf, 0.85);
            return;
        }
        case 'snow':
        case 'dusk': {
            // conifers: stacked, shrinking tiers
            const trunkH = 0.18 * s;
            b.box(x - 0.07, y, z - 0.07, x + 0.07, y + trunkH, z + 0.07, TRUNK, TRUNK, 0.7);
            let w = 0.42 * s;
            let yy = y + trunkH;
            for (let i = 0; i < 3; i++) {
                const th = 0.28 * s;
                b.box(x - w, yy, z - w, x + w, yy + th, z + w, kind === 'snow' ? T.snow : leaf, kind === 'snow' ? 27 : leaf, kind === 'snow' ? 0.85 - i * 0.04 : 1.15 - i * 0.04);
                yy += th * 0.9;
                w *= 0.68;
            }
            return;
        }
        case 'jungle':
        case 'mangrove': {
            const h = (kind === 'jungle' ? 0.95 : 0.6) * s;
            b.box(x - 0.07, y, z - 0.07, x + 0.07, y + h, z + 0.07, TRUNK, TRUNK, 0.75);
            b.box(x - 0.5 * s, y + h, z - 0.18 * s, x + 0.5 * s, y + h + 0.12 * s, z + 0.18 * s, leaf, leaf, 1);
            b.box(x - 0.18 * s, y + h, z - 0.5 * s, x + 0.18 * s, y + h + 0.12 * s, z + 0.5 * s, leaf, leaf, 0.95);
            b.box(x - 0.22 * s, y + h + 0.1 * s, z - 0.22 * s, x + 0.22 * s, y + h + 0.28 * s, z + 0.22 * s, leaf, leaf, 1.05);
            return;
        }
        default: {
            const h = 0.3 * s;
            b.box(x - 0.08, y, z - 0.08, x + 0.08, y + h, z + 0.08, TRUNK, TRUNK, 0.7);
            b.box(x - 0.4 * s, y + h, z - 0.4 * s, x + 0.4 * s, y + h + 0.42 * s, z + 0.4 * s, leaf, leaf, 1);
            b.box(x - 0.26 * s, y + h + 0.42 * s, z - 0.26 * s, x + 0.26 * s, y + h + 0.66 * s, z + 0.26 * s, leaf, leaf, 1.08);
        }
    }
};

/** A peak: square-based pyramid wearing the mountain tile, its height varying tile to tile. */
export const mountain = (b: MeshBuilder, tile: number, cx: number, cz: number, y: number, seed: number, small = false) => {
    const peak = (small ? 0.7 : 1.05) + hash2(cx, cz, seed) * (small ? 0.4 : 0.85);
    const half = 0.62 + hash2(cz, cx, seed + 1) * 0.12;
    const ox = (hash2(cx, cz, seed + 2) - 0.5) * 0.18;
    const oz = (hash2(cx, cz, seed + 3) - 0.5) * 0.18;
    b.pyramid(cx + ox, cz + oz, y, y + peak, half, tile);
    if (tile === 76 || peak > 1.6) {
        // snow cap
        const capY = y + peak * 0.72;
        b.pyramid(cx + ox, cz + oz, capY, y + peak + 0.01, half * 0.28 + 0.02, T.snow, 0, 1.1);
    }
    return y + peak;
};

export const hill = (b: MeshBuilder, tile: number, cx: number, cz: number, y0: number, y1: number) => {
    b.pyramid(cx, cz, y0, y1, 0.5, tile, 0.62, 1, tile);
};

export const crystal = (b: MeshBuilder, cx: number, cz: number, y: number, seed: number, size = 1) => {
    for (let i = 0; i < 3; i++) {
        const x = cx + (hash2(cx, cz, seed + i) - 0.5) * 0.6;
        const z = cz + (hash2(cz, cx, seed + i) - 0.5) * 0.6;
        const h = (0.3 + hash2(cx + i, cz, seed) * 0.5) * size;
        const w = 0.09 * size;
        b.box(x - w, y, z - w, x + w, y + h, z + w, T.crystalWall, T.crystalWall, [ 0.9, 1.15, 1.3 ]);
        b.pyramid(x, z, y + h, y + h + w * 2.2, w, T.crystalWall, 0, [ 1, 1.25, 1.4 ]);
    }
};

export const graves = (b: MeshBuilder, cx: number, cz: number, y: number, seed: number) => {
    for (let i = 0; i < 3; i++) {
        const x = cx + (hash2(cx, cz, seed + i * 3) - 0.5) * 0.65;
        const z = cz + (hash2(cz, cx, seed + i * 5) - 0.5) * 0.65;
        if (hash2(x, z, seed) < 0.3) {
            b.box(x - 0.04, y, z - 0.02, x + 0.04, y + 0.32, z + 0.02, T.cryptWall, T.cryptWall, 0.85);
            b.box(x - 0.12, y + 0.2, z - 0.02, x + 0.12, y + 0.26, z + 0.02, T.cryptWall, T.cryptWall, 0.85);
        } else {
            b.box(x - 0.1, y, z - 0.04, x + 0.1, y + 0.24, z + 0.04, T.cryptWall, T.cryptWall, 0.8);
        }
    }
};
