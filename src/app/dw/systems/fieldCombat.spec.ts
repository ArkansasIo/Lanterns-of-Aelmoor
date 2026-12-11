import { describe, expect, it, vi } from 'vitest';
import { FieldCombat, FieldCombatHooks, FieldInput, fieldSpawn } from './fieldCombat';

const input: FieldInput = { hero: { x: 2, y: 2 }, face: { x: 1, y: 0 }, attack: false, evade: false, potion: false };
const hooks = (over: Partial<FieldCombatHooks> = {}): FieldCombatHooks => ({
    walkable: (x, y) => x >= 0 && y >= 0 && x < 8 && y < 8,
    strike: () => false,
    hitHero: () => false,
    potion: () => {},
    victory: () => {},
    death: () => {},
    ...over,
});
const advance = (combat: FieldCombat, count: number, controls = input) => {
    for (let i = 0; i < count; i++) combat.step(50, controls);
};

describe('field combat', () => {
    it('spawns only on a connected tile and falls back when trapped', () => {
        expect(fieldSpawn({ x: 2, y: 2 }, () => false)).toBeUndefined();
        const spawn = fieldSpawn({ x: 2, y: 2 }, (x, y) => x === 2 && y >= 0 && y <= 7);
        expect(spawn?.x).toBe(2);
        expect(Math.abs(spawn!.y - 2)).toBeGreaterThanOrEqual(3);
    });

    it('strikes in front with a cooldown and awards victory once', () => {
        const strike = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
        const victory = vi.fn();
        const combat = new FieldCombat({ x: 3, y: 2 }, hooks({ strike, victory }));
        const attack = { ...input, attack: true };
        combat.step(50, { ...attack, face: { x: -1, y: 0 } });
        expect(strike).not.toHaveBeenCalled();
        advance(combat, 20, attack);
        expect(strike).toHaveBeenCalledTimes(2);
        expect(victory).toHaveBeenCalledOnce();
        expect(combat.state).toBe('finished');
    });

    it('cannot strike through a blocked corner', () => {
        const strike = vi.fn();
        const combat = new FieldCombat({ x: 3, y: 3 }, hooks({
            walkable: (x, y) => !(x === 3 && y === 2 || x === 2 && y === 3),
            strike,
        }));
        combat.step(50, { ...input, face: { x: 1, y: 1 }, attack: true });
        expect(strike).not.toHaveBeenCalled();
    });

    it('lets the hero evade a telegraphed blow, then handles a lethal hit', () => {
        const hitHero = vi.fn().mockReturnValue(true);
        const death = vi.fn();
        const combat = new FieldCombat({ x: 3, y: 2 }, hooks({ hitHero, death }));
        advance(combat, 12);
        expect(combat.state).toBe('windup');
        advance(combat, 10);
        combat.step(50, { ...input, evade: true });
        advance(combat, 4);
        expect(hitHero).not.toHaveBeenCalled();
        advance(combat, 60);
        expect(hitHero).toHaveBeenCalledOnce();
        expect(death).toHaveBeenCalledOnce();
        expect(combat.state).toBe('finished');
    });

    it('paths around blocked tiles instead of walking through them', () => {
        const combat = new FieldCombat({ x: 5, y: 2 }, hooks({ walkable: (x, y) =>
            x >= 0 && y >= 0 && x < 8 && y < 8 && !(x === 4 && y >= 1 && y <= 3) }));
        for (let i = 0; i < 80; i++) {
            combat.step(50, input);
            expect(Math.round(combat.foe.x) === 4 && Math.round(combat.foe.y) >= 1 && Math.round(combat.foe.y) <= 3).toBe(false);
        }
        expect(combat.foe.x).toBeLessThan(4);
    });

    it('lets the hero escape without awarding rewards', () => {
        const victory = vi.fn(), death = vi.fn();
        const combat = new FieldCombat({ x: 2, y: 2 }, hooks({ victory, death }));
        combat.step(50, { ...input, hero: { x: 20, y: 2 } });
        expect(combat.state).toBe('escaped');
        expect(victory).not.toHaveBeenCalled();
        expect(death).not.toHaveBeenCalled();
    });
});
