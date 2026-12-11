export interface FieldPoint { x: number; y: number }
export interface FieldInput {
    hero: FieldPoint;
    face: FieldPoint;
    attack: boolean;
    evade: boolean;
    potion: boolean;
}

export interface FieldCombatHooks {
    walkable: (x: number, y: number) => boolean;
    strike: () => boolean;
    hitHero: () => boolean;
    potion: () => void;
    victory: () => void;
    death: () => void;
}

const distance = (a: FieldPoint, b: FieldPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const key = (p: FieldPoint) => `${p.x},${p.y}`;
const neighbors = (p: FieldPoint): FieldPoint[] => [
    { x: p.x, y: p.y - 1 }, { x: p.x + 1, y: p.y },
    { x: p.x, y: p.y + 1 }, { x: p.x - 1, y: p.y },
];

/** Search nearby connected tiles, never crossing an impassable tile. */
const reachable = (start: FieldPoint, walkable: (x: number, y: number) => boolean, limit: number) => {
    const queue = [ start ];
    const paths = new Map<string, { point: FieldPoint; previous?: FieldPoint; steps: number }>();
    paths.set(key(start), { point: start, steps: 0 });
    for (let i = 0; i < queue.length; i++) {
        const point = queue[i], steps = paths.get(key(point))!.steps;
        if (steps >= limit) continue;
        for (const next of neighbors(point)) {
            if (!paths.has(key(next)) && walkable(next.x, next.y)) {
                paths.set(key(next), { point: next, previous: point, steps: steps + 1 });
                queue.push(next);
            }
        }
    }
    return paths;
};

/** Pick a connected, visible spawn; undefined lets the caller use a normal encounter. */
export const fieldSpawn = (hero: FieldPoint, walkable: (x: number, y: number) => boolean): FieldPoint | undefined => {
    const tiles = [ ...reachable(hero, walkable, 5).values() ].filter((entry) => entry.steps >= 3);
    return tiles.length ? tiles[Math.floor(Math.random() * tiles.length)].point : undefined;
};

const nextStep = (from: FieldPoint, target: FieldPoint, walkable: (x: number, y: number) => boolean): FieldPoint | undefined => {
    const end = { x: Math.round(target.x), y: Math.round(target.y) };
    const paths = reachable(from, (x, y) => x === end.x && y === end.y || walkable(x, y), 12);
    let node = paths.get(key(end));
    if (!node?.previous) return undefined;
    while (node.previous && key(node.previous) !== key(from)) {
        node = paths.get(key(node.previous))!;
    }
    return node.point;
};

const clearCorner = (a: FieldPoint, b: FieldPoint, walkable: (x: number, y: number) => boolean): boolean => {
    const ax = Math.round(a.x), ay = Math.round(a.y), bx = Math.round(b.x), by = Math.round(b.y);
    return ax === bx || ay === by || walkable(ax, by) || walkable(bx, ay);
};

/** One ordinary monster fought on the campaign map. Damage and rewards belong to BattleState. */
export class FieldCombat {
    readonly foe: FieldPoint;
    state: 'chase' | 'windup' | 'recover' | 'finished' | 'escaped' = 'chase';
    target?: FieldPoint;
    swing = 0;
    flash = 0;
    private timer = 0.5;
    private attackCd = 0;
    private evadeCd = 0;
    private evading = 0;
    private potionCd = 0;
    private destination?: FieldPoint;

    constructor(spawn: FieldPoint, private readonly hooks: FieldCombatHooks) {
        this.foe = { ...spawn };
    }

    step(delta: number, input: FieldInput) {
        if (this.state === 'finished' || this.state === 'escaped') return;
        if (distance(this.foe, input.hero) > 12) {
            this.state = 'escaped';
            return;
        }
        const dt = Math.max(0, Math.min(delta / 1000, 0.05));
        this.attackCd = Math.max(0, this.attackCd - dt);
        this.evadeCd = Math.max(0, this.evadeCd - dt);
        this.evading = Math.max(0, this.evading - dt);
        this.potionCd = Math.max(0, this.potionCd - dt);
        this.swing = Math.max(0, this.swing - dt);
        this.flash = Math.max(0, this.flash - dt);
        this.timer -= dt;
        if (input.evade && this.evadeCd <= 0) {
            this.evading = 0.3;
            this.evadeCd = 1.1;
        }
        if (input.potion && this.potionCd <= 0) {
            this.potionCd = 4;
            this.hooks.potion();
        }
        if (input.attack && this.attackCd <= 0) {
            this.attackCd = 0.45;
            this.swing = 0.2;
            const dx = this.foe.x - input.hero.x, dy = this.foe.y - input.hero.y;
            const d = Math.hypot(dx, dy);
            if (d < 1.5 && clearCorner(input.hero, this.foe, this.hooks.walkable) &&
                (d < 0.25 || (dx * input.face.x + dy * input.face.y) / d > 0.65)) {
                this.flash = 0.15;
                if (this.hooks.strike()) {
                    this.state = 'finished';
                    this.hooks.victory();
                    return;
                }
            }
        }
        if (this.state === 'chase') {
            const d = distance(this.foe, input.hero);
            const visible = clearCorner(input.hero, this.foe, this.hooks.walkable);
            if (d <= 1.1 && visible) {
                if (this.timer <= 0) {
                    this.state = 'windup';
                    this.target = { ...input.hero };
                    this.timer = 0.65;
                }
                return;
            }
            if (this.destination && !this.hooks.walkable(this.destination.x, this.destination.y) &&
                (this.destination.x !== Math.round(input.hero.x) || this.destination.y !== Math.round(input.hero.y))) {
                this.destination = undefined;
            }
            if (!this.destination) {
                const from = { x: Math.round(this.foe.x), y: Math.round(this.foe.y) };
                this.destination = nextStep(from, input.hero, this.hooks.walkable);
            }
            if (this.destination) {
                const dx = this.destination.x - this.foe.x, dy = this.destination.y - this.foe.y;
                const remaining = Math.hypot(dx, dy);
                const amount = Math.min(remaining, 1.8 * dt);
                if (remaining > 0) {
                    this.foe.x += dx / remaining * amount;
                    this.foe.y += dy / remaining * amount;
                }
                if (remaining <= amount + 0.001) {
                    this.foe.x = this.destination.x;
                    this.foe.y = this.destination.y;
                    this.destination = undefined;
                }
            }
        } else if (this.state === 'windup' && this.timer <= 0) {
            if (this.target && distance(input.hero, this.target) < 0.7 && distance(input.hero, this.foe) < 1.6 &&
                clearCorner(input.hero, this.foe, this.hooks.walkable) && !this.evading) {
                if (this.hooks.hitHero()) {
                    this.state = 'finished';
                    this.hooks.death();
                    return;
                }
            }
            this.target = undefined;
            this.state = 'recover';
            this.timer = 0.8;
        } else if (this.state === 'recover' && this.timer <= 0) {
            this.state = 'chase';
            this.timer = 0.25;
        }
    }
}
