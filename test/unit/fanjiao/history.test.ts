import { describe, expect, it, vi } from 'vitest';
import type { FoliumSourceSong } from '@/mods/folium/sources/contract';
import type { FoliumStorage } from '@/mods/folium/contract';
import type { FanjiaoHistoryEntry, FanjiaoRequest } from '../../../sources/fanjiao/contracts';
import { createFanjiaoHistory, latestResume, resumePositionOf } from '../../../sources/fanjiao/client/history';

// 重建 renderer 后继续使用同一个模组数据文件；已完成的集不能覆盖另一集的进度。
const first: FoliumSourceSong = {
    id: '10', title: '第一集', artists: [], album: { id: '20', name: '广播剧' },
};
const second = { ...first, id: '11', title: '第二集' };
const entry = (id: string, position: number, completed: boolean, listenedAt: number): FanjiaoHistoryEntry => ({
    id, albumId: '20', title: id, albumTitle: '广播剧', position, duration: 60, completed, listenedAt,
});

function memoryStorage(stored = new Map<string, unknown>()): FoliumStorage {
    return {
        get: async <T>(key: string) => structuredClone(stored.get(key)) as T | undefined,
        set: async (key, value) => { stored.set(key, structuredClone(value)); },
        has: async key => stored.has(key),
        delete: async key => { stored.delete(key); },
        keys: async () => [...stored.keys()],
    };
}

describe('饭角收听历史', () => {
    it('保留分集完成状态和重播前的进度归零', async () => {
        const storage = memoryStorage();
        const history = createFanjiaoHistory(storage, console);
        history.record(first, 30, 60, false);
        history.record(second, 13.5, 120, false);
        await history.list();
        expect(await createFanjiaoHistory(storage, console).list()).toMatchObject([
            { id: second.id, albumId: '20', position: 13.5, completed: false },
            { id: first.id, albumId: '20', position: 30, completed: false },
        ]);
        history.record(first, 60, 60, true);
        history.record(second, 0, 120, false);
        await history.list();
        expect(await createFanjiaoHistory(storage, console).list()).toMatchObject([
            { id: second.id, albumId: '20', position: 0, completed: false },
            { id: first.id, albumId: '20', position: 60, completed: true },
        ]);
    });

    it('读取旧版分集记录，写入稳定的设备标识和专辑元数据', async () => {
        const legacy = entry(first.id, 15, false, 100);
        const storage = memoryStorage(new Map([['episodeHistory', [legacy]]]));
        const history = createFanjiaoHistory(storage, console, { deviceName: () => '书房' });
        expect(await history.getEntry(first.id)).toEqual(legacy);
        const coverVariants = { square: 'square.jpg', landscape: 'wide.jpg' };
        await history.upsertAlbumMeta({ id: '20', name: '广播剧', studio: '工作室', coverVariants, updatedAt: 100 });
        await history.upsertAlbumMeta({ id: '20', name: '广播剧', coverUrl: 'fallback.jpg', coverVariants: { portrait: 'tall.jpg' } });
        // Explicit undefined keys from upstream DTOs must not wipe cached portrait covers.
        await history.upsertAlbumMeta({ id: '20', name: '广播剧', coverVariants: { square: 'square.jpg', portrait: undefined, landscape: undefined } });
        history.record(first, 20, 60, false);
        const saved = await history.getEntry(first.id);
        expect(saved).toMatchObject({ studio: '工作室', position: 20, updatedAt: expect.any(Number), deviceName: '书房', deviceId: expect.any(String) });
        const reopened = createFanjiaoHistory(storage, console, { deviceName: () => '桌面' });
        expect(await reopened.getAlbumMeta('20')).toMatchObject({ studio: '工作室', coverUrl: 'fallback.jpg',
            coverVariants: { ...coverVariants, portrait: 'tall.jpg' } });
        expect([...(await reopened.listAlbumMeta()).keys()]).toEqual(['20']);
        reopened.record(second, 10, 60, false);
        expect(await reopened.getEntry(second.id)).toMatchObject({ deviceName: '桌面', deviceId: saved?.deviceId });
    });

    it('管理完成状态、归零及删除，且保持原收听日期和订阅生命周期', async () => {
        const stored = new Map<string, unknown>([['episodeHistory', [entry(first.id, 30, false, 100), entry(second.id, 20, false, 200)]]]);
        const history = createFanjiaoHistory(memoryStorage(stored), console);
        const listener = vi.fn();
        const dispose = history.subscribe(listener);
        await history.markCompleted(first.id, true);
        expect(await history.getEntry(first.id)).toMatchObject({ completed: true, listenedAt: 100, updatedAt: expect.any(Number) });
        await history.markCompleted(first.id, false);
        expect(await history.getEntry(first.id)).toMatchObject({ completed: false, position: 30 });
        await history.resetProgress(first.id);
        expect(await history.getEntry(first.id)).toMatchObject({ completed: false, position: 0, listenedAt: 100 });
        await history.removeEpisode(first.id);
        history.record(first, 55, 60, false, 1);
        expect(await history.getEntry(first.id)).toBeUndefined();
        expect((await history.list()).map(item => item.id)).toEqual([second.id]);
        expect(listener).toHaveBeenCalledTimes(4);
        dispose();
        await history.removeAlbum('20');
        expect(await history.list()).toEqual([]);
        expect(listener).toHaveBeenCalledTimes(4);
        expect(stored.get('episodeHistory')).toEqual(expect.arrayContaining([first, second].map(song => expect.objectContaining({
            id: song.id, deletedAt: expect.any(Number), updatedAt: expect.any(Number),
        }))));
    });

    it('批量删除写入失败会拒绝，保留两条记录，并允许现有播放会话继续保存进度', async () => {
        const original = [entry(first.id, 30, false, 100), entry(second.id, 20, false, 200)];
        const storage = memoryStorage(new Map([['episodeHistory', original]]));
        const error = new Error('Disk full');
        vi.spyOn(storage, 'set').mockRejectedValueOnce(error);
        const warn = vi.fn();
        const history = createFanjiaoHistory(storage, { ...console, warn });
        const listener = vi.fn();
        history.subscribe(listener);
        const session = history.beginSession();

        await expect(history.removeEpisodes([first.id, second.id])).rejects.toBe(error);
        expect(warn).toHaveBeenCalledExactlyOnceWith('[Fanjiao] Could not save listening history', error);
        expect(await storage.get('episodeHistory')).toEqual(original);
        expect(await history.list()).toEqual(original);
        expect(listener).not.toHaveBeenCalled();

        history.record(first, 35, 60, false, 100, session);
        history.record(second, 25, 60, false, 200, session);
        expect(await history.getEntry(first.id)).toMatchObject({ position: 35 });
        expect(await history.getEntry(second.id)).toMatchObject({ position: 25 });
    });

    it.each([1000, 900])('本次运行的更新会话可以在时间戳 %i 开始重听已删除的分集', async startedAt => {
        const storage = memoryStorage(new Map([['episodeHistory', [entry(first.id, 30, false, 100)]]]));
        const history = createFanjiaoHistory(storage, console);
        const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
        try {
            const stale = history.beginSession();
            await history.removeEpisode(first.id);
            history.record(first, 40, 60, false, 1001, stale);
            expect(await history.getEntry(first.id)).toBeUndefined();

            const reopened = createFanjiaoHistory(storage, console);
            reopened.record(first, 40, 60, false, startedAt, reopened.beginSession());
            expect(await reopened.getEntry(first.id)).toBeUndefined();

            clock.mockReturnValue(startedAt);
            history.record(first, 5, 60, false, startedAt, history.beginSession());
            expect(await history.getEntry(first.id)).toMatchObject({ position: 5, listenedAt: startedAt });
        } finally {
            clock.mockRestore();
        }
    });

    it('超过 1000 集时先淘汰最旧的剧，并让墓碑独立于有效记录上限', async () => {
        const older = [entry('old-one', 12, false, 3), entry('old-two', 18, false, 4)];
        const recent = Array.from({ length: 998 }, (_, index) => ({ ...entry(String(index), 12, false, 5 + index), albumId: 'recent' }));
        const deleted = { ...entry('deleted', 20, false, 4000), deletedAt: 5000 };
        const storage = memoryStorage(new Map([['episodeHistory', [...older, ...recent, deleted]]]));
        const history = createFanjiaoHistory(storage, console);
        const newest = { ...first, id: 'new', album: { id: 'new-drama', name: '新剧' } };
        history.record(newest, 10, 60, false);
        expect(await history.list()).toHaveLength(999);
        expect(await history.getEntry('old-one')).toBeUndefined();
        expect(await history.getEntry('old-two')).toBeUndefined();
        history.record({ ...newest, id: 'newer' }, 12, 60, false);
        expect(await history.list()).toHaveLength(1000);
        expect(await storage.get('episodeHistory')).toContainEqual(deleted);
    });

    it('每批至多补齐八部剧，合并重复请求，并在冷却期跳过已请求的专辑', async () => {
        const request = vi.fn(async (_operation: string, { id }: { id: string }) => ({ id, name: '广播剧', publisher: '工作室' }));
        const history = createFanjiaoHistory(memoryStorage(), console, { request: request as FanjiaoRequest });
        const signal = new AbortController().signal;
        const ids = Array.from({ length: 10 }, (_, index) => String(20 + index));
        await Promise.all([history.backfillAlbumMeta(ids, signal), history.backfillAlbumMeta(['20', '21'], signal)]);
        expect(request.mock.calls.map(([, { id }]) => id)).toEqual(ids.slice(0, 8));
        await history.backfillAlbumMeta(ids, signal);
        expect(request.mock.calls.map(([, { id }]) => id)).toEqual(ids);
        expect(await history.getAlbumMeta('20')).toMatchObject({ studio: '工作室' });
    });

    it('取消已听完时清空末尾断点，保留中途手动标记的断点', async () => {
        const history = createFanjiaoHistory(memoryStorage(), console);
        for (const position of [60, 50, 49]) {
            history.record(first, position, 60, true);
            await history.markCompleted(first.id, false);
            expect(await history.getEntry(first.id)).toMatchObject({ completed: false, position: position === 49 ? 49 : 0 });
        }
        expect(resumePositionOf({ ...entry('unknown', 90, false, 1), duration: 0 })).toBe(90);
        expect(latestResume([entry('end', 50, false, 2), entry('mid', 49, false, 1)])?.id).toBe('mid');
    });

    it('选择最近一条未完成、未删除且有进度的分集', () => {
        expect(latestResume([
            { ...entry('deleted', 20, false, 600), deletedAt: 700 },
            entry('done', 60, true, 400),
            entry('start', 0, false, 300),
            entry('older', 10, false, 100),
            entry('newer', 20, false, 200),
        ])?.id).toBe('newer');
        expect(latestResume([entry('done', 60, true, 400), entry('start', 0, false, 300)])).toBeUndefined();
    });
});
