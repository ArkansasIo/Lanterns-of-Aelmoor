import { afterEach, describe, expect, it, vi } from 'vitest';
import { DwGame } from './DwGame';
import { RoamingState } from './RoamingState';
import { createCombatSettings } from './systems/combat';
import { FieldCombat } from './systems/fieldCombat';

describe('contextual field actions', () => {
    afterEach(() => vi.restoreAllMocks());

    it('talks to the facing NPC in action mode', () => {
        const game = new DwGame();
        game.assets.set('font', { cellW: 8, cellH: 9 });
        game.story.combat = { ...createCombatSettings(), mode: 'action' };
        vi.spyOn(game, 'getMap').mockReturnValue({ chests: new Map() } as never);
        vi.spyOn(game, 'getNpcHeroIsFacing').mockReturnValue({} as never);
        const state = new RoamingState(game);
        const talk = vi.spyOn(state, 'talkToNpc').mockImplementation(() => {});
        expect(state.tryContextAction()).toBe(true);
        expect(talk).toHaveBeenCalledOnce();
    });

    describe('campaign field encounters', () => {
        afterEach(() => {
            document.querySelectorAll('[role="dialog"]').forEach((dialog) => dialog.remove());
            vi.restoreAllMocks();
        });

        it('starts an ordinary action encounter on the map and abandons it on transition', () => {
            const game = new DwGame();
            game.assets.set('font', { cellW: 8, cellH: 9 });
            game.assets.set('enemies', { slime: {
                name: 'Slime', image: 'slime', damagedImage: 'slimedamaged', str: 3, agility: 2,
                hp: 10, resist: {}, dodge: 0, xp: 5, gp: 4, ai: 'attackOnly',
            } });
            game.story.combat = { ...createCombatSettings(), mode: 'action' };
            vi.spyOn(game, 'getMap').mockReturnValue({
                name: 'field', width: 20, height: 20,
                getProperty: (name: string, fallback: unknown) => name === 'encounterPool' ? 'slime' : fallback,
            } as never);
            vi.spyOn(game, 'getCollisionLayer').mockReturnValue({ getData: () => 0 } as never);
            vi.spyOn(game.worldEvents, 'bountyEncounter').mockReturnValue(undefined);
            vi.spyOn(game.worldEvents, 'eventScale').mockReturnValue(1);
            vi.spyOn(game.ui, 'showTip').mockImplementation(() => {});
            const end = vi.spyOn(game.social, 'onBattleEnd').mockImplementation(() => {});
            const state = new RoamingState(game);
            game.setState(state);
            expect(game.startRandomEncounter()).toBe(true);
            expect(game.state).toBe(state);
            expect(state.hasFieldBattle()).toBe(true);
            expect(game.startRandomEncounter()).toBe(false);

            const step = vi.spyOn(FieldCombat.prototype, 'step');
            vi.spyOn(document, 'hasFocus').mockReturnValue(true);
            const dialog = document.createElement('div');
            dialog.setAttribute('role', 'dialog');
            document.body.appendChild(dialog);
            state.update(50);
            expect(step).not.toHaveBeenCalled();
            dialog.remove();

            game.keybinds.hub = 'B'.charCodeAt(0);
            const pressed = vi.spyOn(game.inputManager, 'isKeyDown').mockImplementation((key) => key === game.keybinds.hub);
            state['updateFieldBattle'](50);
            expect(step).toHaveBeenLastCalledWith(50, expect.objectContaining({ potion: true }));
            pressed.mockImplementation((key) => key === 'H'.charCodeAt(0));
            state['updateFieldBattle'](50);
            expect(step).toHaveBeenLastCalledWith(50, expect.objectContaining({ potion: true }));
            pressed.mockRestore();

            state.leaving();
            expect(state.hasFieldBattle()).toBe(false);
            expect(end).toHaveBeenCalledWith(false);

            game.startEncounter('slime', { pageId: 1, flag: 'boss:slime' });
            expect(game.state).toBe(state);
            expect(state.hasFieldBattle()).toBe(true);
            state.leaving();
        });
    });

    it('opens a chest underfoot before checking for NPCs', () => {
        const game = new DwGame();
        game.assets.set('font', { cellW: 8, cellH: 9 });
        game.story.combat = { ...createCombatSettings(), mode: 'action' };
        vi.spyOn(game, 'getMap').mockReturnValue({ chests: new Map([ [ `${game.hero.mapRow},${game.hero.mapCol}`, {} ] ]) } as never);
        const npc = vi.spyOn(game, 'getNpcHeroIsFacing');
        const state = new RoamingState(game);
        const take = vi.spyOn(state, 'take').mockImplementation(() => {});
        expect(state.tryContextAction()).toBe(true);
        expect(take).toHaveBeenCalledOnce();
        expect(npc).not.toHaveBeenCalled();
    });

    it('keeps the classic command menu behavior in turn mode', () => {
        const game = new DwGame();
        game.assets.set('font', { cellW: 8, cellH: 9 });
        game.story.combat = createCombatSettings();
        const state = new RoamingState(game);
        expect(state.tryContextAction()).toBe(false);
    });
});
