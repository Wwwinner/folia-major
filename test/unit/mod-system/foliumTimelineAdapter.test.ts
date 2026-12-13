// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import i18n from '@/i18n/config';
import type { FoliumSourceTimeline, FoliumSourceTimelineSnapshot } from '@/mods/folium/sources/contract';
import { createSourceAdapterKit } from '@/mods/folium/registries/sourceAdapter/kit';
import { buildTimeline } from '@/mods/folium/registries/sourceAdapter/timeline';
import { createFoliumSourceTextBook } from '@/mods/folium/registries/sourceText';

// 单元测试：验证 Folium 2 `timeline@1` 适配层的归一化、越界钳制、快照引用稳定与订阅失效机制。
function createKit() {
    return createSourceAdapterKit({
        modId: 'mod-timeline',
        hostId: 'folium.mod-timeline.src',
        text: createFoliumSourceTextBook('mod-timeline', 'folium.mod-timeline.src'),
        tells: new Set(),
    });
}

describe('buildTimeline adapter', () => {
    it('translates status keys again on language changes without replacing the source snapshot', async () => {
        const language = i18n.language;
        const namespace = 'folium-mod/mod-timeline';
        i18n.addResource('en', namespace, 'done', 'Completed');
        i18n.addResource('zh-CN', namespace, 'done', '已听完');
        const snapshot: FoliumSourceTimelineSnapshot = { buckets: [{
            id: 'today', label: 'Today', items: [
                { id: 'show', kind: 'album', title: 'Show', statusBadge: { i18nKey: 'done' } },
                { id: 'track', kind: 'track', title: 'Track', statusBadge: '00:20 / 10:00' },
            ],
        }] };
        const adapted = buildTimeline(createKit(), { getSnapshot: () => snapshot, subscribe: () => () => {} });
        const badges = () => adapted.getSnapshot().buckets[0].items.map(item => item.statusBadge);
        const listener = vi.fn();
        const unsubscribe = adapted.subscribe(listener);
        try {
            await i18n.changeLanguage('en');
            expect(badges()).toEqual(['Completed', '00:20 / 10:00']);
            listener.mockClear();
            await i18n.changeLanguage('zh-CN');
            expect(listener).toHaveBeenCalledOnce();
            expect(badges()).toEqual(['已听完', '00:20 / 10:00']);
        } finally {
            unsubscribe();
            await i18n.changeLanguage(language);
            i18n.removeResourceBundle('en', namespace);
            i18n.removeResourceBundle('zh-CN', namespace);
        }
    });

    it('resolves translated bucket sublabels and omits empty ones', () => {
        const adapted = buildTimeline(createKit(), {
            getSnapshot: () => ({ buckets: [
                { id: 'one', label: 'One', sublabel: { en: 'First' }, items: [] },
                { id: 'two', label: 'Two', sublabel: '', items: [] },
            ] }),
            subscribe: () => () => {},
        });
        const [first, second] = adapted.getSnapshot().buckets;
        expect(first.sublabel).toBe('First');
        expect(second).not.toHaveProperty('sublabel');
    });

    it('clamps progress, filters invalid openTargets, and preserves reference stability until notified', () => {
        let raw: FoliumSourceTimelineSnapshot = {
            modes: [{ id: 'dramas', label: { en: 'Dramas', 'zh-CN': '按剧' } }, { id: '', label: 'Ignored' }],
            activeModeId: 'dramas',
            buckets: [{
                id: 'today',
                label: { en: 'Today', 'zh-CN': '今天' },
                sublabel: 'TODAY',
                items: [
                    {
                        id: 'a1',
                        kind: 'album',
                        title: 'Valid Item',
                        progress: 1.5,
                        openTarget: { kind: 'album', id: '42', name: 'Drama 42' },
                    },
                    {
                        id: 'a2',
                        kind: 'track',
                        title: 'Negative Progress & Bad Target',
                        progress: -0.4,
                        openTarget: { kind: 'invalid' as 'album', id: '99' },
                    },
                    {
                        id: 'a3',
                        kind: 'album',
                        title: 'NaN Progress',
                        progress: Number.NaN,
                    },
                    {
                        id: '',
                        kind: 'album',
                        title: 'Missing ID',
                    },
                ],
            }],
        };

        const listeners = new Set<() => void>();
        const source: FoliumSourceTimeline = {
            label: { en: 'History', 'zh-CN': '听剧' },
            icon: 'history',
            publicTimeline: true,
            getSnapshot: () => raw,
            subscribe: (listener) => {
                listeners.add(listener);
                return () => { listeners.delete(listener); };
            },
            onItemAction: vi.fn(async () => {}),
        };

        const adapted = buildTimeline(createKit(), source);
        expect(adapted.icon).toBe('history');
        expect(adapted.publicTimeline).toBe(true);

        const first = adapted.getSnapshot();
        const second = adapted.getSnapshot();
        // Reference stability required by React useSyncExternalStore.
        expect(second).toBe(first);

        expect(first.modes).toHaveLength(1);
        expect(first.buckets).toHaveLength(1);
        expect(first.buckets[0].items).toHaveLength(3);
        expect(first.buckets[0].items[0]).toMatchObject({
            id: 'a1',
            progress: 1,
            openTarget: { kind: 'album', id: '42', name: 'Drama 42' },
        });
        expect(first.buckets[0].items[1].progress).toBe(0);
        expect(first.buckets[0].items[1].openTarget).toBeUndefined();
        expect(first.buckets[0].items[2].progress).toBeUndefined();

        // Notifying subscribers invalidates the adapted snapshot cache.
        const onChange = vi.fn();
        const unsub = adapted.subscribe(onChange);
        raw = { ...raw, buckets: [] };
        for (const l of listeners) l();
        expect(onChange).toHaveBeenCalledOnce();
        const third = adapted.getSnapshot();
        expect(third).not.toBe(first);
        expect(third.buckets).toEqual([]);
        unsub();
    });
});
