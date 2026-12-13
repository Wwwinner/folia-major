import { expect, it } from 'vitest';
import type { FoliumClientApi } from '@folia/folium';
import type { FanjiaoAlbumMeta, FanjiaoHistoryEntry } from '../../sources/fanjiao/contracts';
import type { FanjiaoHistory } from '../../sources/fanjiao/client/history';
import { createFanjiaoTimeline } from '../../sources/fanjiao/client/historyTimeline';
import { explore, type FormalAction } from './explorer';

// 两个可复用的加载槽，分别控制历史读取与封面回填后的二次读取，先后顺序由探查器选择。
type Slot = 'a' | 'b';
type Pending = { phase: 'history' | 'artwork'; finish: () => void };
const setup = () => {
    const pending = new Map<Slot, Pending>();
    const listeners = new Set<() => void>();
    let reading: Slot = 'a';
    let artwork: Slot | undefined;
    const history: Pick<FanjiaoHistory, 'subscribe' | 'list' | 'backfillAlbumMeta' | 'listAlbumMeta'> = {
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        list() {
            const id = reading;
            return new Promise<FanjiaoHistoryEntry[]>(resolve => pending.set(id, {
                phase: 'history',
                finish: () => resolve([{
                    id, title: id, albumId: 'show', albumTitle: id, position: 10, duration: 60, completed: false, listenedAt: 1,
                }]),
            }));
        },
        async backfillAlbumMeta() { artwork = reading; },
        async listAlbumMeta() {
            if (!artwork) return new Map<string, FanjiaoAlbumMeta>();
            const id = artwork;
            artwork = undefined;
            return new Promise<Map<string, FanjiaoAlbumMeta>>(resolve => pending.set(id, {
                phase: 'artwork',
                finish: () => resolve(new Map([['show', { id: 'show', name: `art:${id}` }]])),
            }));
        },
    };
    const folium = { log: console, i18n: { key: (i18nKey: string) => ({ i18nKey }) } } as unknown as FoliumClientApi;
    const controller = new AbortController();
    const timeline = createFanjiaoTimeline(folium, history as FanjiaoHistory, controller.signal, { onPlayEntry: async () => {} });
    const state = {
        active: false, latest: null as Slot | null, expected: '', staleEmission: false,
        pending, listeners, timeline,
        load() {
            reading = pending.has('a') ? 'b' : 'a';
            state.latest = reading;
            if (state.active) {
                listeners.forEach(listener => listener());
                return;
            }
            state.active = true;
            timeline.onActivate?.();
        },
        deactivate() {
            state.latest = null;
            state.active = false;
            timeline.onDeactivate?.();
        },
        async resolve(id: Slot) {
            const request = pending.get(id);
            if (!request) throw new Error('No pending read');
            pending.delete(id);
            reading = id;
            const before = timeline.getSnapshot();
            request.finish();
            await new Promise<void>(resolve => setImmediate(resolve));
            if (state.latest !== id) {
                if (before !== timeline.getSnapshot()) state.staleEmission = true;
                return;
            }
            state.expected = request.phase === 'history' ? id : `art:${id}`;
            if (!pending.has(id)) state.latest = null;
        },
        dispose: () => controller.abort(),
    };
    return state;
};
type System = ReturnType<typeof setup>;

const actions = (state: System) => {
    const next: FormalAction<System>[] = [];
    if (state.pending.size < 2) next.push({ label: state.active ? 'history changed' : 'activate', run: state.load });
    if (state.active) next.push({ label: 'deactivate', run: state.deactivate });
    for (const id of state.pending.keys()) next.push({ label: `resolve ${id}`, run: () => state.resolve(id) });
    return next;
};

it('never publishes stale history or artwork after deactivation, reactivation or a newer refresh', async () => {
    const result = await explore({
        name: 'fanjiaoTimeline', setup, actions, maxDepth: 24,
        teardown: state => state.dispose(),
        observe: state => ({
            active: state.active, latest: state.latest, expected: state.expected, staleEmission: state.staleEmission,
            subscriptions: state.listeners.size,
            pending: [...state.pending].map(([id, request]) => [id, request.phase]),
            shown: state.timeline.getSnapshot().buckets[0]?.items[0]?.title ?? '',
            loading: state.timeline.getSnapshot().loading,
        }),
        invariants: {
            '只在激活期间订阅一次': state => state.subscriptions === Number(state.active) ? null : '订阅数错误',
            '过期请求不发布': state => state.staleEmission ? '旧加载发布了快照' : null,
            '显示最后一次有效的读取': state => state.shown === state.expected ? null : '旧内容覆盖了新内容',
        },
        transitions: {
            '停用后快照不再变化': (before, _label, after) => !before.active && !after.active && before.shown !== after.shown
                ? '停用后仍更新' : null,
        },
        eventually: {
            '所有读取完成后显示最新快照': {
                drive: async state => {
                    for (const id of state.pending.keys()) await state.resolve(id);
                },
                holds: state => state.shown !== state.expected || (state.active && state.loading) || state.staleEmission
                    ? '加载没有正确收敛' : null,
            },
        },
    });
    expect(result.exhausted).toBe(true);
});
