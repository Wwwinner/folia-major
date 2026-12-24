import type { FanjiaoRequest, HistorySyncError, S3Config } from '../contracts';
import { snapshotsEqual, SyncError, type FanjiaoHistorySyncPayload } from '../historySyncCodec';
import type { FanjiaoHistory } from './history';

// 同步只缓存已确认的远端版本。304 仍需比较本地快照，离线编辑可能尚未上传。
type SyncResult = 's3Synced' | 's3Current' | HistorySyncError;
type Confirmed = { etag: string; payload: FanjiaoHistorySyncPayload };
const SYNC_DEBOUNCE_MS = 4_000;
const SYNC_INTERVAL_MS = 10_000;

export function createFanjiaoHistorySync(
    history: Pick<FanjiaoHistory, 'subscribe' | 'exportSnapshot' | 'mergeSnapshot'>,
    request: FanjiaoRequest,
    report: (result: SyncResult, manual: boolean) => void,
) {
    let config: S3Config | undefined;
    let enabled = false;
    let confirmed: Confirmed | undefined;
    let generation = new AbortController();
    let stopped = false;
    let running: Promise<void> | undefined;
    let active: AbortSignal | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastAutoSyncAt = Number.NEGATIVE_INFINITY;
    let pendingSince: number | undefined;
    let dirty = false;
    let manual = false;
    const unconfirmed = new Set<string>();
    const paused = () => unconfirmed.has(JSON.stringify(config));

    function cancelTimer() {
        clearTimeout(timer);
        timer = undefined;
    }

    async function sync(target: S3Config, signal: AbortSignal, authorize: boolean) {
        let changed = false;
        for (let attempt = 0; attempt <= 3; attempt++) {
            const previous = confirmed;
            const remote = await request('s3SyncPull', { config: target, lastEtag: previous?.etag, authorize });
            signal.throwIfAborted();
            if (remote.status === 'not-modified' && !previous) throw new SyncError('s3Failed');
            const current = remote.status === 'not-modified' ? previous : remote;
            const payload = current && 'payload' in current ? current.payload : undefined;
            const local = payload
                ? await history.mergeSnapshot(payload, { notify: false, signal })
                : { merged: await history.exportSnapshot(), changed: false };
            signal.throwIfAborted();
            changed ||= local.changed;
            if (payload && snapshotsEqual(payload, local.merged)) {
                if (authorize) {
                    await request('s3SyncConfirm', { config: target });
                    signal.throwIfAborted();
                    unconfirmed.delete(JSON.stringify(target));
                }
                confirmed = current?.etag ? { payload, etag: current.etag } : undefined;
                return changed;
            }
            const response = await request('s3SyncPush', {
                config: target, authorize, payload: local.merged, expectedEtag: remote.status === 'empty' ? null : current?.etag ?? undefined,
            });
            signal.throwIfAborted();
            confirmed = undefined;
            if (response.status === 'ok') {
                if (authorize) unconfirmed.delete(JSON.stringify(target));
                if (response.etag) confirmed = { etag: response.etag, payload: local.merged };
                return true;
            }
        }
        throw new SyncError('s3Conflict');
    }

    async function drain() {
        let anyChanged = false;
        while (!stopped && dirty) {
            dirty = false;
            const { signal } = generation;
            active = signal;
            const authorize = manual;
            pendingSince = undefined;
            if (!authorize) lastAutoSyncAt = Date.now();
            try {
                if (!config) throw new SyncError('s3Missing');
                const changed = await sync(config, signal, authorize);
                anyChanged = !signal.aborted && (anyChanged || changed);
            } catch (error) {
                anyChanged = false;
                if (signal.aborted) continue;
                const reason = error instanceof SyncError ? error.reason : 's3Failed';
                if (reason === 's3Unconfirmed') {
                    // 用户可能在后台请求等待主进程核对目标时点了手动同步。
                    if (!authorize && manual) {
                        dirty = true;
                        continue;
                    }
                    if (!paused()) report(reason, manual);
                    unconfirmed.add(JSON.stringify(config));
                }
                if (reason !== 's3Unconfirmed') report(reason, manual);
                manual = false;
                break;
            } finally {
                if (!authorize && !signal.aborted) lastAutoSyncAt = Date.now();
            }
            if (!manual) break;
        }
        if (manual && !stopped) report(anyChanged ? 's3Synced' : 's3Current', true);
        manual = false;
        active = undefined;
        running = undefined;
        if (dirty && enabled) schedule();
    }

    function start(user: boolean) {
        if (stopped) return Promise.resolve();
        cancelTimer();
        manual ||= user;
        if (running) {
            if (!active || active.aborted) dirty = true;
            return running;
        }
        dirty = true;
        running = Promise.resolve().then(drain);
        return running;
    }

    function schedule() {
        if (!config || stopped || (!manual && paused())) return;
        if (running) {
            if (enabled || manual) dirty = true;
            return;
        }
        if (!enabled) return;
        cancelTimer();
        const now = Date.now();
        pendingSince ??= now;
        const target = Math.max(
            lastAutoSyncAt + SYNC_INTERVAL_MS,
            Math.min(now + SYNC_DEBOUNCE_MS, pendingSince + SYNC_INTERVAL_MS),
        );
        const delay = Math.max(0, target - now);
        timer = setTimeout(() => { void start(false); }, delay);
    }

    const unsubscribe = history.subscribe(schedule, { localOnly: true });
    return {
        configure(next: S3Config | undefined, auto: boolean, credentialsChanged = false) {
            if (stopped || (!credentialsChanged && enabled === auto && JSON.stringify(config) === JSON.stringify(next))) return;
            const initial = !config;
            generation.abort();
            generation = new AbortController();
            cancelTimer();
            lastAutoSyncAt = Number.NEGATIVE_INFINITY;
            pendingSince = undefined;
            confirmed = undefined;
            manual = false;
            enabled = auto;
            config = next;
            dirty = !!running && !!config && enabled && !paused();
            if (!config || !enabled || running || paused()) return;
            if (initial) return void start(false);
            schedule();
        },
        syncNow: () => start(true),
        tested(target: S3Config) {
            const key = JSON.stringify(target);
            unconfirmed.delete(key);
            if (stopped || !enabled || manual || key !== JSON.stringify(config)) return;
            generation.abort();
            generation = new AbortController();
            confirmed = undefined;
            schedule();
        },
        stop() {
            stopped = true;
            generation.abort();
            cancelTimer();
            pendingSince = undefined;
            unsubscribe();
        },
    };
}
