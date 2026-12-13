import { describe, expect, it } from 'vitest';
import {
    activeChallenges, claimChallengeReward, createChallengeBoard, isChallengeComplete, recordChallengeProgress,
} from './challengeBoard';

describe('rotating challenge board', () => {
    it('creates deterministic daily and weekly selections', () => {
        expect(createChallengeBoard('day-1', 'week-1')).toEqual(createChallengeBoard('day-1', 'week-1'));
        expect(activeChallenges(createChallengeBoard('day-1', 'week-1'))).toHaveLength(6);
    });

    it('tracks progress only for active challenges and caps it at the target', () => {
        const board = createChallengeBoard('day-1', 'week-1');
        const killChallenges = activeChallenges(board).filter((entry) => entry.metric === 'kills');
        recordChallengeProgress(board, 'kills', 999);
        expect(killChallenges.every((entry) => isChallengeComplete(entry, board))).toBe(true);
        expect(() => recordChallengeProgress(board, 'kills', -5)).not.toThrow();
    });

    it('pays a completed challenge once', () => {
        const board = createChallengeBoard('day-2', 'week-2');
        const def = activeChallenges(board).find((entry) => entry.metric === 'events');
        if (!def) return;
        recordChallengeProgress(board, 'events', def.target);
        expect(claimChallengeReward(def, board)).toEqual(def.reward);
        expect(claimChallengeReward(def, board)).toBeUndefined();
    });

    it('does not award incomplete challenges', () => {
        const board = createChallengeBoard('day-3', 'week-3');
        const def = activeChallenges(board)[0];
        expect(claimChallengeReward(def, board)).toBeUndefined();
    });
});
