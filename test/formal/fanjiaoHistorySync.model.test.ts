import { expect, it, vi } from 'vitest';
import type { FoliumStorage } from '@folia/folium';
import { createFanjiaoHistory } from '../../sources/fanjiao/client/history';
import { createFanjiaoService } from '../../sources/fanjiao/main/service';
import { createFanjiaoHistorySync } from '../../sources/fanjiao/client/historySync';
import { mergeHistorySnapshots, snapshotsEqual, type FanjiaoHistorySyncPayload } from '../../sources/fanjiao/historySyncCodec';
import type { FanjiaoParams, FanjiaoRequest } from '../../sources/fanjiao/contracts';
import { explore, type FormalAction } from './explorer';

// 两个目标桶、一次本地进度编辑与一条远端专辑。网络只在模型指定时完成。
const initial: FanjiaoHistorySyncPayload = { version: 1, exportedAt: 1, entries: [], albums: [] };
const remote = { ...initial, albums: [{ id: '4', name: 'R' }] };
const entry = { id: '1', albumId: '2', albumTitle: 'A', title: 'E', duration: 90, position: 20, listenedAt: 1, completed: false };
const config = (bucket: string) => ({ endpoint: 'https://s3.test', bucket });
const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};

interface Pending {
    push: boolean;
    bucket: string;
    conditional: boolean;
    edited: boolean;
    resolve: (result: unknown) => void;
    reject: () => void;
}

async function setup() {
    const state = {
        bucket: 'one', stopped: false, edited: false, uploaded: false, dirty: false, manual: false,
        conflicts: 0, confirmed: false, problem: '', local: initial, pending: undefined as Pending | undefined,
        listener: undefined as ((local: boolean) => void) | undefined,
    };
    const request = (name: string, params: FanjiaoParams) => new Promise((resolve, reject) => {
        if (state.pending) state.problem = '同时发出多次请求';
        const bucket = params.config!.bucket;
        const push = name === 's3SyncPush';
        if (state.stopped || bucket !== state.bucket) state.problem = '失效后仍发起请求';
        if (name === 's3SyncConfirm') return resolve(null);
        if (params.lastEtag && params.lastEtag !== '"' + bucket + '"') state.problem = '跨配置复用了标签';
        const edited = !!params.payload?.entries.length;
        if (push && state.edited && !edited) state.problem = '上传遗漏已提交的编辑';
        state.pending = { push, bucket, conditional: !!params.lastEtag, edited, resolve, reject };
    });
    const sync = createFanjiaoHistorySync({
        subscribe(listener, options) {
            state.listener = local => { if (local || !options?.localOnly) listener(); };
            return () => { state.listener = undefined; };
        },
        exportSnapshot: async () => state.local,
        async mergeSnapshot(payload, options) {
            if (state.stopped || options?.signal?.aborted) state.problem = '失效后仍合并';
            state.local = mergeHistorySnapshots(state.local, payload);
            state.listener?.(options?.notify !== false);
            return { merged: state.local, changed: true };
        },
    }, request as FanjiaoRequest, () => {
        if (state.stopped) state.problem = '停止后仍提示';
        state.manual = false;
    });
    sync.configure(config('one'), true);
    await flush();
    return { state, sync };
}
type System = Awaited<ReturnType<typeof setup>>;

async function answer({ state }: System, status: 'ok' | '304' | '412' | 'failure') {
    const pending = state.pending!;
    state.pending = undefined;
    const stale = state.stopped || pending.bucket !== state.bucket;
    const before = state.local;
    const etag = '"' + pending.bucket + '"';
    const result = {
        ok: pending.push ? { status: 'ok', etag } : { status: 'ok', payload: remote, etag },
        '304': { status: 'not-modified' },
        '412': { status: 'conflict' },
    };
    if (status === 'failure') pending.reject();
    if (status !== 'failure') pending.resolve(result[status]);
    await flush();
    if (stale && state.local !== before) state.problem = '旧结果写入本地';
    if (stale) return;
    if (status === '412') {
        state.confirmed = false;
        state.conflicts++;
        if (state.conflicts <= 3 && (!state.pending || (state.pending as Pending).push)) state.problem = '冲突未重拉';
        if (state.conflicts <= 3) return;
    }
    if (status === 'ok' && pending.push) state.uploaded = pending.edited;
    if (status === 'ok' && !pending.push && (state.pending as Pending | undefined)?.push) return;
    if (status === '304' && (state.pending as Pending | undefined)?.push) return;
    if (status === 'ok') state.confirmed = true;
    if (state.dirty && (status === 'failure' || status === '412')) {
        if (state.pending || vi.getTimerCount() !== 1) state.problem = '失败后未防抖追赶';
    }
    if (state.dirty && !state.pending && !vi.getTimerCount()) state.problem = '遗漏同步期间的本地编辑';
    if (!state.dirty && state.pending) state.problem = '无本地变更仍继续同步';
    state.dirty = false;
    state.conflicts = 0;
}

const fire = async () => {
    vi.advanceTimersByTime(10_000);
    await flush();
};

function actions({ state }: System): FormalAction<System>[] {
    const next: FormalAction<System>[] = [];
    const pending = state.pending;
    if (pending) {
        next.push({ label: '200', run: system => answer(system, 'ok') }, { label: '失败', run: system => answer(system, 'failure') });
        if (pending.conditional) next.push({ label: '304', run: system => answer(system, '304') });
        if (pending.push) next.push({ label: '412', run: system => answer(system, '412') });
    }
    if (state.stopped) return next;
    if (vi.getTimerCount()) next.push({ label: '防抖到期', run: fire });
    if (!state.edited) next.push({ label: '本地编辑', run: async () => {
        state.edited = true;
        state.dirty = pending?.bucket === state.bucket;
        state.local = { ...state.local, entries: [entry] };
        state.listener?.(true);
        await flush();
    } });
    next.push({ label: '手动同步', run: async ({ sync }) => {
        state.manual = true;
        void sync.syncNow();
        await flush();
    } });
    if (state.bucket === 'one') next.push({ label: '切换桶', run: async ({ sync }) => {
        state.bucket = 'two';
        state.conflicts = 0;
        state.confirmed = false;
        state.uploaded = false;
        state.dirty = false;
        state.manual = false;
        sync.configure(config('two'), true);
        await flush();
    } });
    next.push({ label: '卸载', run: ({ sync }) => {
        state.stopped = true;
        sync.stop();
    } });
    return next;
}

it('饭角同步单飞、冲突重拉、追赶编辑且停用后不再写回', async () => {
    vi.useFakeTimers();
    try {
        const result = await explore({
            name: 'fanjiaoHistorySync', setup, actions, maxDepth: 32,
            teardown: ({ sync }) => sync.stop(),
            observe: ({ state }) => ({
                ...state, listener: !!state.listener, timers: vi.getTimerCount(), local: state.local.entries.length,
                album: state.local.albums.length, pending: state.pending && { ...state.pending },
            }),
            invariants: {
                '单飞且未丢编辑': state => state.problem || (state.edited !== !!state.local ? '本地编辑丢失' : null),
                '停止释放监听与计时器': state => state.stopped && (state.listener || state.timers) ? '停止后残留任务' : null,
                '最多一次防抖': state => state.timers > 1 ? '防抖重复' : null,
            },
            transitions: {
                '本地写入有调度': (_, action, after) => action === '本地编辑' && !after.timers && !after.pending ? '未调度' : null,
                '手动请求立即启动': (_, action, after) => action === '手动同步' && !after.pending ? '未启动' : null,
            },
            eventually: {
                '网络恢复后排空并上传已调度的编辑': {
                    async drive(system) {
                        const { state } = system;
                        const scheduled = !!state.pending || vi.getTimerCount() > 0;
                        for (let i = 0; i < 8; i++) {
                            if (vi.getTimerCount()) await fire();
                            if (!state.pending) break;
                            await answer(system, 'ok');
                        }
                        if (!state.stopped && scheduled && state.edited && !state.uploaded) state.problem = '停止前遗漏编辑';
                    },
                    holds: state => state.problem || (state.pending || state.timers ? '没有静止' : null),
                },
            },
        });
        expect(result.exhausted).toBe(true);
    } finally {
        vi.useRealTimers();
    }
}, 30_000);

// 单独穷举一次远端合并的落盘窗口。正向写入可失败，回滚失败后的重读由单测覆盖。
interface DiskWrite {
    key: string;
    kind: 'merge' | 'rollback' | 'edit';
    complete: () => void;
    fail: () => void;
}

async function settleQueue() {
    // 两次存储读写、排队的本地编辑及其订阅回调都只经过微任务。
    for (let i = 0; i < 48; i++) await Promise.resolve();
}

async function setupPersistence() {
    const state = {
        switched: false, stopped: false, drained: false, edit: 'none', problem: '', committed: false,
        pending: undefined as DiskWrite | undefined, mergedKeys: 0, published: false,
    };
    const data = new Map<string, unknown>([
        ['episodeHistory', [entry]], ['albumMeta', { '2': { id: '2', name: 'A' } }],
    ]);
    const disk = (): FanjiaoHistorySyncPayload => ({
        ...initial, entries: data.get('episodeHistory') as FanjiaoHistorySyncPayload['entries'],
        albums: Object.values(data.get('albumMeta') as Record<string, FanjiaoHistorySyncPayload['albums'][number]>),
    });
    const storage: FoliumStorage = {
        get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
        has: async key => data.has(key),
        keys: async () => [...data.keys()],
        delete: async key => { data.delete(key); },
        set: (key, value) => new Promise<void>((resolve, reject) => {
            if (state.pending) state.problem = '多笔写入同时挂起';
            const rows = key === 'episodeHistory' ? value as FanjiaoHistorySyncPayload['entries'] : [];
            const edit = rows.some(item => item.id === '1' && item.completed)
                && !disk().entries.some(item => item.id === '1' && item.completed);
            const incoming = key === 'episodeHistory' ? rows.some(item => item.id === '3') : Object.hasOwn(value as object, '4');
            const kind = edit ? 'edit' : incoming ? 'merge' : 'rollback';
            state.pending = {
                key, kind, fail: reject,
                complete() {
                    data.set(key, structuredClone(value));
                    if (kind === 'merge') state.mergedKeys++;
                    if (kind === 'rollback') state.mergedKeys--;
                    if (state.mergedKeys === 2) state.committed = true;
                    resolve();
                },
            };
        }),
    };
    const service = createFanjiaoService({ storage, mediaUrl: path => path });
    const renderer: FoliumStorage = {
        ...storage,
        get: async <T>(key: string) => {
            if (state.stopped) throw new Error('mod-not-loaded');
            return storage.get<T>(key);
        },
        set: async (key, value) => {
            if (state.stopped) throw new Error('mod-not-loaded');
            if (key === 'albumMeta') state.problem = '合并走了渲染进程存储';
            await storage.set(key, value);
        },
    };
    const history = createFanjiaoHistory(renderer, { ...console, warn: () => {} }, {
        request: (async (name: string, params: FanjiaoParams) => {
            if (state.stopped) throw new Error('mod-not-loaded');
            const result = await service.rpc(name, params);
            if (!result.ok) throw new Error(result.code);
            return result.data;
        }) as FanjiaoRequest,
    });
    history.subscribe(() => {
        const current = disk();
        if (current.entries.some(item => item.id === '3') !== current.albums.some(album => album.id === '4')) {
            state.problem = '订阅者看到撕裂的快照';
        }
        state.published = current.entries.some(item => item.id === '3');
    });
    let offered = false;
    const request = async (name: string, params: FanjiaoParams) => {
        if (state.stopped || (state.switched && params.config?.bucket === 'one')) state.problem = '向失效的目标发请求';
        if (name === 's3SyncPush') return { status: 'ok', etag: null };
        if (offered) return { status: 'empty', etag: null };
        offered = true;
        return { status: 'ok', etag: '"one"', payload: { ...remote, entries: [{ ...entry, id: '3', albumId: '4' }] } };
    };
    const sync = createFanjiaoHistorySync(history, request as FanjiaoRequest, () => {});
    sync.configure(config('one'), true);
    await settleQueue();
    if (!state.pending) state.problem = '启动拉取未进入写队列';
    return { history, storage, sync, disk, state, service };
}

type Persistence = Awaited<ReturnType<typeof setupPersistence>>;

async function finishWrite({ state }: Persistence, fail = false) {
    const write = state.pending!;
    state.pending = undefined;
    if (fail) write.fail();
    if (!fail) write.complete();
    await settleQueue();
}

function persistenceActions(system: Persistence): FormalAction<Persistence>[] {
    const { state, sync, history } = system;
    const next: FormalAction<Persistence>[] = [];
    if (state.pending) {
        next.push({ label: '写入完成', run: current => finishWrite(current) });
        if (state.pending.kind !== 'rollback') next.push({ label: '写入失败', run: current => finishWrite(current, true) });
    }
    if (state.stopped) return next;
    if (!state.switched) next.push({ label: '切换桶', run: async () => {
        state.switched = true;
        sync.configure(config('two'), true);
        await settleQueue();
    } });
    if (state.edit === 'none') next.push({ label: '本地编辑', run: async () => {
        state.edit = 'pending';
        void history.markCompleted('1', true).then(() => { state.edit = 'saved'; }, () => { state.edit = 'failed'; });
        await settleQueue();
    } });
    next.push({ label: '卸载', run: async () => {
        state.stopped = true;
        sync.stop();
        void system.service.beforeUnload().then(() => {
            state.drained = true;
            if (state.pending && state.pending.kind !== 'edit') state.problem = '主进程未等在途提交结束';
            system.service.dispose();
        });
        await settleQueue();
    } });
    return next;
}

it('停用拒绝渲染进程存储时，主进程排空已受理的历史提交或回滚', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
        const result = await explore({
            name: 'fanjiaoHistoryPersistence', setup: setupPersistence, actions: persistenceActions, maxDepth: 12,
            teardown: ({ sync, service }) => {
                sync.stop();
                service.dispose();
            },
            observe: ({ state, disk }) => ({
                ...state, timers: vi.getTimerCount(), pending: state.pending && [state.pending.key, state.pending.kind],
                episode: disk().entries.some(item => item.id === '3'), album: disk().albums.some(item => item.id === '4'),
                edited: disk().entries.some(item => item.id === '1' && item.completed),
            }),
            invariants: {
                '单写且不发布半份数据': state => state.problem || null,
                '队列交接前完成提交或回滚': state => {
                    if (state.pending && state.pending[1] !== 'edit') return null;
                    if (state.episode !== state.album) return '只留下一个键';
                    if (state.episode !== state.committed || state.published !== state.committed) return '失效结果残留或提交丢失';
                    return null;
                },
                '停用清除定时器': state => state.stopped && state.timers ? '仍在调度' : null,
                '停用排空后无撕裂': state => state.drained && state.episode !== state.album ? '停用时两键不一致' : null,
            },
            eventually: {
                '存储恢复后内存与重启后的两键一致': {
                    async drive(current) {
                        for (let i = 0; i < 8; i++) {
                            if (current.state.pending) await finishWrite(current);
                            if (vi.getTimerCount()) vi.advanceTimersByTime(10_000);
                            await settleQueue();
                            if (!current.state.pending && !vi.getTimerCount()) break;
                        }
                        if (current.state.pending) return;
                        const live = current.state.stopped ? current.disk() : await current.history.exportSnapshot();
                        const reopened = await createFanjiaoHistory(current.storage, console).exportSnapshot();
                        if (!snapshotsEqual(live, reopened)) current.state.problem = '重启后快照变化';
                    },
                    holds: state => {
                        if (state.pending || state.timers || state.edit === 'pending') return '队列未排空';
                        if (state.stopped && !state.drained) return '停用没有完成';
                        if (state.episode !== state.committed || state.album !== state.committed) return '磁盘残留半份或已取消的快照';
                        if (state.edited !== (state.edit === 'saved')) return '本地编辑提交状态不一致';
                        return state.problem || null;
                    },
                },
            },
        });
        expect(result.exhausted).toBe(true);
    } finally {
        vi.useRealTimers();
    }
});
