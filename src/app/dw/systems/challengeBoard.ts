/**
 * Rotating daily and weekly challenge board.
 * Challenges are deterministic for a board key, persist progress in the save, and can only
 * pay out once. The game loop reports events through recordChallengeProgress().
 */
export type ChallengePeriod = 'daily' | 'weekly';
export type ChallengeMetric = 'kills' | 'eliteKills' | 'bossKills' | 'gathered' | 'crafted' | 'instances' | 'events' | 'goldEarned';

export interface ChallengeDef {
    id: string;
    name: string;
    description: string;
    metric: ChallengeMetric;
    target: number;
    period: ChallengePeriod;
    reward: { gold: number; experience: number; valor: number };
}

export interface ChallengeProgress {
    challengeId: string;
    progress: number;
    claimed: boolean;
}

export interface ChallengeBoardState {
    dailyKey: string;
    weeklyKey: string;
    challenges: Record<string, ChallengeProgress>;
}

const DAILY: readonly ChallengeDef[] = [
    { id: 'daily_hunt', name: 'Wildlife Cull', description: 'Defeat 12 creatures in the wild.', metric: 'kills', target: 12, period: 'daily', reward: { gold: 120, experience: 180, valor: 0 } },
    { id: 'daily_elites', name: 'Wanted: Elite', description: 'Defeat 2 elite enemies.', metric: 'eliteKills', target: 2, period: 'daily', reward: { gold: 180, experience: 220, valor: 2 } },
    { id: 'daily_gather', name: 'Gathering Run', description: 'Gather 8 materials.', metric: 'gathered', target: 8, period: 'daily', reward: { gold: 100, experience: 140, valor: 0 } },
    { id: 'daily_craft', name: 'Craftsman’s Touch', description: 'Craft 3 items.', metric: 'crafted', target: 3, period: 'daily', reward: { gold: 150, experience: 200, valor: 1 } },
    { id: 'daily_event', name: 'Light the Signal', description: 'Contribute to 1 regional event.', metric: 'events', target: 1, period: 'daily', reward: { gold: 160, experience: 200, valor: 2 } },
    { id: 'daily_gold', name: 'A Prosperous Day', description: 'Earn 500 gold.', metric: 'goldEarned', target: 500, period: 'daily', reward: { gold: 100, experience: 120, valor: 0 } },
];

const WEEKLY: readonly ChallengeDef[] = [
    { id: 'weekly_boss', name: 'Tyrant Breaker', description: 'Defeat 5 bosses.', metric: 'bossKills', target: 5, period: 'weekly', reward: { gold: 1200, experience: 1800, valor: 15 } },
    { id: 'weekly_instance', name: 'Deep Delver', description: 'Clear 4 instanced activities.', metric: 'instances', target: 4, period: 'weekly', reward: { gold: 1000, experience: 1600, valor: 12 } },
    { id: 'weekly_elite', name: 'The Relentless', description: 'Defeat 20 elite enemies.', metric: 'eliteKills', target: 20, period: 'weekly', reward: { gold: 900, experience: 1400, valor: 10 } },
    { id: 'weekly_craft', name: 'Master Artisan', description: 'Craft 15 items.', metric: 'crafted', target: 15, period: 'weekly', reward: { gold: 900, experience: 1400, valor: 10 } },
    { id: 'weekly_event', name: 'Defender of Aelmoor', description: 'Complete 5 regional events.', metric: 'events', target: 5, period: 'weekly', reward: { gold: 1100, experience: 1600, valor: 14 } },
];

const stableHash = (value: string): number => {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
        hash ^= value.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

const choose = (pool: readonly ChallengeDef[], key: string, count: number): ChallengeDef[] => {
    const ranked = pool.map((entry) => ({ entry, rank: stableHash(key + ':' + entry.id) }));
    return ranked.sort((a, b) => a.rank - b.rank || a.entry.id.localeCompare(b.entry.id))
        .slice(0, Math.min(count, pool.length)).map((item) => item.entry);
};

export const createChallengeBoard = (dailyKey: string, weeklyKey: string): ChallengeBoardState => {
    const challenges: Record<string, ChallengeProgress> = {};
    for (const def of [...choose(DAILY, dailyKey, 3), ...choose(WEEKLY, weeklyKey, 3)]) {
        challenges[def.id] = { challengeId: def.id, progress: 0, claimed: false };
    }
    return { dailyKey, weeklyKey, challenges };
};

export const challengeDefinitions = (): readonly ChallengeDef[] => [...DAILY, ...WEEKLY];

export const activeChallenges = (state: ChallengeBoardState): ChallengeDef[] => {
    const active = new Set(Object.keys(state.challenges));
    return challengeDefinitions().filter((def) => active.has(def.id));
};

/** Adds a positive event amount to every active challenge tracking that metric. */
export const recordChallengeProgress = (
    state: ChallengeBoardState,
    metric: ChallengeMetric,
    amount = 1,
): void => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const delta = Math.floor(amount);
    for (const def of activeChallenges(state)) {
        if (def.metric !== metric) continue;
        const progress = state.challenges[def.id];
        progress.progress = Math.min(def.target, progress.progress + delta);
    }
};

export const isChallengeComplete = (def: ChallengeDef, state: ChallengeBoardState): boolean =>
    (state.challenges[def.id]?.progress ?? 0) >= def.target;

/** Returns the reward exactly once; undefined means incomplete, inactive or already claimed. */
export const claimChallengeReward = (
    def: ChallengeDef,
    state: ChallengeBoardState,
): ChallengeDef['reward'] | undefined => {
    const progress = state.challenges[def.id];
    if (!progress || progress.claimed || progress.progress < def.target) return undefined;
    progress.claimed = true;
    return { ...def.reward };
};

/** Build a fresh board while retaining no progress from the previous rotation. */
export const rotateChallengeBoard = (dailyKey: string, weeklyKey: string): ChallengeBoardState =>
    createChallengeBoard(dailyKey, weeklyKey);
