export const WIDTH = 24;
export const HEIGHT = 14;
export const LANTERNS = [ { x: 5.5, y: 3.5 }, { x: 11.5, y: 10.5 }, { x: 16.5, y: 3.5 } ];
export const GATE = { x: 19, y: 7 };
export const SHRINE = { x: 22, y: 7 };

export interface Point { x: number; y: number }
export interface Enemy extends Point { hp: number; boss: boolean; hurt: number }
export interface Input { x: number; y: number; attack: boolean; interact: boolean }

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export class Adventure {
    hero = { x: 2.5, y: 7.5, faceX: 1, faceY: 0, hp: 6, invulnerable: 0, swing: 0, cooldown: 0 };
    lanterns = LANTERNS.map(() => false);
    enemies: Enemy[] = [
        { x: 8.5, y: 5.5, hp: 2, boss: false, hurt: 0 },
        { x: 13.5, y: 8.5, hp: 2, boss: false, hurt: 0 },
        { x: 17.5, y: 6.5, hp: 2, boss: false, hurt: 0 },
        { x: 21.5, y: 7.5, hp: 5, boss: true, hurt: 0 },
    ];
    message = 'Light the three lanterns to open the shrine.';
    state: 'playing' | 'defeat' | 'victory' = 'playing';

    get gateOpen(): boolean {
        return this.lanterns.every(Boolean);
    }

    private blocked(x: number, y: number): boolean {
        if (x < 0.35 || x > WIDTH - 0.35 || y < 0.35 || y > HEIGHT - 0.35) {
            return true;
        }
        // The shrine wall has one opening, sealed until the lanterns are lit.
        return x > 18.65 && x < 20.35 && (y < 6.35 || y > 8.65 || !this.gateOpen);
    }

    private move(point: Point, dx: number, dy: number) {
        if (!this.blocked(point.x + dx, point.y)) {
            point.x += dx;
        }
        if (!this.blocked(point.x, point.y + dy)) {
            point.y += dy;
        }
    }

    step(dt: number, input: Input) {
        if (this.state !== 'playing') {
            return;
        }
        dt = clamp(dt, 0, 0.05);
        const h = this.hero;
        h.cooldown = Math.max(0, h.cooldown - dt);
        h.swing = Math.max(0, h.swing - dt);
        h.invulnerable = Math.max(0, h.invulnerable - dt);
        const length = Math.hypot(input.x, input.y);
        if (length) {
            h.faceX = input.x / length;
            h.faceY = input.y / length;
            this.move(h, h.faceX * dt * 3.6, h.faceY * dt * 3.6);
        }
        if (input.interact) {
            const index = LANTERNS.findIndex((lantern) => distance(h, lantern) < 1.25);
            if (index >= 0) {
                if (!this.lanterns[index]) {
                    this.lanterns[index] = true;
                    this.message = this.gateOpen ? 'The shrine gate opens. Face the shade within.' : 'A lantern wakes. Its light holds back the dark.';
                } else {
                    this.message = 'This lantern is already lit.';
                }
            } else if (distance(h, SHRINE) < 1.5 && this.gateOpen) {
                if (this.enemies.some((enemy) => enemy.boss && enemy.hp > 0)) {
                    this.message = 'The shrine is guarded by the last shade.';
                } else {
                    this.state = 'victory';
                    this.message = 'The Ember is safe. Dawn returns to Elderwood.';
                }
            } else if (distance(h, GATE) < 2 && !this.gateOpen) {
                this.message = 'The gate needs the light of all three lanterns.';
            } else {
                this.message = 'Find the lanterns and press E to light them.';
            }
        }
        if (input.attack && h.cooldown <= 0) {
            h.cooldown = 0.4;
            h.swing = 0.2;
            for (const enemy of this.enemies) {
                const dx = enemy.x - h.x, dy = enemy.y - h.y;
                const d = Math.hypot(dx, dy);
                if (enemy.hp > 0 && d < 1.45 && (d < 0.35 || (dx * h.faceX + dy * h.faceY) / d > 0.35)) {
                    enemy.hp--;
                    enemy.hurt = 0.18;
                }
            }
        }
        for (const enemy of this.enemies) {
            enemy.hurt = Math.max(0, enemy.hurt - dt);
            if (enemy.hp <= 0) {
                continue;
            }
            const d = distance(h, enemy);
            if (d < 4 && d > 0.65) {
                const speed = enemy.boss ? 1.45 : 1.05;
                this.move(enemy, (h.x - enemy.x) / d * speed * dt, (h.y - enemy.y) / d * speed * dt);
            }
            if (d < 0.7 && h.invulnerable <= 0) {
                h.hp--;
                h.invulnerable = 1;
                if (h.hp <= 0) {
                    this.state = 'defeat';
                    this.message = 'The light fades. Press R to try again.';
                    return;
                }
            }
        }
    }
}
