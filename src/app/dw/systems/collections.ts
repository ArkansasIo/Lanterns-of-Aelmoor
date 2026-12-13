/**
 * Account-wide collection journal for cosmetics, mounts, pets, recipes, titles and discoveries.
 * This module is intentionally persistence-agnostic: callers store CollectionState with the
 * existing account/save layer. Unlocks are idempotent and safe to merge from multiple characters.
 */
export type CollectionKind = 'appearance' | 'mount' | 'pet' | 'recipe' | 'title' | 'discovery';

export interface CollectionEntry {
    id: string;
    name: string;
    kind: CollectionKind;
    source: string;
    description?: string;
    /** Optional content gate; entries above the character's level remain visible but locked. */
    level?: number;
}

export interface CollectionUnlock {
    entryId: string;
    unlockedAt: number;
    character?: string;
}

export interface CollectionState {
    unlocks: Record<string, CollectionUnlock>;
}

export interface CollectionProgress {
    total: number;
    unlocked: number;
    percent: number;
}

export const COLLECTION_CATEGORIES: readonly CollectionKind[] = [
    'appearance', 'mount', 'pet', 'recipe', 'title', 'discovery',
];

export const createCollectionState = (): CollectionState => ({ unlocks: {} });

export const hasCollectionEntry = (state: CollectionState, entryId: string): boolean =>
    Object.prototype.hasOwnProperty.call(state.unlocks, entryId);

/** Unlocks once. Returns true only when this call adds a new collection entry. */
export const unlockCollectionEntry = (
    state: CollectionState,
    entryId: string,
    unlockedAt = Date.now(),
    character?: string,
): boolean => {
    if (!entryId.trim() || hasCollectionEntry(state, entryId) || !Number.isFinite(unlockedAt)) return false;
    state.unlocks[entryId] = { entryId, unlockedAt: Math.max(0, Math.floor(unlockedAt)), character };
    return true;
};

/** Merge account collections without replacing earlier unlock timestamps. */
export const mergeCollectionStates = (...states: readonly CollectionState[]): CollectionState => {
    const merged = createCollectionState();
    for (const state of states) {
        for (const unlock of Object.values(state.unlocks)) {
            const current = merged.unlocks[unlock.entryId];
            if (!current || unlock.unlockedAt < current.unlockedAt) {
                merged.unlocks[unlock.entryId] = { ...unlock };
            }
        }
    }
    return merged;
};

export const collectionProgress = (
    entries: readonly CollectionEntry[],
    state: CollectionState,
    kind?: CollectionKind,
): CollectionProgress => {
    const filtered = kind ? entries.filter((entry) => entry.kind === kind) : entries;
    const unlocked = filtered.filter((entry) => hasCollectionEntry(state, entry.id)).length;
    const total = filtered.length;
    return { total, unlocked, percent: total === 0 ? 100 : Math.floor(unlocked / total * 100) };
};

/** Search and sort the journal for an in-game collection menu. */
export const queryCollection = (
    entries: readonly CollectionEntry[],
    state: CollectionState,
    options: { kind?: CollectionKind; query?: string; unlocked?: boolean; level?: number } = {},
): CollectionEntry[] => {
    const query = options.query?.trim().toLocaleLowerCase();
    return entries.filter((entry) => {
        if (options.kind && entry.kind !== options.kind) return false;
        if (options.unlocked !== undefined && hasCollectionEntry(state, entry.id) !== options.unlocked) return false;
        if (options.level !== undefined && entry.level !== undefined && entry.level > options.level) return false;
        if (query && ![entry.name, entry.source, entry.description ?? ''].some((value) => value.toLocaleLowerCase().includes(query))) return false;
        return true;
    }).slice().sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
};
