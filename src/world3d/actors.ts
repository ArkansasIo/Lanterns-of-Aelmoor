/**
 * The hero and NPCs: the game's own 16x16 sprite sheets on upright billboards that always face
 * the camera, picking the walk frame for the direction they face relative to the camera.
 */
import * as THREE from 'three';
import { NpcDef } from './types';

/** World directions: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x). */
export const DIR_VEC: [ number, number ][] = [ [ 0, -1 ], [ 1, 0 ], [ 0, 1 ], [ -1, 0 ] ];
export const DIR_RC: [ number, number ][] = [ [ -1, 0 ], [ 0, 1 ], [ 1, 0 ], [ 0, -1 ] ];

type View = 'S' | 'E' | 'N' | 'W';

/** npcs.png frames go S S E E N N W W; hero.png goes S S W W N N E E (see NpcType.ts, PartyTrail.ts). */
const NPC_COLS: Record<View, number> = { S: 0, E: 2, N: 4, W: 6 };
const HERO_COLS: Record<View, number> = { S: 0, W: 2, N: 4, E: 6 };

/** Rows of npcs.png by NPC type (upper-cased, as in NpcType.ts). */
export const NPC_ROWS: Record<string, number> = {
    SOLDIER_GRAY: 0, SOLDIER_RED: 1, MAN_BLUE: 2, WOMAN_BLUE: 3, MERCHANT_GREEN: 4, MERCHANT: 4, OLD_MAN_GRAY: 5, KING: 6, ELDER: 7,
    PRIEST: 8, CHILD: 9, SMITH: 10, SAILOR: 11, NOMAD: 12, STONEKIN: 13, FENFOLK: 14, GATEKEEPER: 15, NOBLE: 16, BOSS_SHADE: 17,
    BOSS_BEAST: 18, BOSS_ROYAL: 19,
};

export interface Sheet {
    texture: THREE.Texture;
    width: number;
    height: number;
}

const SIZE = 1.12;
const shadowGeo = new THREE.CircleGeometry(0.3, 16).rotateX(-Math.PI / 2);
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });

export class Actor {
    readonly root = new THREE.Group();
    readonly sprite: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    row: number;
    col: number;
    dir = 2;
    /** 0..1 progress of the current step; 1 when standing. */
    t = 1;
    fromRow = 0;
    fromCol = 0;
    y = 0;
    fromY = 0;
    toY = 0;
    stepTimer = 0;
    frame = 0;
    nextWander = 1 + Math.random() * 3;
    readonly homeRow: number;
    readonly homeCol: number;

    constructor(private readonly sheet: Sheet, private readonly isHero: boolean, public sheetRow: number, row: number, col: number,
        public readonly npc?: NpcDef) {
        const geo = new THREE.PlaneGeometry(SIZE, SIZE);
        geo.translate(0, SIZE / 2, 0);
        const mat = new THREE.MeshBasicMaterial({ map: sheet.texture, alphaTest: 0.5, side: THREE.DoubleSide });
        this.sprite = new THREE.Mesh(geo, mat);
        this.sprite.renderOrder = 2;
        const shadow = new THREE.Mesh(shadowGeo, shadowMat);
        shadow.position.y = 0.02;
        shadow.renderOrder = 1;
        this.root.add(shadow, this.sprite);
        this.row = row;
        this.col = col;
        this.homeRow = row;
        this.homeCol = col;
        if (npc?.dir) this.dir = { NORTH: 0, EAST: 1, SOUTH: 2, WEST: 3 }[npc.dir.toUpperCase()] ?? 2;
    }

    get moving(): boolean {
        return this.t < 1;
    }

    startStep(dir: number, toRow: number, toCol: number, toY: number) {
        this.dir = dir;
        this.fromRow = this.row;
        this.fromCol = this.col;
        this.fromY = this.y;
        this.row = toRow;
        this.col = toCol;
        this.toY = toY;
        this.t = 0;
    }

    place(row: number, col: number, y: number) {
        this.row = row;
        this.col = col;
        this.y = y;
        this.toY = y;
        this.t = 1;
    }

    /** Advances the step and animation; speed in tiles per second. */
    update(dt: number, speed: number) {
        if (this.t < 1) {
            this.t = Math.min(1, this.t + dt * speed);
            this.y = this.fromY + (this.toY - this.fromY) * this.t;
        }
        this.stepTimer += dt;
        const frameTime = this.isHero ? 0.16 : 0.32;
        if (this.stepTimer > frameTime) {
            this.stepTimer = 0;
            this.frame ^= 1;
        }
    }

    worldPos(): THREE.Vector3 {
        const t = this.t;
        const r = this.t < 1 ? this.fromRow + (this.row - this.fromRow) * t : this.row;
        const c = this.t < 1 ? this.fromCol + (this.col - this.fromCol) * t : this.col;
        return new THREE.Vector3(c + 0.5, this.y, r + 0.5);
    }

    /** Positions the billboard and picks its frame for a camera looking along forward (x, z). */
    sync(fx: number, fz: number, cameraYaw: number) {
        const p = this.worldPos();
        const hop = this.t < 1 ? Math.sin(this.t * Math.PI) * 0.04 : 0;
        this.root.position.set(p.x, p.y + hop, p.z);
        this.sprite.rotation.y = cameraYaw;
        const [ dx, dz ] = DIR_VEC[this.dir];
        const along = dx * fx + dz * fz;
        const across = dx * -fz + dz * fx;
        let view: View;
        if (along > Math.abs(across)) view = 'N';
        else if (along < -Math.abs(across)) view = 'S';
        else view = across > 0 ? 'E' : 'W';
        const col = (this.isHero ? HERO_COLS : NPC_COLS)[view] + this.frame;
        this.setFrame(this.sheetRow, col);
    }

    private lastFrame = -1;

    private setFrame(row: number, col: number) {
        const key = row * 100 + col;
        if (key === this.lastFrame) return;
        this.lastFrame = key;
        const { width, height } = this.sheet;
        const u0 = (col * 17 + 0.02) / width;
        const u1 = (col * 17 + 15.98) / width;
        const v1 = 1 - (row * 17 + 0.02) / height;
        const v0 = 1 - (row * 17 + 15.98) / height;
        const uv = this.sprite.geometry.attributes.uv as THREE.BufferAttribute;
        uv.setXY(0, u0, v1);
        uv.setXY(1, u1, v1);
        uv.setXY(2, u0, v0);
        uv.setXY(3, u1, v0);
        uv.needsUpdate = true;
    }

    setTint(c: THREE.Color) {
        this.sprite.material.color.copy(c);
    }

    dispose() {
        this.sprite.geometry.dispose();
        this.sprite.material.dispose();
    }
}
