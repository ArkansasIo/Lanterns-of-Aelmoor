/**
 * Time of day, regional fog and weather particles.
 */
import * as THREE from 'three';

interface Key {
    t: number;
    sky: number;
    fog: number;
    sun: number;
    sunI: number;
    amb: number;
    ambI: number;
    sprite: number;
}

/** 0 = midnight, 0.25 dawn, 0.5 noon, 0.75 dusk. */
const KEYS: Key[] = [
    { t: 0.0, sky: 0x0a0e22, fog: 0x10162c, sun: 0x7a8cd8, sunI: 0.45, amb: 0x3a4680, ambI: 0.75, sprite: 0x8f9bc8 },
    { t: 0.22, sky: 0x1a1a3a, fog: 0x2a2440, sun: 0x8a7ab8, sunI: 0.5, amb: 0x4a4a80, ambI: 0.75, sprite: 0x9a96bc },
    { t: 0.3, sky: 0xf0a070, fog: 0xc89078, sun: 0xffb27a, sunI: 1.1, amb: 0x8a7a9a, ambI: 0.75, sprite: 0xffe2c8 },
    { t: 0.42, sky: 0x8fc0e8, fog: 0xa8c8e0, sun: 0xfff2d8, sunI: 1.55, amb: 0xb8c8e0, ambI: 0.95, sprite: 0xffffff },
    { t: 0.62, sky: 0x8fc0e8, fog: 0xa8c8e0, sun: 0xfff2d8, sunI: 1.5, amb: 0xb8c8e0, ambI: 0.95, sprite: 0xffffff },
    { t: 0.72, sky: 0xe07850, fog: 0xa86858, sun: 0xff9050, sunI: 1.0, amb: 0x7a5a7a, ambI: 0.7, sprite: 0xffd0b0 },
    { t: 0.8, sky: 0x2a1e44, fog: 0x2a2040, sun: 0x8a6ab0, sunI: 0.5, amb: 0x4a4280, ambI: 0.75, sprite: 0xa898c8 },
    { t: 1.0, sky: 0x0a0e22, fog: 0x10162c, sun: 0x7a8cd8, sunI: 0.45, amb: 0x3a4680, ambI: 0.75, sprite: 0x8f9bc8 },
];

export interface Lighting {
    sky: THREE.Color;
    fog: THREE.Color;
    sun: THREE.Color;
    sunI: number;
    amb: THREE.Color;
    ambI: number;
    sprite: THREE.Color;
    /** 0 by day, 1 at night: drives lantern glow and the hero's lantern light. */
    night: number;
}

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
const mix = (a: number, b: number, k: number, out: THREE.Color) => out.copy(tmpA.setHex(a)).lerp(tmpB.setHex(b), k);

export const lightingAt = (time: number): Lighting => {
    const t = (time % 1 + 1) % 1;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].t < t) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const k = (t - a.t) / (b.t - a.t || 1);
    const night = t < 0.25 || t > 0.78 ? 1 : t < 0.32 ? (0.32 - t) / 0.07 : t > 0.7 ? (t - 0.7) / 0.08 : 0;
    return {
        sky: mix(a.sky, b.sky, k, new THREE.Color()),
        fog: mix(a.fog, b.fog, k, new THREE.Color()),
        sun: mix(a.sun, b.sun, k, new THREE.Color()),
        sunI: a.sunI + (b.sunI - a.sunI) * k,
        amb: mix(a.amb, b.amb, k, new THREE.Color()),
        ambI: a.ambI + (b.ambI - a.ambI) * k,
        sprite: mix(a.sprite, b.sprite, k, new THREE.Color()),
        night: Math.min(1, Math.max(0, night)),
    };
};

/** Lighting for dark interiors (caves, crypts): the hero's lantern does the work. */
export const dungeonLighting = (): Lighting => ({
    sky: new THREE.Color(0x020306), fog: new THREE.Color(0x05060c), sun: new THREE.Color(0x8890c0), sunI: 0.35,
    amb: new THREE.Color(0x5a5a88), ambI: 0.75, sprite: new THREE.Color(0xa8a8c8), night: 1,
});

/** Tint the fog towards each biome's character. */
export const BIOME_TINT: Record<string, number> = {
    dusk: 0x5a2e8a, volcanic: 0x8a3a20, tundra: 0xd8e4f0, swamp: 0x4a6a3a, blight: 0x5a4a6a, desert: 0xe0c080, badlands: 0xc08060,
    jungle: 0x3a7a4a, crystal: 0x80d0e0, coast: 0x80b0d0,
};

type Weather = 'none' | 'snow' | 'embers' | 'motes' | 'sand' | 'fireflies' | 'spores';

export const weatherFor = (biome: string, night: number): Weather => {
    switch (biome) {
        case 'tundra':
            return 'snow';
        case 'volcanic':
            return 'embers';
        case 'dusk':
            return 'motes';
        case 'desert':
        case 'badlands':
            return 'sand';
        case 'swamp':
        case 'blight':
            return 'spores';
        case 'crystal':
            return 'motes';
        default:
            return night > 0.5 ? 'fireflies' : 'none';
    }
};

const COUNT = 700;

export class Particles {
    readonly points: THREE.Points;
    private readonly pos = new Float32Array(COUNT * 3);
    private readonly vel = new Float32Array(COUNT * 3);
    private readonly mat: THREE.PointsMaterial;
    private kind: Weather = 'none';

    constructor(tex: THREE.Texture) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
        this.mat = new THREE.PointsMaterial({ size: 0.12, map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff });
        this.points = new THREE.Points(geo, this.mat);
        this.points.frustumCulled = false;
        this.points.visible = false;
    }

    setKind(kind: Weather, center: THREE.Vector3) {
        if (kind === this.kind) return;
        this.kind = kind;
        this.points.visible = kind !== 'none';
        const look: Record<Weather, [ number, number, number ]> = {
            none: [ 0xffffff, 0.1, 0 ], snow: [ 0xf4f8ff, 0.16, 0.8 ], embers: [ 0xff7a30, 0.14, 1 ], motes: [ 0xb890ff, 0.16, 1 ],
            sand: [ 0xf0d090, 0.08, 0.5 ], fireflies: [ 0xd8ff70, 0.18, 1 ], spores: [ 0xb0e090, 0.12, 0.8 ],
        };
        const [ color, size, opacity ] = look[kind];
        this.mat.color.setHex(color);
        this.mat.size = size;
        this.mat.opacity = opacity;
        this.mat.blending = kind === 'snow' || kind === 'sand' ? THREE.NormalBlending : THREE.AdditiveBlending;
        for (let i = 0; i < COUNT; i++) this.respawn(i, center, true);
    }

    private respawn(i: number, c: THREE.Vector3, anywhere: boolean) {
        const p = this.pos;
        const v = this.vel;
        p[i * 3] = c.x + (Math.random() - 0.5) * 34;
        p[i * 3 + 2] = c.z + (Math.random() - 0.5) * 34;
        p[i * 3 + 1] = anywhere ? c.y + Math.random() * 8 : this.kind === 'embers' || this.kind === 'motes' || this.kind === 'spores' ? c.y - 0.2 : c.y + 8;
        const k = this.kind;
        v[i * 3] = k === 'sand' ? 2.5 + Math.random() : (Math.random() - 0.5) * 0.4;
        v[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
        v[i * 3 + 1] = k === 'snow' ? -0.8 - Math.random() * 0.5 : k === 'sand' ? -0.1 : k === 'fireflies' ? (Math.random() - 0.5) * 0.2 : 0.3 + Math.random() * 0.5;
    }

    update(dt: number, center: THREE.Vector3, time: number) {
        if (!this.points.visible) return;
        const p = this.pos;
        const v = this.vel;
        for (let i = 0; i < COUNT; i++) {
            p[i * 3] += (v[i * 3] + Math.sin(time * 0.7 + i) * 0.15) * dt;
            p[i * 3 + 1] += v[i * 3 + 1] * dt;
            p[i * 3 + 2] += (v[i * 3 + 2] + Math.cos(time * 0.6 + i * 1.3) * 0.15) * dt;
            const dx = p[i * 3] - center.x;
            const dz = p[i * 3 + 2] - center.z;
            const dy = p[i * 3 + 1] - center.y;
            if (Math.abs(dx) > 17 || Math.abs(dz) > 17 || dy < -1 || dy > 9) this.respawn(i, center, false);
        }
        (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        if (this.kind === 'fireflies') this.mat.opacity = 0.6 + Math.sin(time * 3) * 0.3;
    }
}

/** A soft round sprite for glows and particles. */
export const glowTexture = (): THREE.Texture => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.6, 'rgba(255,255,255,0.15)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
};
