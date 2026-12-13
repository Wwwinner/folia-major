import { expect, it } from 'vitest';
import type { FoliumStorage } from '@/mods/folium/contract';
import { createFanjiaoHistory } from '../../sources/fanjiao/client/history';
import type { FanjiaoHistoryEntry } from '../../sources/fanjiao/contracts';
import { explore, type FormalAction } from './explorer';

// 同一剧的两集共用写队列。每次最多连续提交两次写入，期间允许开启新会话，落盘后继续穷举。
const ids = ['a', 'b'] as const;
type Episode = typeof ids[number];
type Progress = { position: number; completed: boolean } | null;
type Checkpoints = Record<Episode, Progress>;
const playing = (position: number) => ({ position, completed: false });
const snapshot = (entries: readonly FanjiaoHistoryEntry[]): Checkpoints => {
    const read = (id: Episode) => {
        const row = entries.find(entry => entry.id === id && entry.deletedAt === undefined);
        return row ? { position: row.position, completed: row.completed } : null;
    };
    return { a: read('a'), b: read('b') };
};

const setup = () => {
    const initial = ids.map(id => ({
        id, albumId: 'show', albumTitle: 'Show', title: id, duration: 60, listenedAt: 1, ...playing(10),
    }));
    const data = new Map<string, unknown>([['episodeHistory', initial]]);
    const writes: Checkpoints[] = [];
    let writing = false;
    let overlap = false;
    const storage: FoliumStorage = {
        get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
        set: async (key, value) => {
            if (writing) overlap = true;
            writing = true;
            await Promise.resolve();
            data.set(key, structuredClone(value));
            if (key === 'episodeHistory') writes.push(snapshot(value as FanjiaoHistoryEntry[]));
            writing = false;
        },
        has: async key => data.has(key),
        keys: async () => [...data.keys()],
        delete: async key => { data.delete(key); },
    };
    const history = createFanjiaoHistory(storage, console);
    return {
        history, storage, writes, overlap: () => overlap, session: history.beginSession(),
        expected: snapshot(initial), persisted: snapshot(initial), blocked: { a: false, b: false },
        pending: [] as string[], expectedWrites: [] as Checkpoints[], problem: '',
    };
};
type System = ReturnType<typeof setup>;

// 用一次排在写入之后的读取作为屏障，再用全新实例核对持久化结果。
const drain = async (system: System) => {
    const live = snapshot(await system.history.list());
    system.persisted = snapshot(await createFanjiaoHistory(system.storage, console).list());
    if (JSON.stringify(system.writes) !== JSON.stringify(system.expectedWrites)) system.problem = '落盘次序或内容不符';
    if (JSON.stringify(live) !== JSON.stringify(system.persisted)) system.problem = '内存与重启后的进度不符';
    if (system.overlap()) system.problem = '前一笔存储写入尚未完成';
    system.pending.length = 0;
    system.writes.length = 0;
    system.expectedWrites.length = 0;
};

const actions = (system: System): FormalAction<System>[] => {
    const next: FormalAction<System>[] = [{
        label: 'beginSession',
        run: state => {
            state.session = state.history.beginSession();
            state.blocked = { a: false, b: false };
        },
    }];
    if (system.pending.length) next.push({ label: 'drain', run: drain });
    if (system.pending.length === 2) return next;
    const enqueue = (label: string, apply: (state: System) => void) => {
        next.push({ label, run: state => {
            state.pending.push(label);
            const before = JSON.stringify(state.expected);
            apply(state);
            if (JSON.stringify(state.expected) !== before) state.expectedWrites.push({ ...state.expected });
        } });
    };
    for (const id of ids) {
        enqueue(`record ${id}`, state => {
            state.history.record({ id, title: id, artists: [], album: { id: 'show', name: 'Show' } }, 25, 60, false, undefined, state.session);
            if (!state.blocked[id]) state.expected[id] = playing(25);
        });
    }
    for (const completed of [true, false]) {
        enqueue(`markCompleted ${completed}`, state => {
            void state.history.markCompleted('a', completed);
            const entry = state.expected.a;
            if (!entry || entry.completed === completed) return;
            state.expected.a = { ...entry, completed };
            state.blocked.a = true;
        });
    }
    enqueue('resetProgress', state => {
        void state.history.resetProgress('a');
        const entry = state.expected.a;
        if (!entry || (!entry.completed && entry.position === 0)) return;
        state.expected.a = playing(0);
        state.blocked.a = true;
    });
    enqueue('removeEpisode', state => {
        void state.history.removeEpisode('a');
        if (!state.expected.a) return;
        state.expected.a = null;
        state.blocked.a = true;
    });
    enqueue('removeAlbum', state => {
        void state.history.removeAlbum('show');
        for (const id of ids) {
            if (!state.expected[id]) continue;
            state.expected[id] = null;
            state.blocked[id] = true;
        }
    });
    return next;
};

it('serializes checkpoints and rejects pre-edit sessions only for the edited episodes', async () => {
    const result = await explore({
        name: 'fanjiaoHistory', setup, actions, maxDepth: 24,
        observe: state => ({
            expected: { ...state.expected }, blocked: { ...state.blocked }, pending: [...state.pending],
            writes: [...state.expectedWrites], persisted: state.persisted, problem: state.problem,
        }),
        invariants: { '排空后读取和写入顺序一致': state => state.problem || null },
        transitions: {
            '排空前确认的有效进度应当全部落盘': (before, label, after) => {
                if (label !== 'drain') return null;
                return JSON.stringify(before.expected) === JSON.stringify(after.persisted) ? null : '编辑被覆盖或丢失';
            },
        },
        eventually: {
            '队列能排空并持久化最后一次有效操作': {
                drive: drain,
                holds: state => state.problem || (JSON.stringify(state.expected) === JSON.stringify(state.persisted) ? null : '进度未落盘'),
            },
        },
    });
    expect(result.exhausted).toBe(true);
}, 30_000);
