import type { FoliumLogger, FoliumSourceSong, FoliumStorage } from '@folia/folium';
import type { FanjiaoAlbum, FanjiaoAlbumMeta, FanjiaoHistoryEntry, FanjiaoRequest } from '../contracts';

// 饭角模组的本地分集历史、删除记录与轻量专辑缓存。
const HISTORY_KEY = 'episodeHistory';
const META_KEY = 'albumMeta';
const DEVICE_KEY = 'historyDeviceId';
const EPISODE_LIMIT = 1000;
const TOMBSTONE_LIMIT = 1000;
const META_LIMIT = 2000;
const BACKFILL_ALBUM_LIMIT = 8;
const BACKFILL_BUDGET = 1500;
const BACKFILL_RETRY = 5 * 60_000;
const BACKFILL_REFRESH = 24 * 60 * 60_000;

interface HistoryOptions {
    request?: FanjiaoRequest;
    deviceName?: () => string;
}

export interface FanjiaoHistory {
    list(): Promise<readonly FanjiaoHistoryEntry[]>;
    getEntry(episodeId: string): Promise<FanjiaoHistoryEntry | undefined>;
    beginSession(): number;
    currentEpoch(): number;
    hasManualEditAfter(episodeId: string, epoch: number): boolean;
    record(song: FoliumSourceSong, position: number, duration: number, completed: boolean, startedAt?: number, sessionEpoch?: number): void;
    getAlbumMeta(albumId: string): Promise<FanjiaoAlbumMeta | undefined>;
    listAlbumMeta(): Promise<ReadonlyMap<string, FanjiaoAlbumMeta>>;
    upsertAlbumMeta(...albums: FanjiaoAlbumMeta[]): Promise<void>;
    backfillAlbumMeta(albumIds: readonly string[], signal: AbortSignal): Promise<void>;
    markCompleted(episodeId: string, completed: boolean): Promise<void>;
    markAlbumCompleted(albumId: string, completed: boolean): Promise<void>;
    resetProgress(episodeId: string): Promise<void>;
    resetAlbumProgress(albumId: string): Promise<void>;
    removeEpisode(episodeId: string): Promise<void>;
    removeEpisodes(episodeIds: readonly string[]): Promise<void>;
    removeAlbum(albumId: string): Promise<void>;
    subscribe(listener: () => void): () => void;
}

export const needsAlbumMetaBackfill = (album?: FanjiaoAlbumMeta): boolean => (
    !album?.updatedAt || !album.studio || !album.coverVariants?.portrait
);

export const albumMetaOf = (album: FanjiaoAlbum): FanjiaoAlbumMeta => ({
    id: album.id,
    name: album.name,
    studio: album.publisher || undefined,
    coverUrl: album.coverUrl || undefined,
    coverVariants: album.coverVariants,
    updatedAt: Date.now(),
});

const atEnd = (entry: FanjiaoHistoryEntry) => entry.duration > 0 && entry.position >= entry.duration - 10;

export const resumePositionOf = (entry: FanjiaoHistoryEntry) => (
    entry.completed || entry.position <= 0 || atEnd(entry) ? 0 : entry.position
);

// The most recent checkpoint still worth resuming: unfinished and past the start.
export function latestResume(entries: readonly FanjiaoHistoryEntry[]): FanjiaoHistoryEntry | undefined {
    let latest: FanjiaoHistoryEntry | undefined;
    for (const entry of entries) {
        if (entry.deletedAt !== undefined || !resumePositionOf(entry)) continue;
        if (!latest || entry.listenedAt > latest.listenedAt) latest = entry;
    }
    return latest;
}

export function formatHistoryTime(position: number): string {
    const total = Math.floor(Math.max(0, position));
    const hours = Math.floor(total / 3600);
    const seconds = String(total % 60).padStart(2, '0');
    if (!hours) return `${Math.floor(total / 60)}:${seconds}`;
    return `${hours}:${String(Math.floor(total / 60) % 60).padStart(2, '0')}:${seconds}`;
}

// Keep the newest dramas intact, with the newest episodes retained if one drama alone fills the limit.
function retain(entries: readonly FanjiaoHistoryEntry[]): FanjiaoHistoryEntry[] {
    const active = entries.filter(entry => entry.deletedAt === undefined).sort((a, b) => b.listenedAt - a.listenedAt);
    const tombstones = entries.filter(entry => entry.deletedAt !== undefined)
        .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)).slice(0, TOMBSTONE_LIMIT);
    if (active.length <= EPISODE_LIMIT) return [...active, ...tombstones];
    const counts = new Map<string, number>();
    for (const { albumId } of active) counts.set(albumId, (counts.get(albumId) ?? 0) + 1);
    let remaining = active.length;
    for (const [albumId, count] of [...counts].reverse()) {
        if (remaining <= EPISODE_LIMIT || counts.size === 1) break;
        counts.delete(albumId);
        remaining -= count;
    }
    return [...active.filter(entry => counts.has(entry.albumId)).slice(0, EPISODE_LIMIT), ...tombstones];
}

const mergeCoverVariants = (
    previous?: FanjiaoAlbum['coverVariants'],
    incoming?: FanjiaoAlbum['coverVariants'],
): FanjiaoAlbum['coverVariants'] | undefined => {
    if (!previous && !incoming) return undefined;
    const square = incoming?.square || previous?.square;
    const portrait = incoming?.portrait || previous?.portrait;
    const landscape = incoming?.landscape || previous?.landscape;
    if (!square && !portrait && !landscape) return undefined;
    return {
        ...(square ? { square } : {}),
        ...(portrait ? { portrait } : {}),
        ...(landscape ? { landscape } : {}),
    };
};

// 用模组独立存储保留最近收听位置；不读写旧版的宿主或同步数据。
export function createFanjiaoHistory(storage: FoliumStorage, log: FoliumLogger, options: HistoryOptions = {}): FanjiaoHistory {
    let entries: FanjiaoHistoryEntry[] | undefined;
    let albums: ReadonlyMap<string, FanjiaoAlbumMeta> | undefined;
    let deviceId: string | null | undefined;
    let pending = Promise.resolve();
    let editEpoch = 0;
    const manualEditEpoch = new Map<string, number>();
    const attempted = new Map<string, number>();
    const backfills = new Map<string, Promise<void>>();
    const listeners = new Set<() => void>();
    const loadEntries = async () => {
        if (entries) return entries;
        const stored = await storage.get<FanjiaoHistoryEntry[]>(HISTORY_KEY) ?? [];
        entries = stored.length > EPISODE_LIMIT ? retain(stored) : stored;
        return entries;
    };
    const loadAlbums = async () => albums ??= new Map(Object.entries(await storage.get<Record<string, FanjiaoAlbumMeta>>(META_KEY) ?? {}));
    const read = <T>(work: () => Promise<T>) => {
        const result = pending.then(work);
        pending = result.then(() => {}, () => {});
        return result;
    };
    const update = (work: () => Promise<boolean>) => read(async () => {
        if (!await work()) return;
        for (const listener of listeners) {
            try { listener(); }
            catch (error) { log.warn('[Fanjiao] Listening history subscriber failed', error); }
        }
    });
    const logSaveFailure = (error: unknown) => log.warn('[Fanjiao] Could not save listening history', error);
    const saveEntries = async (next: FanjiaoHistoryEntry[]) => {
        const retained = retain(next);
        await storage.set(HISTORY_KEY, retained);
        entries = retained;
    };
    const stamp = async () => {
        const updatedAt = Date.now();
        const deviceName = (options.deviceName ? options.deviceName() : '').trim() || undefined;
        if (deviceId === undefined) deviceId = await storage.get<string>(DEVICE_KEY) ?? null;
        if (!deviceId && deviceName) {
            const id = crypto.randomUUID();
            await storage.set(DEVICE_KEY, id);
            deviceId = id;
        }
        return { updatedAt, ...(deviceId ? { deviceId, deviceName } : {}) };
    };
    const saveAlbumMetadata = async (incoming: readonly FanjiaoAlbumMeta[]) => {
        const next = new Map(await loadAlbums());
        let changed = false;
        for (const album of incoming) {
            const old = next.get(album.id);
            const studio = album.studio || old?.studio;
            const coverUrl = album.coverUrl || old?.coverUrl;
            const coverVariants = mergeCoverVariants(old?.coverVariants, album.coverVariants);
            const name = album.name || old?.name || '';
            const updatedAt = album.updatedAt ?? old?.updatedAt;
            if (old && old.name === name && old.studio === studio && old.coverUrl === coverUrl
                && old.coverVariants?.square === coverVariants?.square && old.coverVariants?.portrait === coverVariants?.portrait
                && old.coverVariants?.landscape === coverVariants?.landscape && old.updatedAt !== undefined) continue;
            next.set(album.id, { id: album.id, name, studio, coverUrl, coverVariants, updatedAt });
            changed = true;
        }
        if (!changed) return false;
        const retained = next.size <= META_LIMIT ? next : new Map([...next].sort((a, b) =>
            (b[1].updatedAt ?? 0) - (a[1].updatedAt ?? 0)).slice(0, META_LIMIT));
        await storage.set(META_KEY, Object.fromEntries(retained));
        albums = retained;
        return true;
    };
    const edit = (match: (entry: FanjiaoHistoryEntry) => boolean, patch: (entry: FanjiaoHistoryEntry) => Partial<FanjiaoHistoryEntry>) => {
        const epoch = ++editEpoch;
        return update(async () => {
            const previous = await loadEntries();
            const matches = (entry: FanjiaoHistoryEntry) => entry.deletedAt === undefined && match(entry);
            const matched = previous.filter(matches);
            if (!matched.length) return false;
            const fields = await stamp();
            await saveEntries(previous.map(entry => matches(entry) ? { ...entry, ...fields, ...patch(entry) } : entry));
            for (const entry of matched) manualEditEpoch.set(entry.id, epoch);
            return true;
        }).catch((error: unknown) => {
            logSaveFailure(error);
            throw error;
        });
    };
    const mark = (matches: (entry: FanjiaoHistoryEntry) => boolean, completed: boolean) => edit(
        entry => matches(entry) && entry.completed !== completed,
        entry => ({ completed, position: !completed && atEnd(entry) ? 0 : entry.position }),
    );
    const reset = (matches: (entry: FanjiaoHistoryEntry) => boolean) => edit(
        entry => matches(entry) && (entry.position !== 0 || entry.completed),
        () => ({ position: 0, completed: false }),
    );
    const history: FanjiaoHistory = {
        list: () => read(async () => (await loadEntries()).filter(entry => entry.deletedAt === undefined)),
        getEntry: id => read(async () => (await loadEntries()).find(entry => entry.id === id && entry.deletedAt === undefined)),
        beginSession: () => ++editEpoch,
        currentEpoch: () => editEpoch,
        hasManualEditAfter: (id, epoch) => (manualEditEpoch.get(id) ?? 0) > epoch,
        getAlbumMeta: id => read(async () => (await loadAlbums()).get(id)),
        listAlbumMeta: () => read(loadAlbums),
        upsertAlbumMeta: (...meta) => update(() => saveAlbumMetadata(meta)).catch(logSaveFailure),
        async backfillAlbumMeta(albumIds, signal) {
            const request = options.request;
            if (!request || signal.aborted) return;
            const meta = await history.listAlbumMeta();
            const now = performance.now();
            for (const [id, expires] of attempted) if (expires <= now) attempted.delete(id);
            const candidates = [...new Set(albumIds)].filter(id => (
                needsAlbumMetaBackfill(meta.get(id)) && (!attempted.has(id) || backfills.has(id))
            )).slice(0, BACKFILL_ALBUM_LIMIT);
            if (!candidates.length) return;

            // Folium RPC cannot be cancelled. Stop waiting at the deadline and discard late results.
            const budget = new AbortController();
            const deadline = AbortSignal.any([signal, budget.signal]);
            if (deadline.aborted) return;
            const timer = setTimeout(() => budget.abort(), BACKFILL_BUDGET);
            const stop = new Promise<void>(resolve => deadline.addEventListener('abort', () => resolve(), { once: true }));
            const remaining = candidates.values();
            const hydrate = async () => {
                for (const id of remaining) {
                    if (deadline.aborted) return;
                    const inFlight = backfills.get(id);
                    if (inFlight) {
                        await inFlight;
                        continue;
                    }
                    if (attempted.has(id)) continue;
                    attempted.set(id, performance.now() + BACKFILL_RETRY);
                    const task = request('album', { id }).then(album => update(async () => {
                        if (deadline.aborted) return false;
                        const changed = await saveAlbumMetadata([albumMetaOf(album)]);
                        attempted.set(id, performance.now() + BACKFILL_REFRESH);
                        return changed;
                    })).catch((error: unknown) => {
                        if (!deadline.aborted) log.warn('[Fanjiao] Could not backfill listening history album', error);
                    }).finally(() => { backfills.delete(id); });
                    backfills.set(id, task);
                    await task;
                }
            };
            try {
                await Promise.race([Promise.all([hydrate(), hydrate()]), stop]);
            } finally {
                clearTimeout(timer);
            }
        },
        record(song, position, duration, completed, startedAt, sessionEpoch) {
            const album = song.album;
            if (!album) return;
            const listenedAt = Date.now();
            void update(async () => {
                const previous = await loadEntries();
                const old = previous.find(entry => entry.id === song.id);
                const lastEdit = manualEditEpoch.get(song.id);
                const predatesEdit = sessionEpoch !== undefined && lastEdit !== undefined
                    ? sessionEpoch <= lastEdit
                    : old?.deletedAt !== undefined && startedAt !== undefined && startedAt <= old.deletedAt;
                if (predatesEdit) return false;
                const active = old?.deletedAt === undefined ? old : undefined;
                const done = completed;
                if (!active && !done && position <= 0) return false;
                if (active?.position === position && active.completed === done && active.duration === duration
                    && (startedAt === undefined || startedAt <= active.listenedAt)) return false;
                const coverUrl = album.coverUrl || song.coverUrl || active?.coverUrl;
                const meta = (await loadAlbums()).get(album.id);
                const entry: FanjiaoHistoryEntry = {
                    ...active, ...await stamp(), id: song.id, albumId: album.id, albumTitle: album.name,
                    title: song.title, coverUrl, studio: meta?.studio ?? active?.studio,
                    position, duration, completed: done, listenedAt,
                };
                await saveEntries([entry, ...previous.filter(item => item.id !== entry.id)]);
                if (!meta || (!meta.coverUrl && coverUrl)) {
                    try { await saveAlbumMetadata([{ id: album.id, name: album.name, coverUrl }]); }
                    catch (error) { log.warn('[Fanjiao] Could not cache listening history artwork', error); }
                }
                return true;
            }).catch(logSaveFailure);
        },
        markCompleted: (id, completed) => mark(entry => entry.id === id, completed),
        markAlbumCompleted: (albumId, completed) => mark(entry => entry.albumId === albumId, completed),
        resetProgress: id => reset(entry => entry.id === id),
        resetAlbumProgress: albumId => reset(entry => entry.albumId === albumId),
        removeEpisode: id => history.removeEpisodes([id]),
        removeEpisodes(ids) {
            const selected = new Set(ids);
            const deletedAt = Date.now();
            return edit(entry => selected.has(entry.id), () => ({ deletedAt }));
        },
        removeAlbum(albumId) {
            const deletedAt = Date.now();
            return edit(entry => entry.albumId === albumId, () => ({ deletedAt }));
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
    };
    return history;
}
