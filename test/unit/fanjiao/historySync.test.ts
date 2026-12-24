import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFanjiaoHistory } from '../../../sources/fanjiao/client/history';
import { createFanjiaoHistorySync } from '../../../sources/fanjiao/client/historySync';
import type { FanjiaoParams, FanjiaoRequest, FanjiaoResponses } from '../../../sources/fanjiao/contracts';
import { parseSyncPayload, SyncError } from '../../../sources/fanjiao/historySyncCodec';
import { createFanjiaoService } from '../../../sources/fanjiao/main/service';
import { createS3Sync } from '../../../sources/fanjiao/main/s3Sync';
import type { FoliumStorage } from '@folia/folium';

// 真实历史队列与调度器共享一个内存仓库，手动控制远端完成时机。
const config = { endpoint: 'https://s3.test', bucket: 'demo' };
const row = { id: '1', albumId: '2', albumTitle: 'A', title: 'E', duration: 60, position: 20, listenedAt: 1, completed: false };
const snapshot = { version: 1, exportedAt: 1, entries: [row], albums: [] } as const;
const pulled = { status: 'ok', payload: snapshot, etag: '"v1"' } as const;
const song = { id: row.id, title: row.title, artists: [], album: { id: row.albumId, name: row.albumTitle } };

function setup(remote: (operation: keyof FanjiaoResponses, params: FanjiaoParams) => Promise<unknown>) {
    vi.useFakeTimers();
    const data = new Map<string, unknown>();
    const storage: FoliumStorage = {
        get: async <T>(key: string) => data.get(key) as T | undefined,
        set: async (key, value) => { data.set(key, structuredClone(value)); },
        delete: async key => { data.delete(key); },
        keys: async () => [...data.keys()],
        has: async key => data.has(key),
    };
    const warn = vi.fn();
    const history = createFanjiaoHistory(storage, { ...console, warn });
    const request = vi.fn(remote);
    const report = vi.fn();
    const sync = createFanjiaoHistorySync(history, request as FanjiaoRequest, report);
    return { sync, history, request, report, data, storage, warn };
}

afterEach(() => { vi.useRealTimers(); });

describe('饭角双向同步', () => {
    it('持续播放 35 秒，每 5 秒写入进度，每 10 秒自动同步', async () => {
        const pulls: number[] = [];
        const { sync, history } = setup(async operation => {
            if (operation === 's3SyncPush') return { status: 'ok', etag: null };
            pulls.push(Date.now() - started);
            return pulled;
        });
        const started = Date.now();
        sync.configure(config, true);
        for (let seconds = 5; seconds <= 35; seconds += 5) {
            await vi.advanceTimersByTimeAsync(5_000);
            history.record(song, seconds, 60, false);
            await history.getEntry(row.id);
        }
        expect(pulls).toEqual([0, 10_000, 20_000, 30_000]);
        sync.stop();
    });

    it('空闲后每 2 秒编辑一次，从首次编辑起最多等待 10 秒', async () => {
        const { sync, history, request } = setup(async operation =>
            operation === 's3SyncPull' ? pulled : { status: 'ok', etag: null });
        sync.configure(config, true);
        await vi.advanceTimersByTimeAsync(15_000);
        for (let i = 0; i < 5; i++) {
            if (i) await vi.advanceTimersByTimeAsync(2_000);
            await history.markCompleted(row.id, i % 2 === 0);
        }
        await vi.advanceTimersByTimeAsync(1_999);
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(request.mock.calls[1][0]).toBe('s3SyncPull');
        sync.stop();
    });

    it('空闲超过 6 秒后单次编辑仍防抖 4 秒', async () => {
        const { sync, history, request } = setup(async operation =>
            operation === 's3SyncPull' ? pulled : { status: 'ok', etag: null });
        sync.configure(config, true);
        await vi.advanceTimersByTimeAsync(7_000);
        await history.resetProgress(row.id);
        await vi.advanceTimersByTimeAsync(3_999);
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(request.mock.calls[1][0]).toBe('s3SyncPull');
        sync.stop();
    });

    it('自动同步期间的新编辑等本轮结束 10 秒后再追赶', async () => {
        let release!: () => void;
        const waiting = new Promise<void>(resolve => { release = resolve; });
        const { sync, history, request } = setup(async () => {
            await waiting;
            return pulled;
        });
        sync.configure(config, true);
        await vi.advanceTimersByTimeAsync(5_000);
        await history.mergeSnapshot(snapshot);
        release();
        await vi.advanceTimersByTimeAsync(9_999);
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(request).toHaveBeenCalledTimes(2);
        sync.stop();
    });

    it('启动只拉一次，连续编辑防抖，304 后上传本地修改，配置变化清除标签', async () => {
        const { sync, history, request } = setup(async (operation, params) => {
            if (operation === 's3SyncPush') return { status: 'ok', etag: '"v2"' };
            if (params.lastEtag) return { status: 'not-modified' };
            return pulled;
        });
        sync.configure(config, true);
        await vi.advanceTimersByTimeAsync(5000);
        expect(request).toHaveBeenCalledOnce();
        await history.resetProgress(row.id);
        await vi.advanceTimersByTimeAsync(3000);
        await history.markCompleted(row.id, true);
        await vi.advanceTimersByTimeAsync(3999);
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(request).toHaveBeenNthCalledWith(2, 's3SyncPull', { config, lastEtag: '"v1"', authorize: false });
        expect(request.mock.calls[2][1]).toMatchObject({ expectedEtag: '"v1"', payload: { entries: [{ completed: true, position: 0 }] } });
        sync.configure({ ...config, bucket: 'other' }, true);
        await sync.syncNow();
        expect(request.mock.calls[3][1].lastEtag).toBeUndefined();
        sync.stop();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('304 重新按时间合并，时钟偏慢设备的旧编辑不能冲掉远端', async () => {
        const newer = { ...snapshot, entries: [{ ...row, updatedAt: 300 }] };
        const { sync, history, request } = setup(async (_, params) =>
            params.lastEtag ? { status: 'not-modified' } : { ...pulled, payload: newer });
        vi.setSystemTime(100);
        sync.configure(config, false);
        await sync.syncNow();
        await history.resetProgress(row.id);
        expect((await history.getEntry(row.id))?.position).toBe(0);
        await sync.syncNow();
        expect(request.mock.calls.map(([operation]) => operation)).toEqual([
            's3SyncPull', 's3SyncConfirm', 's3SyncPull', 's3SyncConfirm',
        ]);
        expect(request.mock.calls[2][1].lastEtag).toBe('"v1"');
        expect(await history.getEntry(row.id)).toEqual(newer.entries[0]);
        sync.stop();
    });

    it.each(['test', 'manual'])('未确认配置只提示一次并暂停，%s 确认后恢复', async method => {
        let trusted = false;
        const { sync, request, report, history } = setup(async (operation, params) => {
            if (operation === 's3SyncConfirm') trusted = true;
            if (!trusted && !params.authorize) throw new SyncError('s3Unconfirmed');
            return pulled;
        });
        sync.configure(config, true);
        await vi.advanceTimersByTimeAsync(0);
        expect(report).toHaveBeenCalledExactlyOnceWith('s3Unconfirmed', false);
        await history.mergeSnapshot(snapshot);
        sync.configure(config, false);
        sync.configure(config, true);
        await vi.advanceTimersByTimeAsync(5000);
        expect(request).toHaveBeenCalledOnce();
        if (method === 'test') {
            trusted = true;
            sync.tested(config);
            await vi.advanceTimersByTimeAsync(4000);
        }
        if (method === 'manual') await sync.syncNow();
        expect(request.mock.calls[1][1].authorize).toBe(method === 'manual');
        await history.resetProgress(row.id);
        await vi.advanceTimersByTimeAsync(4000);
        expect(request.mock.calls.filter(([name]) => name === 's3SyncPull').at(-1)?.[1].authorize).toBe(false);
        sync.stop();
    });

    it('追赶轮次失败时手动同步只报告一次失败', async () => {
        let release!: () => void;
        const waiting = new Promise<void>(resolve => { release = resolve; });
        let uploads = 0;
        const { sync, history, report } = setup(async operation => {
            if (operation === 's3SyncPull') return { status: 'empty', etag: null };
            if (++uploads === 2) throw new SyncError('s3Forbidden');
            await waiting;
            return { status: 'ok', etag: '"v2"' };
        });
        sync.configure(config, false);
        const pending = sync.syncNow();
        await vi.advanceTimersByTimeAsync(0);
        await history.mergeSnapshot(snapshot);
        release();
        await pending;
        expect(report).toHaveBeenCalledExactlyOnceWith('s3Forbidden', true);
        expect(vi.getTimerCount()).toBe(0);
        sync.stop();
    });

    it.each([true, false])('失败时有新编辑只按自动开关 %s 防抖重试', async enabled => {
        let fail!: () => void;
        const waiting = new Promise<never>((_, reject) => { fail = reject; });
        const { sync, history, report, request } = setup(() => waiting);
        sync.configure(config, enabled);
        const pending = sync.syncNow();
        await vi.advanceTimersByTimeAsync(0);
        await history.mergeSnapshot(snapshot);
        fail();
        await pending;
        expect(report).toHaveBeenCalledExactlyOnceWith('s3Failed', true);
        await vi.advanceTimersByTimeAsync(3999);
        expect(request).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        expect(request).toHaveBeenCalledTimes(enabled ? 2 : 1);
        expect(vi.getTimerCount()).toBe(0);
        sync.stop();
    });

    it.each([true, false])('自动同步 %s 时并发手动请求共用一次上传，上传期间的编辑随后追赶', async enabled => {
        let release!: () => void;
        const wait = new Promise<void>(resolve => { release = resolve; });
        const { sync, history, request } = setup(async operation => {
            if (operation === 's3SyncPull') return { status: 'empty', etag: null };
            await wait;
            return { status: 'ok', etag: '"v2"' };
        });
        await history.mergeSnapshot(snapshot);
        sync.configure(config, enabled);
        const first = sync.syncNow();
        await vi.advanceTimersByTimeAsync(0);
        expect(sync.syncNow()).toBe(first);
        await history.removeEpisode(row.id);
        expect(request).toHaveBeenCalledTimes(2);
        release();
        await first;
        expect(request).toHaveBeenCalledTimes(4);
        expect(request.mock.calls[3][1].payload?.entries[0].deletedAt).toBeDefined();
        sync.stop();
    });

    it('连续冲突只重试三次，每次重新读取最新进度', async () => {
        const { sync, history, request, report } = setup(async operation =>
            operation === 's3SyncPull' ? pulled : { status: 'conflict' });
        await history.mergeSnapshot(snapshot);
        await history.resetProgress(row.id);
        sync.configure(config, false);
        await sync.syncNow();
        expect(request).toHaveBeenCalledTimes(8);
        for (const [operation, params] of request.mock.calls) {
            if (operation === 's3SyncPush') expect(params.payload?.entries[0].position).toBe(0);
        }
        expect(report).toHaveBeenCalledWith('s3Conflict', true);
        sync.stop();
    });

    it('停止后丢弃未返回的请求，无写回、提示或定时器', async () => {
        let resolve!: (value: typeof pulled) => void;
        const { sync, data, report } = setup(() => new Promise<typeof pulled>(done => { resolve = done; }));
        sync.configure(config, true);
        const pending = sync.syncNow();
        await vi.advanceTimersByTimeAsync(0);
        sync.stop();
        resolve(pulled);
        await pending;
        expect(data.size).toBe(0);
        expect(report).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('已暂停的目标在手动拉取后上传失败时不会恢复自动同步', async () => {
        const { sync, request, report, history } = setup(async (operation, params) => {
            if (!params.authorize) throw new SyncError('s3Unconfirmed');
            if (operation === 's3SyncPull') return { status: 'empty', etag: null };
            throw new SyncError('s3Forbidden');
        });
        sync.configure(config, true);
        await vi.advanceTimersByTimeAsync(0);
        await sync.syncNow();
        expect(report).toHaveBeenLastCalledWith('s3Forbidden', true);
        await history.mergeSnapshot(snapshot);
        await vi.advanceTimersByTimeAsync(5000);
        expect(request.mock.calls.map(([operation]) => operation)).toEqual(['s3SyncPull', 's3SyncPull', 's3SyncPush']);
        sync.stop();
    });

    it('播放开始后合入远端 15 秒进度，仍能保存 80 秒和最终播完状态', async () => {
        const { history } = setup(async () => pulled);
        const session = history.beginSession();
        const startedAt = Date.now();
        await history.mergeSnapshot({ ...snapshot, entries: [{ ...row, duration: 120, position: 15 }] });
        expect(history.hasManualEditAfter(row.id, session)).toBe(false);
        history.record(song, 80, 120, false, startedAt, session);
        expect(await history.getEntry(row.id)).toMatchObject({ position: 80, completed: false });
        history.record(song, 120, 120, true, startedAt, session);
        expect(await history.getEntry(row.id)).toMatchObject({ position: 120, completed: true });
    });

    it('本地删除后新开的会话不能复活随后合入的更晚远端墓碑', async () => {
        const { history } = setup(async () => pulled);
        vi.setSystemTime(1000);
        await history.mergeSnapshot(snapshot);
        await history.removeEpisode(row.id);
        vi.setSystemTime(1100);
        const session = history.beginSession();
        const startedAt = Date.now();
        await history.mergeSnapshot({ ...snapshot, entries: [{ ...row, deletedAt: 1200 }] });
        vi.setSystemTime(1300);
        history.record(song, 30, 60, false, startedAt, session);
        expect(await history.getEntry(row.id)).toBeUndefined();
        expect((await history.exportSnapshot()).entries[0].deletedAt).toBe(1200);
    });

    it('队列内合并已提交的本地修改，旧会话不能复活远端删除', async () => {
        const { history } = setup(async () => pulled);
        await history.mergeSnapshot(snapshot);
        const editing = history.markCompleted(row.id, true);
        const merged = await history.mergeSnapshot(snapshot);
        await editing;
        expect(merged.changed).toBe(false);
        expect(merged.merged.entries[0].completed).toBe(true);
        const session = history.beginSession();
        await history.mergeSnapshot({ ...snapshot, entries: [{ ...row, deletedAt: Date.now() + 1 }] });
        history.record(song, 30, 60, false, Date.now(), session);
        expect(await history.list()).toEqual([]);
        expect((await history.exportSnapshot()).entries[0].deletedAt).toBeDefined();
    });
});

describe('饭角历史合并落盘', () => {
    const album = { id: '2', name: 'A', updatedAt: 10 };
    const incoming = { ...snapshot, entries: [{ ...row, position: 40, updatedAt: 10 }], albums: [album] };
    it.each(['second-failed', 'abort-first', 'abort-second', 'abort-before'])('%s 提交前取消，提交后仅写盘失败回滚', async mode => {
        const { history, storage, data } = setup(async () => pulled);
        const before = { ...snapshot, albums: [{ ...album, name: 'old', updatedAt: 1 }] };
        await history.mergeSnapshot(before);
        const original = structuredClone(data);
        const epoch = history.beginSession();
        const listener = vi.fn();
        history.subscribe(listener);
        const controller = new AbortController();
        const set = storage.set;
        let count = 0;
        storage.set = async (key, value) => {
            count++;
            if (count === 2 && mode === 'second-failed') throw new Error('disk');
            await set(key, value);
            if ((count === 1 && mode === 'abort-first') || (count === 2 && mode === 'abort-second')) controller.abort();
        };
        if (mode === 'abort-before') controller.abort();
        const commit = history.mergeSnapshot(incoming, { signal: controller.signal });
        if (mode === 'abort-first' || mode === 'abort-second') {
            expect((await commit).changed).toBe(true);
            expect(data.get('episodeHistory')).toEqual(incoming.entries);
            expect(data.get('albumMeta')).toEqual({ '2': album });
            expect(listener).toHaveBeenCalledOnce();
            return;
        }
        await expect(commit).rejects.toThrow();
        if (mode === 'abort-before') expect(count).toBe(0);
        expect(data).toEqual(original);
        expect(await history.exportSnapshot()).toMatchObject({ entries: before.entries, albums: before.albums });
        expect(history.hasManualEditAfter(row.id, epoch)).toBe(false);
        expect(listener).not.toHaveBeenCalled();
    });

    it('回滚也失败则清空缓存，从真实存储重读', async () => {
        const { history, storage, warn } = setup(async () => pulled);
        const set = storage.set;
        storage.set = async (key, value) => {
            if (key === 'episodeHistory') throw new Error('disk');
            await set(key, value);
        };
        storage.delete = async () => { throw new Error('rollback'); };
        await expect(history.mergeSnapshot(incoming)).rejects.toThrow('disk');
        expect(warn).toHaveBeenCalledOnce();
        expect(await history.exportSnapshot()).toMatchObject({ entries: [], albums: [album] });
    });

    it('只写变化的键，预检缩进后超过限额的快照', async () => {
        const { history, storage } = setup(async () => pulled);
        const set = vi.spyOn(storage, 'set');
        await history.mergeSnapshot(snapshot);
        await history.mergeSnapshot({ ...snapshot, albums: [album] });
        expect(set.mock.calls.map(([key]) => key)).toEqual(['episodeHistory', 'albumMeta']);
        const name = 'x'.repeat(8192);
        const albums = Array.from({ length: 2000 }, (_, i) => ({ id: String(i + 1), name, studio: 'x'.repeat(110), updatedAt: 11 }));
        await expect(history.mergeSnapshot({ ...snapshot, albums })).rejects.toThrow('historyTooLarge');
        expect(set).toHaveBeenCalledTimes(2);
    });
});

describe('饭角本地快照兼容性', () => {
    it('慢时钟重置进度后去除超出当前优先级的来源', async () => {
        const { history } = setup(async () => pulled);
        vi.setSystemTime(100);
        await history.mergeSnapshot({ ...snapshot, entries: [{
            ...row, updatedAt: 300, studio: 'S', inherited: { studio: [200, 0, 1, 0, 20, 60, ''] },
        }] });
        await history.resetProgress(row.id);
        expect((await history.getEntry(row.id))?.inherited).toBeUndefined();
        const exported = parseSyncPayload(JSON.parse(JSON.stringify(await history.exportSnapshot())));
        expect(exported.entries[0]).toMatchObject({ position: 0, studio: 'S', updatedAt: 100 });
    });

    it('新设备名截断，历史长文本和空名称导出后仍能重导入和上传', async () => {
        const { storage, data } = setup(async () => pulled);
        const long = 'x'.repeat(8193);
        const history = createFanjiaoHistory(storage, console, { deviceName: () => long });
        history.record(song, 30, 60, false);
        const saved = await history.getEntry(row.id);
        expect(saved?.deviceName).toHaveLength(128);
        const first = parseSyncPayload(await history.exportSnapshot());
        data.set('episodeHistory', [{ ...saved, deviceName: long, title: '  ', studio: long }]);
        data.set('albumMeta', { '2': { id: '2', name: '' }, '3': { id: '3', name: ' ' } });
        const exported = parseSyncPayload(await createFanjiaoHistory(storage, console).exportSnapshot());
        expect(exported.albums).toEqual([{ id: '2', name: 'A' }]);
        expect(exported.entries[0].deviceName).toHaveLength(8192);
        expect(exported.entries[0].studio).toHaveLength(8192);
        const s3 = createS3Sync({ get: async () => 'example' }, storage, async () => new Response(null, { status: 200 }));
        const service = createFanjiaoService({ storage, s3, mediaUrl: path => path });
        try {
            for (const payload of [first, exported]) {
                expect(await service.rpc('s3SyncPush', { config, payload, authorize: true, expectedEtag: null }))
                    .toMatchObject({ ok: true, data: { status: 'ok' } });
            }
        } finally {
            service.dispose();
        }
    });

    it('无封面播放和专辑更新不抬高旧封面与工作室的优先级', async () => {
        const { history } = setup(async () => pulled);
        vi.setSystemTime(50);
        const at = (time: number, cover: string) => ({
            ...snapshot, entries: [{ ...row, updatedAt: time, coverUrl: cover, studio: cover }],
            albums: [{ id: '2', name: 'A', updatedAt: time, coverUrl: cover, coverVariants: { square: cover } }],
        });
        await history.mergeSnapshot(at(20, 'old'));
        await history.mergeSnapshot({ ...snapshot, entries: [{ ...row, updatedAt: 40 }],
            albums: [{ id: '2', name: 'A', updatedAt: 40 }] });
        history.record(song, 35, 60, false);
        await history.upsertAlbumMeta({ id: '2', name: 'Updated', updatedAt: 50 });
        const stored = parseSyncPayload(await history.exportSnapshot());
        expect(stored.entries[0].inherited?.coverUrl?.[0]).toBe(20);
        expect(stored.albums[0].inherited).toMatchObject({ coverUrl: 20, square: 20 });
        await history.mergeSnapshot(at(30, 'new'));
        expect(await history.getEntry('1')).toMatchObject({ position: 35, coverUrl: 'new', studio: 'new' });
        expect(await history.getAlbumMeta('2')).toMatchObject({ name: 'Updated', coverUrl: 'new', coverVariants: { square: 'new' } });
    });
});
