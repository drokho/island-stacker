// Daily reward track for RUN games: a finite, forgiving login calendar whose
// progress lives on the server, as a `calendar` rule in rundot/rewards.config.json
// ("missedDay": "continue", "afterLastDay": "stop"). The server decides when a
// claim is due and pays it; this module maps its status onto display defs.
// serverNow() only drives the countdown. See the README.

import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { CalendarRewardStatus, RewardClaimResult } from '@series-inc/rundot-game-sdk';
// ADAPT: copy shared/serverTime.ts into the host alongside this file and fix
// this path to match the host's layout if it differs.
import { serverNow } from '../../shared/serverTime';

/**
 * One slot in the reward track, for display. The server pays from the
 * calendar rule's `days`; keep one def per day, in the same order, so the
 * tiles show what the server pays. The optional fields below are the
 * conventions the reference UI understands; extend this interface with the
 * game's real fields (type, amount, ...).
 */
export interface RewardDef {
    /** Big/full-width reward: the reference UI renders it framed. */
    milestone?: boolean;
    /** Reference-UI default tile text; falls back to '+' + amount when absent. */
    label?: string | number;
    amount?: number;
}

/** Copy for the come-back-tomorrow reminder (config.notification). */
export interface DailyRewardsNotification {
    title: string;
    body: string;
    /** Dedupe custom id for the reminder. Default 'daily_reward'. */
    id?: string;
}

export interface DailyRewardsConfig<R extends RewardDef = RewardDef> {
    /** The calendar rule's reward id in rundot/rewards.config.json (e.g. 'login'). */
    rewardId: string;
    /**
     * Display defs, one per calendar day, in the order of the rule's `days`.
     * The server pays from the rule; these only drive the tiles.
     */
    rewards: R[];
    /**
     * Gate for the whole feature (e.g. `() => save.stats.gamesPlayed >= 4`).
     * Defaults to always unlocked.
     */
    isUnlocked?: () => boolean;
    /**
     * Slots a player already claimed under an older, client-side track, read
     * from the old save. Their bonuses stay: forEachClaimed() covers at least
     * this many. The server still pays currency from day 1. Omit for new games.
     */
    legacyClaimedCount?: () => number;
    /**
     * Runs when the claimed count changes, from a refresh() or a claim. Pass
     * the game's bonus recompute, so permanents catch up after a failed read.
     */
    onClaimedChange?: () => void;
    /**
     * Enables the come-back-tomorrow reminder with this copy. Omit to disable
     * scheduleReminder()/cancelReminder() entirely. `id` is the dedupe custom
     * id (default 'daily_reward').
     */
    notification?: DailyRewardsNotification;
}

/** What claimNext() returns when the server paid. */
export interface DailyRewardClaim<R extends RewardDef = RewardDef> {
    def: R;
    index: number;
    result: RewardClaimResult;
}

export interface DailyRewards<R extends RewardDef = RewardDef> {
    /** The reward track, exposed for UIs to render. Treat as read-only. */
    rewards: R[];
    /** Re-read the rule's status from the server. Call on boot, on resume, and when the popup opens. */
    refresh(): Promise<void>;
    /** False until refresh() has read the rule, and false for good on hosts without rewards. */
    isAvailable(): boolean;
    /** Whether the feature is unlocked at all (config.isUnlocked). */
    isUnlocked(): boolean;
    /** True once every slot in the track has been claimed: forever. */
    isComplete(): boolean;
    /** Index of the next unclaimed slot, or -1 when the track is complete. */
    nextIndex(): number;
    /** True when there's a reward the player can claim right now. */
    canClaimNow(): boolean;
    /** Ask the server to pay the next slot; null when it paid nothing. */
    claimNext(): Promise<DailyRewardClaim<R> | null>;
    /** The error code of the last claim that paid nothing, or null. */
    lastClaimError(): string | null;
    /** Iterate every already-claimed reward def in track order. */
    forEachClaimed(fn: (def: R, index: number) => void): void;
    /** Ms until the next claim: 0 when claimable, else until the server's nextClaimAt, or Infinity. */
    msUntilNextClaim(): number;
    /** Schedule the come-back-tomorrow notification (cancel-first dedupe). */
    scheduleReminder(): Promise<void>;
    /** Cancel the pending reminder. */
    cancelReminder(): Promise<void>;
}

function readErrorCode(error: unknown): string {
    const code = error !== null && typeof error === 'object' ? (error as { code?: unknown }).code : undefined;
    return typeof code === 'string' ? code : 'unknown';
}

export function createDailyRewards<R extends RewardDef = RewardDef>(
    config: DailyRewardsConfig<R>,
): DailyRewards<R> {
    const {
        rewardId,
        rewards,
        isUnlocked = () => true,
        legacyClaimedCount = () => 0,
        onClaimedChange = () => {},
        notification = null,
    } = config;

    const notifId = (notification && notification.id) || 'daily_reward';

    // The rule's last status from the server; null until refresh() lands.
    let status: CalendarRewardStatus | null = null;
    // False once the host answers rewards_unavailable: hide the feature.
    let supported = true;
    let lastError: string | null = null;
    let reportedCount = 0;
    // Server calls run one at a time, so a read can never land after a claim it predates.
    let pending: Promise<unknown> = Promise.resolve();

    function runInOrder<T>(task: () => Promise<T>): Promise<T> {
        const run = pending.then(task, task).then((value) => {
            reportClaimedChange();
            return value;
        });
        pending = run.catch(() => undefined);
        return run;
    }

    async function readStatus(): Promise<void> {
        if (!supported) return;
        try {
            const all = await RundotGameAPI.rewards.list();
            const found = all.find((s) => s.rewardId === rewardId);
            status = found && found.kind === 'calendar' ? found : null;
        } catch (e) {
            // Old app versions and servers can't pay rewards: hide the feature.
            if (readErrorCode(e) === 'rewards_unavailable') supported = false;
            // Anything else (offline, rate limited): keep the last status.
        }
    }

    // Advance the local status from the claim, so a failed re-read can't leave a paid day claimable.
    function applyClaim(result: RewardClaimResult): void {
        if (!status || result.day === undefined) return;
        const lastDay = result.day >= status.days;
        // A `repeat` calendar wraps to day 1; only a `stop` calendar has no next claim.
        const finished = lastDay && result.nextClaimAt === null;
        status = {
            ...status,
            day: finished ? status.days : lastDay ? 1 : result.day + 1,
            finished,
            claimable: false,
            nextClaimAt: result.nextClaimAt,
        };
    }

    function reportClaimedChange(): void {
        const count = claimedCount();
        if (count === reportedCount) return;
        reportedCount = count;
        // A throwing host recompute surfaces as its own error, not as a failed claim.
        queueMicrotask(onClaimedChange);
    }

    async function claimAndRead(): Promise<DailyRewardClaim<R> | null> {
        lastError = null;
        try {
            const result = await RundotGameAPI.rewards.claim(rewardId);
            applyClaim(result);
            await readStatus();
            const index = (result.day ?? 1) - 1;
            const def = rewards[index];
            return def ? { def, index, result } : null;
        } catch (e) {
            lastError = readErrorCode(e);
            if (lastError === 'rewards_unavailable') supported = false;
            await readStatus();
            return null;
        }
    }

    /** Slots the server has paid. `day` is the 1-based day the next claim pays. */
    function claimedCount(): number {
        if (!status) return 0;
        return status.finished ? rewards.length : Math.min(status.day - 1, rewards.length);
    }

    const sys: DailyRewards<R> = {
        rewards,

        refresh(): Promise<void> {
            return runInOrder(readStatus);
        },

        isAvailable(): boolean {
            return supported && status !== null;
        },

        isUnlocked(): boolean {
            return !!isUnlocked();
        },

        isComplete(): boolean {
            return !!status && status.finished;
        },

        /**
         * Index of the next unclaimed slot, or -1 when the track is complete.
         * Independent of the one-per-day gate: this is "which tile is next",
         * not "may I claim it right now".
         */
        nextIndex(): number {
            const c = claimedCount();
            return c >= rewards.length ? -1 : c;
        },

        /**
         * True when there's a reward the player can claim right now: the
         * server said so on the last refresh(), or its nextClaimAt has passed
         * on the trusted clock (so the popup flips at the day rollover without
         * polling). The claim itself is always the server's decision.
         */
        canClaimNow(): boolean {
            if (!sys.isAvailable() || !sys.isUnlocked() || sys.isComplete()) return false;
            if (!status) return false;
            if (status.claimable) return true;
            if (status.blockedBy !== null || status.nextClaimAt === null) return false;
            return serverNow() >= status.nextClaimAt;
        },

        /**
         * Ask the server to pay the next slot. The server pays the currency in
         * the rule's `days`; this only maps the result onto the display def and
         * re-reads the status. onClaimedChange recomputes bonuses; the caller
         * runs the rest of the pipeline: refresh UI, toast, scheduleReminder().
         * Returns null when nothing was paid; lastClaimError() says why.
         */
        async claimNext(): Promise<DailyRewardClaim<R> | null> {
            if (!sys.canClaimNow()) return null;
            return runInOrder(claimAndRead);
        },

        lastClaimError(): string | null {
            return lastError;
        },

        /**
         * Iterate every already-claimed reward def in track order. This is
         * how permanent bonuses stay derived instead of stored: the game's
         * bonus recompute calls this and sums up the milestone effects, so the
         * server's progress is the single source of truth (see README
         * "Patterns"), with legacyClaimedCount() as a floor so bonuses earned
         * under an older client-side track are kept.
         */
        forEachClaimed(fn: (def: R, index: number) => void): void {
            const legacy = Math.min(Math.max(0, legacyClaimedCount()), rewards.length);
            const n = Math.max(claimedCount(), legacy);
            for (let i = 0; i < n; i++) fn(rewards[i], i);
        },

        /**
         * Milliseconds until the next claim becomes available: 0 when
         * claimable right now, the time to the server's nextClaimAt when
         * today's claim is spent, Infinity when the track is complete, still
         * locked, or the time is unknown. Check isComplete()/isUnlocked()
         * before formatting this as a countdown.
         */
        msUntilNextClaim(): number {
            if (!status || sys.isComplete() || !sys.isUnlocked()) return Infinity;
            if (sys.canClaimNow()) return 0;
            if (status.nextClaimAt === null) return Infinity;
            return Math.max(0, status.nextClaimAt - serverNow());
        },

        /**
         * Schedule the come-back-tomorrow notification for just after the
         * next claim opens. Cancel-first dedupe on the custom id, so calling
         * repeatedly never stacks reminders. No-op unless config.notification
         * is set, when the track is complete, or when no time is known.
         *
         * Call it right after a successful claim, while the app is alive.
         * NEVER call from onSleep/onQuit handlers: a hard close tears down
         * the runtime before the RPC reaches the host.
         */
        async scheduleReminder(): Promise<void> {
            if (!notification || sys.isComplete()) return;
            const ms = sys.msUntilNextClaim();
            if (!isFinite(ms) || ms === 0) return;
            try {
                await RundotGameAPI.notifications.cancelNotification(notifId);
                // +60s so it fires safely after the rollover, not racing it.
                const delaySec = Math.ceil(ms / 1000) + 60;
                await RundotGameAPI.notifications.scheduleAsync(
                    notification.title, notification.body, delaySec, notifId);
            } catch { /* mock mode / notifications disabled: never fatal */ }
        },

        /**
         * Cancel the pending reminder. Call at boot when the player is
         * already back and the reward is claimable (or the track finished):
         * a reminder for a task they're looking at is just noise. No-op
         * unless config.notification is set.
         */
        async cancelReminder(): Promise<void> {
            if (!notification) return;
            try {
                await RundotGameAPI.notifications.cancelNotification(notifId);
            } catch { /* swallow */ }
        },
    };

    return sys;
}
