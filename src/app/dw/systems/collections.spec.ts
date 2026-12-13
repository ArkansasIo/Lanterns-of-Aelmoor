import { describe, expect, it } from 'vitest';
import {
    CollectionEntry, collectionProgress, createCollectionState, hasCollectionEntry, mergeCollectionStates,
    queryCollection, unlockCollectionEntry,
} from './collections';

const entries: CollectionEntry[] = [
    { id: 'mount_ash', name: 'Ashen Stag', kind: 'mount', source: 'World boss', level: 20 },
    { id: 'pet_wisp', name: 'Wisp', kind: 'pet', source: 'Elderwood egg' },
    { id: 'title_wayfarer', name: 'Wayfarer', kind: 'title', source: 'Exploration' },
];

describe('collection journal', () => {
    it('unlocks an entry once and rejects invalid timestamps', () => {
        const state = createCollectionState();
        expect(unlockCollectionEntry(state, 'mount_ash', 100)).toBe(true);
        expect(unlockCollectionEntry(state, 'mount_ash', 200)).toBe(false);
        expect(unlockCollectionEntry(state, 'pet_wisp', Number.NaN)).toBe(false);
        expect(hasCollectionEntry(state, 'mount_ash')).toBe(true);
    });

    it('merges account collections and keeps the earliest unlock', () => {
        const first = createCollectionState();
        const second = createCollectionState();
        unlockCollectionEntry(first, 'mount_ash', 200, 'A');
        unlockCollectionEntry(second, 'mount_ash', 100, 'B');
        unlockCollectionEntry(second, 'pet_wisp', 300, 'B');
        const merged = mergeCollectionStates(first, second);
        expect(merged.unlocks.mount_ash.unlockedAt).toBe(100);
        expect(hasCollectionEntry(merged, 'pet_wisp')).toBe(true);
    });

    it('calculates progress and filters by kind, text and unlock status', () => {
        const state = createCollectionState();
        unlockCollectionEntry(state, 'pet_wisp', 1);
        expect(collectionProgress(entries, state).percent).toBe(33);
        expect(collectionProgress(entries, state, 'mount').percent).toBe(0);
        expect(queryCollection(entries, state, { kind: 'pet', unlocked: true })).toHaveLength(1);
        expect(queryCollection(entries, state, { query: 'boss', unlocked: false })).toHaveLength(1);
        expect(queryCollection(entries, state, { level: 10 })).toHaveLength(2);
    });

    it('treats an empty category as complete', () => {
        expect(collectionProgress([], createCollectionState()).percent).toBe(100);
    });
});
