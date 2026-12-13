import { describe, expect, it, vi } from 'vitest';
import type { FoliumClientApi, FoliumStorage } from '@folia/folium';
import type { FanjiaoAlbum, FanjiaoHistoryEntry, FanjiaoRequest, FanjiaoResponses } from '../../../sources/fanjiao/contracts';
import { createFanjiaoHistory } from '../../../sources/fanjiao/client/history';
import { createFanjiaoTimeline, timelineBucketIdOf } from '../../../sources/fanjiao/client/historyTimeline';

// 单元测试：验证饭角 timeline@1 的时间分桶、按剧/按集模式、断点续播、单条编辑与元数据回填。
const DAY_MS = 24 * 60 * 60 * 1000;

function createMemoryStorage(initial: Record<string, unknown> = {}): FoliumStorage {
    const data = new Map<string, unknown>(Object.entries(initial));
    return {
        get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
        set: async (key, value) => { data.set(key, structuredClone(value)); },
        keys: async () => [...data.keys()],
        has: async key => data.has(key),
        delete: async key => { data.delete(key); },
    };
}

function createFakeFolium(): FoliumClientApi {
    return {
        log: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
        ui: { toast: vi.fn() },
        i18n: {
            key: (k: string) => ({ i18nKey: k }),
            text: (k: string) => k,
        },
    } as unknown as FoliumClientApi;
}

describe('饭角时间线辅助函数', () => {
    it('按本地自然日分入今天、本周与更早三个桶', () => {
        const now = new Date(2026, 11, 7, 15, 0, 0).getTime();
        const todayMorning = new Date(2026, 11, 7, 0, 1, 0).getTime();
        const yesterday = new Date(2026, 11, 6, 23, 59, 0).getTime();
        const sunday = new Date(2026, 11, 13, 23, 59, 0).getTime();
        const monday = new Date(2026, 11, 7).getTime();

        expect(timelineBucketIdOf(todayMorning, now)).toBe('today');
        expect(timelineBucketIdOf(yesterday, now)).toBe('earlier');
        expect(timelineBucketIdOf(monday, sunday)).toBe('week');
        expect(timelineBucketIdOf(monday - 1, sunday)).toBe('earlier');
    });
});

describe('createFanjiaoTimeline', () => {
    const now = new Date(2026, 11, 10, 15, 0, 0).getTime();
    const entries: FanjiaoHistoryEntry[] = [
        {
            id: 'ep-1', title: '第07集', albumId: 'a1', albumTitle: '雾港夜班电台',
            position: 420, duration: 840, completed: false, listenedAt: now - 12 * 60_000,
        },
        {
            id: 'ep-2', title: '第06集', albumId: 'a1', albumTitle: '雾港夜班电台',
            position: 800, duration: 800, completed: true, listenedAt: now - 60 * 60_000,
        },
        {
            id: 'ep-3', title: '番外', albumId: 'a2', albumTitle: '白夜天文台',
            position: 600, duration: 600, completed: true, listenedAt: now - 2 * DAY_MS,
        },
        {
            id: 'ep-4', title: '第01集', albumId: 'a3', albumTitle: '深海回响',
            position: 120, duration: 600, completed: false, listenedAt: now - 10 * DAY_MS,
        },
    ];

    it('午夜重新分组，周一将上周移入更早，停用和卸载释放定时器', async () => {
        vi.useFakeTimers();
        const saturday = new Date(2026, 11, 12, 23, 59, 59);
        vi.setSystemTime(saturday);
        const storage = createMemoryStorage({ episodeHistory: [{ ...entries[0], listenedAt: saturday.getTime() }] });
        const history = createFanjiaoHistory(storage, console);
        const controller = new AbortController();
        const timeline = createFanjiaoTimeline(createFakeFolium(), history, controller.signal, { onPlayEntry: vi.fn() });
        const bucket = () => timeline.getSnapshot().buckets[0].id;
        try {
            timeline.onActivate?.();
            timeline.onActivate?.();
            await vi.advanceTimersByTimeAsync(0);
            expect(bucket()).toBe('today');
            expect(vi.getTimerCount()).toBe(1);
            await vi.advanceTimersByTimeAsync(1000);
            expect(bucket()).toBe('week');
            await vi.advanceTimersByTimeAsync(DAY_MS);
            expect(bucket()).toBe('earlier');
            expect(vi.getTimerCount()).toBe(1);
            timeline.onDeactivate?.();
            expect(vi.getTimerCount()).toBe(0);
            timeline.onActivate?.();
            controller.abort();
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            controller.abort();
            vi.useRealTimers();
        }
    });

    it('整剧操作只写入和通知一次，失败不留下部分更新', async () => {
        const saved = entries.map(entry => ({ ...entry, completed: false }));
        const storage = createMemoryStorage({ episodeHistory: saved });
        const write = vi.spyOn(storage, 'set');
        const folium = createFakeFolium();
        const history = createFanjiaoHistory(storage, folium.log);
        const listener = vi.fn();
        const unsub = history.subscribe(listener);
        const timeline = createFanjiaoTimeline(folium, history, new AbortController().signal, { onPlayEntry: vi.fn() });
        const read = async () => (await history.list()).filter(entry => entry.albumId === 'a1');
        write.mockRejectedValueOnce(new Error('disk full'));
        await timeline.onItemAction?.('drama:a1', 'mark-completed');
        expect(await read()).toEqual(saved.slice(0, 2));
        expect(listener).not.toHaveBeenCalled();
        write.mockClear();
        await timeline.onItemAction?.('drama:a1', 'mark-completed');
        expect(write).toHaveBeenCalledOnce();
        expect(listener).toHaveBeenCalledOnce();
        expect((await read()).map(entry => entry.completed)).toEqual([true, true]);
        await timeline.onItemAction?.('drama:a1', 'reset-progress');
        expect(write).toHaveBeenCalledTimes(2);
        expect(listener).toHaveBeenCalledTimes(2);
        expect(await read()).toMatchObject([{ position: 0, completed: false }, { position: 0, completed: false }]);
        expect(await history.getEntry('ep-3')).toEqual(saved[2]);
        unsub();
    });

    it('按剧/按集切换正确分桶，并支持编辑与断点播放', async () => {
        const albumDetail: FanjiaoAlbum = {
            id: 'a1', name: '雾港夜班电台', author: '作者', publisher: '夜班工作室', description: '',
            coverUrl: 'https://example.com/a1.png',
            coverVariants: {
                landscape: 'https://example.com/a1-wide.png',
                portrait: 'https://example.com/a1-tall.png',
                square: 'https://example.com/a1-sq.png',
            },
        };
        const request = vi.fn(async (op: keyof FanjiaoResponses) => {
            if (op === 'album') return albumDetail;
            return null;
        }) as unknown as FanjiaoRequest;
        const storage = createMemoryStorage({ episodeHistory: entries });
        const folium = createFakeFolium();
        const history = createFanjiaoHistory(storage, folium.log, { request });
        const controller = new AbortController();
        const onPlayEntry = vi.fn(async () => {});
        const timeline = createFanjiaoTimeline(folium, history, controller.signal, { onPlayEntry }, () => now);

        const updates = vi.fn();
        const unsub = timeline.subscribe(updates);
        timeline.onActivate?.();

        await vi.waitFor(() => {
            const snap = timeline.getSnapshot();
            expect(snap.buckets.map(b => b.id)).toEqual(['today', 'week', 'earlier']);
            expect(snap.buckets[0].items[0].coverVariants).toEqual(albumDetail.coverVariants);
        });

        const dramaSnap = timeline.getSnapshot();
        expect(dramaSnap.buckets.map(bucket => bucket.sublabel)).toEqual([
            { i18nKey: 'historyTodaySublabel' }, { i18nKey: 'timelineThisWeekSublabel' }, { i18nKey: 'timelineEarlierBucketSublabel' },
        ]);
        expect(dramaSnap.buckets[0].items[0]).toMatchObject({
            id: 'drama:a1',
            kind: 'album',
            title: '雾港夜班电台',
            subtitle: '第07集',
            statusBadge: '07:00 / 14:00',
            completed: false,
            progress: 0.5,
            openTarget: { kind: 'album', id: 'a1', name: '雾港夜班电台' },
        });
        expect(dramaSnap.buckets[1].items[0]).toMatchObject({
            id: 'drama:a2',
            subtitle: '番外',
            statusBadge: { i18nKey: 'historyCompleted' },
            completed: true,
            progress: 1,
        });

        // Direct drama resume plays the latest unfinished episode for that drama
        await timeline.onOpenItem?.('drama:a1');
        expect(onPlayEntry).toHaveBeenCalledWith(expect.objectContaining({ id: 'ep-1', position: 420 }));
        onPlayEntry.mockClear();

        // Switch to episode mode
        timeline.onSelectMode?.('episodes');
        const epSnap = timeline.getSnapshot();
        expect(epSnap.buckets[0].items.map(i => i.id)).toEqual(['episode:ep-1', 'episode:ep-2']);
        expect(epSnap.buckets[0].items[0].openTarget).toBeUndefined();
        expect(epSnap.buckets[0].items[1].statusBadge).toEqual({ i18nKey: 'historyCompleted' });

        // Clicking an episode calls onPlayEntry
        await timeline.onOpenItem?.('episode:ep-1');
        expect(onPlayEntry).toHaveBeenCalledWith(expect.objectContaining({ id: 'ep-1', position: 420 }));

        // Mark episode completed via item action
        await timeline.onItemAction?.('episode:ep-1', 'mark-completed');
        await vi.waitFor(() => {
            const item = timeline.getSnapshot().buckets[0].items.find(i => i.id === 'episode:ep-1');
            expect(item?.completed).toBe(true);
        });

        // Remove drama removes all episodes of that album
        await timeline.onItemAction?.('drama:a1', 'remove-album');
        await vi.waitFor(() => {
            expect(timeline.getSnapshot().buckets.map(b => b.id)).toEqual(['week', 'earlier']);
        });

        unsub();
        timeline.onDeactivate?.();
        controller.abort();
    });

    it('按剧模式在最新一集已完成但早先分集未完成时仍允许标记整部剧完成并同步更新所有分集', async () => {
        const mixedEntries: FanjiaoHistoryEntry[] = [
            {
                id: 'ep-old', title: '第01集', albumId: 'a9', albumTitle: '混合进度剧',
                position: 100, duration: 600, completed: false, listenedAt: now - 2 * 60 * 60_000,
            },
            {
                id: 'ep-new', title: '第02集', albumId: 'a9', albumTitle: '混合进度剧',
                position: 600, duration: 600, completed: true, listenedAt: now - 10 * 60_000,
            },
        ];
        const storage = createMemoryStorage({ episodeHistory: mixedEntries });
        const folium = createFakeFolium();
        const history = createFanjiaoHistory(storage, folium.log);
        const controller = new AbortController();
        const onPlayEntry = vi.fn(async () => {});
        const timeline = createFanjiaoTimeline(folium, history, controller.signal, {
            onPlayEntry,
        }, () => now);
        timeline.onActivate?.();

        await vi.waitFor(() => {
            expect(timeline.getSnapshot().buckets[0]?.items[0]?.id).toBe('drama:a9');
        });
        const before = timeline.getSnapshot().buckets[0].items[0];
        expect(before.completed).toBe(false);
        expect(before.subtitle).toBe('第01集');
        expect(before.statusBadge).toBe('01:40 / 10:00');
        expect(before.actions?.map(a => a.id)).toContain('mark-completed');

        await timeline.onOpenItem?.('drama:a9');
        expect(onPlayEntry).toHaveBeenCalledWith(expect.objectContaining({ id: 'ep-old', position: 100 }));

        await timeline.onItemAction?.('drama:a9', 'mark-completed');
        await vi.waitFor(() => {
            expect(timeline.getSnapshot().buckets[0].items[0].completed).toBe(true);
        });
        expect((await history.getEntry('ep-old'))?.completed).toBe(true);

        timeline.onDeactivate?.();
        controller.abort();
    });
});
