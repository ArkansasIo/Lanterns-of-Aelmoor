import { describe, expect, it } from 'vitest';
import { Adventure, LANTERNS, SHRINE } from './world';

const idle = { x: 0, y: 0, attack: false, interact: false };

describe('The Last Ember', () => {
    it('opens the shrine only after all three lanterns are lit', () => {
        const game = new Adventure();
        game.enemies = [];
        for (const [ index, lantern ] of LANTERNS.entries()) {
            Object.assign(game.hero, lantern);
            game.step(0, { ...idle, interact: true });
            expect(game.gateOpen).toBe(index === 2);
        }
    });

    it('blocks the shrine until the lanterns are lit', () => {
        const game = new Adventure();
        game.enemies = [];
        Object.assign(game.hero, { x: 18.6, y: 7.5 });
        game.step(0.05, { ...idle, x: 1 });
        expect(game.hero.x).toBe(18.6);
        game.lanterns.fill(true);
        game.step(0.05, { ...idle, x: 1 });
        expect(game.hero.x).toBeGreaterThan(18.6);
    });

    it('requires defeating the guardian before claiming the ember', () => {
        const game = new Adventure();
        game.lanterns.fill(true);
        Object.assign(game.hero, SHRINE);
        game.step(0, { ...idle, interact: true });
        expect(game.state).toBe('playing');
        const boss = game.enemies.find((enemy) => enemy.boss)!;
        Object.assign(game.hero, { x: boss.x - 1, y: boss.y, faceX: 1, faceY: 0 });
        for (let i = 0; i < 5; i++) {
            game.hero.cooldown = 0;
            game.step(0, { ...idle, attack: true });
        }
        expect(boss.hp).toBe(0);
        Object.assign(game.hero, SHRINE);
        game.step(0, { ...idle, interact: true });
        expect(game.state).toBe('victory');
    });

    it('damages the hero on contact with a brief invulnerability window', () => {
        const game = new Adventure();
        Object.assign(game.hero, { x: game.enemies[0].x, y: game.enemies[0].y });
        game.step(0, idle);
        game.step(0, idle);
        expect(game.hero.hp).toBe(5);
        game.hero.hp = 1;
        game.hero.invulnerable = 0;
        game.step(0, idle);
        expect(game.state).toBe('defeat');
    });
});
