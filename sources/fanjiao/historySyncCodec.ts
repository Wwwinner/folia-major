import type { EntryRank, FanjiaoAlbumMeta, FanjiaoHistoryEntry, HistorySyncError } from './contracts';
import { FANJIAO_ID } from './contracts';

// 本地 JSON 和 S3 共用 v1 格式。只复制公开字段，拒绝部分损坏的快照，避免回传时覆盖远端。
export interface FanjiaoHistorySyncPayload {
    version: 1;
    exportedAt: number;
    entries: readonly FanjiaoHistoryEntry[];
    albums: readonly FanjiaoAlbumMeta[];
}

export const MAX_HISTORY_BYTES = 16 * 1024 * 1024;
const MAX_TEXT_LENGTH = 8192;
export const EPISODE_LIMIT = 1000;
export const META_LIMIT = 2000;
const variants = ['square', 'portrait', 'landscape'] as const;
const details = ['coverUrl', 'studio'] as const;

export class SyncError extends Error {
    constructor(readonly reason: HistorySyncError) {
        super(reason);
    }
}

function object(value: unknown) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new SyncError('historyInvalid');
    return value as Record<string, unknown>;
}

function number(value: unknown) {
    if (typeof value !== 'number' || !(value >= 0 && value <= Number.MAX_SAFE_INTEGER)) throw new SyncError('historyInvalid');
    return value;
}

function text(value: unknown) {
    if (typeof value !== 'string' || value.length > MAX_TEXT_LENGTH) throw new SyncError('historyInvalid');
    return value;
}

function title(value: unknown) {
    const result = text(value);
    if (!result.trim()) throw new SyncError('historyInvalid');
    return result;
}

function id(value: unknown) {
    const result = text(value);
    if (!FANJIAO_ID.test(result)) throw new SyncError('historyInvalid');
    return result;
}

const optionalText = (value: unknown) => value === undefined ? undefined : text(value) || undefined;
const timestamp = (value: unknown) => value === undefined ? undefined : number(value);

export function rank(entry: FanjiaoHistoryEntry): EntryRank {
    return [Math.max(entry.updatedAt ?? 0, entry.deletedAt ?? 0, entry.listenedAt),
        Number(entry.deletedAt !== undefined), entry.listenedAt, Number(entry.completed),
        entry.position, entry.duration, entry.deviceId ?? ''];
}

function compare(a: readonly (string | number)[], b: readonly (string | number)[]) {
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return a[i] > b[i] ? 1 : -1;
    }
    return 0;
}

function parseEntry(raw: unknown): FanjiaoHistoryEntry {
    const row = object(raw);
    if (typeof row.completed !== 'boolean') throw new SyncError('historyInvalid');
    const entry: FanjiaoHistoryEntry = {
        id: id(row.id), albumId: id(row.albumId), title: title(row.title), albumTitle: title(row.albumTitle),
        position: number(row.position), duration: number(row.duration), completed: row.completed,
        listenedAt: number(row.listenedAt), updatedAt: timestamp(row.updatedAt), deletedAt: timestamp(row.deletedAt),
        deviceId: optionalText(row.deviceId), deviceName: optionalText(row.deviceName),
        studio: optionalText(row.studio), coverUrl: optionalText(row.coverUrl),
    };
    if (row.inherited !== undefined) {
        const inherited = object(row.inherited);
        for (const key of details) {
            const source = inherited[key];
            if (source === undefined) continue;
            if (!Array.isArray(source) || source.length !== 7 || !entry[key]) throw new SyncError('historyInvalid');
            const origin: EntryRank = [number(source[0]), number(source[1]), number(source[2]), number(source[3]),
                number(source[4]), number(source[5]), text(source[6])];
            if (compare(origin, rank(entry)) >= 0) throw new SyncError('historyInvalid');
            (entry.inherited ??= {})[key] = origin;
        }
    }
    return entry;
}

function parseAlbum(raw: unknown): FanjiaoAlbumMeta {
    const row = object(raw);
    const album: FanjiaoAlbumMeta = {
        id: id(row.id), name: title(row.name), updatedAt: timestamp(row.updatedAt),
        studio: optionalText(row.studio), coverUrl: optionalText(row.coverUrl),
    };
    if (row.coverVariants !== undefined) {
        const covers = object(row.coverVariants);
        for (const key of variants) {
            const value = optionalText(covers[key]);
            if (value) album.coverVariants = { ...album.coverVariants, [key]: value };
        }
    }
    if (row.inherited !== undefined) {
        const inherited = object(row.inherited);
        for (const key of [...details, ...variants]) {
            const origin = timestamp(inherited[key]);
            if (origin === undefined) continue;
            if (origin >= (album.updatedAt ?? 0) || !albumField(album, key)) throw new SyncError('historyInvalid');
            (album.inherited ??= {})[key] = origin;
        }
    }
    return album;
}

export function parseSyncPayload(raw: unknown): FanjiaoHistorySyncPayload {
    const value = object(raw);
    if (value.version !== 1 || !Array.isArray(value.entries) || !Array.isArray(value.albums)
        || value.entries.length > 2 * EPISODE_LIMIT || value.albums.length > META_LIMIT) throw new SyncError('historyInvalid');
    const payload: FanjiaoHistorySyncPayload = {
        version: 1, exportedAt: number(value.exportedAt),
        entries: Array.from(value.entries, parseEntry), albums: Array.from(value.albums, parseAlbum),
    };
    if (new TextEncoder().encode(JSON.stringify(payload)).length > MAX_HISTORY_BYTES) throw new SyncError('historyTooLarge');
    return payload;
}

// 本地写入保持同一毫秒内的插入顺序，跨设备合并先按 id 排好平局。
export function retain(entries: readonly FanjiaoHistoryEntry[]) {
    const active = entries.filter(entry => entry.deletedAt === undefined).sort((a, b) => b.listenedAt - a.listenedAt);
    const tombstones = entries.filter(entry => entry.deletedAt !== undefined)
        .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)).slice(0, EPISODE_LIMIT);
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

// 补齐字段保留来源优先级，否则 A 缺图先借了 C 的旧图，再遇到 B 的新图会误判成 A 的图。
function mergeEntry(a: FanjiaoHistoryEntry, b: FanjiaoHistoryEntry) {
    const order = (entry: FanjiaoHistoryEntry) => [...rank(entry), entry.updatedAt ?? -1, entry.deletedAt ?? -1,
        entry.albumId, entry.albumTitle, entry.title, entry.deviceName ?? ''];
    const winner = compare(order(a), order(b)) >= 0 ? a : b;
    const result = { ...winner };
    delete result.inherited;
    for (const key of details) {
        const fieldRank = (entry: FanjiaoHistoryEntry) => entry.inherited?.[key] ?? rank(entry);
        const fieldOrder = (entry: FanjiaoHistoryEntry) => [...fieldRank(entry), entry[key] ?? ''];
        const source = !a[key] || (b[key] && compare(fieldOrder(a), fieldOrder(b)) < 0) ? b : a;
        if (!source[key]) continue;
        result[key] = source[key];
        if (compare(fieldRank(source), rank(winner)) < 0) (result.inherited ??= {})[key] = fieldRank(source);
    }
    return result;
}

const albumField = (album: FanjiaoAlbumMeta, key: typeof details[number] | typeof variants[number]) =>
    key === 'studio' || key === 'coverUrl' ? album[key] : album.coverVariants?.[key];

// 本机时钟可能落后，编辑后的记录不能保留高于自身优先级的字段来源。
export function pruneEntryInherited(entry: FanjiaoHistoryEntry): FanjiaoHistoryEntry {
    const result = { ...entry };
    delete result.inherited;
    for (const key of details) {
        const source = entry.inherited?.[key];
        if (!entry[key] || !source) continue;
        const origin: EntryRank = [...source];
        origin[6] = origin[6].slice(0, MAX_TEXT_LENGTH);
        if (compare(origin, rank(entry)) < 0) (result.inherited ??= {})[key] = origin;
    }
    return result;
}

export function pruneAlbumInherited(album: FanjiaoAlbumMeta, previous?: FanjiaoAlbumMeta,
    incoming: FanjiaoAlbumMeta = album): FanjiaoAlbumMeta {
    const result = { ...album };
    delete result.inherited;
    for (const key of [...details, ...variants]) {
        if (!albumField(album, key)) continue;
        const origin = albumField(incoming, key) ? incoming.inherited?.[key]
            : previous?.inherited?.[key] ?? previous?.updatedAt ?? 0;
        if (origin !== undefined && origin < (album.updatedAt ?? 0)) (result.inherited ??= {})[key] = origin;
    }
    return result;
}

const clip = (value?: string) => value?.slice(0, MAX_TEXT_LENGTH) || undefined;
const localTitle = (value: string) => clip(value.trim());

// 旧版模组存储允许无名专辑和超长设备名称，只在生成对外快照时修整。
export function localSnapshot(rows: readonly FanjiaoHistoryEntry[], metadata: ReadonlyMap<string, FanjiaoAlbumMeta>): FanjiaoHistorySyncPayload {
    const names = new Map<string, string>();
    const entries = rows.map(row => {
        const albumTitle = localTitle(row.albumTitle);
        if (albumTitle && !names.has(row.albumId)) names.set(row.albumId, albumTitle);
        return pruneEntryInherited({
            ...row, title: localTitle(row.title) || row.id,
            albumTitle: albumTitle || localTitle(metadata.get(row.albumId)?.name ?? '') || row.albumId,
            deviceName: clip(row.deviceName), deviceId: clip(row.deviceId),
            studio: clip(row.studio), coverUrl: clip(row.coverUrl),
        });
    });
    const albums: FanjiaoAlbumMeta[] = [];
    for (const album of metadata.values()) {
        const name = localTitle(album.name) || names.get(album.id);
        if (!name) continue;
        const covers = album.coverVariants;
        albums.push(pruneAlbumInherited({
            ...album, name, studio: clip(album.studio), coverUrl: clip(album.coverUrl),
            coverVariants: covers && {
                square: clip(covers.square), portrait: clip(covers.portrait), landscape: clip(covers.landscape),
            },
        }));
    }
    return { version: 1, exportedAt: Date.now(), entries, albums };
}

function mergeAlbum(a: FanjiaoAlbumMeta, b: FanjiaoAlbumMeta) {
    const order = (album: FanjiaoAlbumMeta) => [album.updatedAt ?? -1, album.name];
    const winner = compare(order(a), order(b)) >= 0 ? a : b;
    const result: FanjiaoAlbumMeta = { id: winner.id, name: winner.name, updatedAt: winner.updatedAt };
    for (const key of [...details, ...variants]) {
        const time = (album: FanjiaoAlbumMeta) => album.inherited?.[key] ?? album.updatedAt ?? 0;
        const left = albumField(a, key);
        const right = albumField(b, key);
        const source = !left || (right && compare([time(a), left], [time(b), right]) < 0) ? b : a;
        const value = albumField(source, key);
        if (!value) continue;
        if (time(source) < (winner.updatedAt ?? 0)) (result.inherited ??= {})[key] = time(source);
        if (key === 'studio' || key === 'coverUrl') {
            result[key] = value;
            continue;
        }
        result.coverVariants = { ...result.coverVariants, [key]: value };
    }
    return result;
}

function byId<T extends { id: string }>(rows: readonly T[], merge: (a: T, b: T) => T) {
    const unique = new Map<string, T>();
    for (const row of rows) {
        const previous = unique.get(row.id);
        unique.set(row.id, previous ? merge(previous, row) : row);
    }
    return [...unique.values()].sort((a, b) => compare([a.id], [b.id]));
}

export function mergeHistorySnapshots(local: FanjiaoHistorySyncPayload, remote: FanjiaoHistorySyncPayload): FanjiaoHistorySyncPayload {
    return {
        version: 1, exportedAt: Math.max(local.exportedAt, remote.exportedAt),
        entries: retain(byId([...local.entries, ...remote.entries], mergeEntry)),
        albums: byId([...local.albums, ...remote.albums], mergeAlbum)
            .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)).slice(0, META_LIMIT),
    };
}

export function snapshotChanges(a: FanjiaoHistorySyncPayload, b: FanjiaoHistorySyncPayload) {
    const normalize = (rows: readonly unknown[]) => JSON.stringify(
        rows,
        (_, value: unknown) => {
            if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
            return Object.fromEntries(Object.entries(value).sort(([left], [right]) => compare([left], [right])));
        },
    );
    return {
        entries: normalize(byId(a.entries, mergeEntry)) !== normalize(byId(b.entries, mergeEntry)),
        albums: normalize(byId(a.albums, mergeAlbum)) !== normalize(byId(b.albums, mergeAlbum)),
    };
}

export function snapshotsEqual(a: FanjiaoHistorySyncPayload, b: FanjiaoHistorySyncPayload) {
    const changes = snapshotChanges(a, b);
    return !changes.entries && !changes.albums;
}
