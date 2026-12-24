import { describe, expect, it } from 'vitest';
import type { FanjiaoHistoryEntry } from '../../../sources/fanjiao/contracts';
import { mergeHistorySnapshots as merge, parseSyncPayload, snapshotsEqual, type FanjiaoHistorySyncPayload } from '../../../sources/fanjiao/historySyncCodec';

// 用真实 v1 快照检查合并次序、跨 JSON 的字段来源和裁剪。
const entry = { id: '1', albumId: '2', albumTitle: 'A', title: 'E', position: 10, duration: 60, completed: false, listenedAt: 1 };
const payload = (patch: Partial<FanjiaoHistoryEntry> = {}): FanjiaoHistorySyncPayload => ({
    version: 1, exportedAt: 4, entries: [{ ...entry, ...patch }], albums: [],
});

describe('饭角历史快照', () => {
    it.each(['', '  ', '\n\t'])('拒绝空白的分集和专辑名 %j', name => {
        expect(() => parseSyncPayload(payload({ title: name }))).toThrow('historyInvalid');
        expect(() => parseSyncPayload(payload({ albumTitle: name }))).toThrow('historyInvalid');
        expect(() => parseSyncPayload({ ...payload(), albums: [{ id: '2', name }] })).toThrow('historyInvalid');
    });

    it('删除与重播按有效时间决定，同一时刻删除优先', () => {
        const deleted = payload({ deletedAt: 9 });
        const edited = payload({ updatedAt: 9, position: 40 });
        expect(merge(edited, deleted)).toEqual(deleted);
        expect(merge(deleted, edited)).toEqual(deleted);
        expect(merge(deleted, payload({ listenedAt: 10 })).entries).toEqual(payload({ listenedAt: 10 }).entries);
        expect(merge(edited, payload({ updatedAt: 10, position: 0 })).entries[0].position).toBe(0);
    });

    it.each([
        { listenedAt: 3 }, { completed: true }, { position: 15 }, { duration: 120 }, { deviceId: 'z' }, { title: 'Z' },
    ])('平局按优先级稳定比较 %j', field => {
        const a = payload({ updatedAt: 5 });
        const b = payload({ updatedAt: 5, ...field });
        expect(merge(a, b)).toEqual(b);
        expect(merge(b, a)).toEqual(b);
        expect(merge(b, b)).toEqual(b);
    });

    it('缺图时按字段合并，跨设备再次合并仍取较新的非空值', () => {
        const a = payload({ updatedAt: 3 });
        const b = payload({ updatedAt: 2, studio: 'new', coverUrl: 'new' });
        const c = payload({ updatedAt: 1, studio: 'old', coverUrl: 'old' });
        a.albums = [{ id: '2', name: 'A', updatedAt: 3, coverVariants: { portrait: 'tall' } }];
        b.albums = [{ id: '2', name: 'B', updatedAt: 2, studio: 'B', coverVariants: { square: 'new' } }];
        c.albums = [{ id: '2', name: 'C', updatedAt: 1, coverUrl: 'base', coverVariants: { square: 'old', landscape: 'wide' } }];
        const partial = parseSyncPayload(JSON.parse(JSON.stringify(merge(a, c))));
        const result = merge(partial, b);
        expect(result).toEqual(merge(a, merge(c, b)));
        expect(result).toEqual(merge(result, result));
        expect(result.entries[0]).toMatchObject({ studio: 'new', coverUrl: 'new' });
        expect(result.albums[0]).toMatchObject({ name: 'A', studio: 'B', coverUrl: 'base',
            coverVariants: { portrait: 'tall', square: 'new', landscape: 'wide' } });
        expect(snapshotsEqual({ ...result, exportedAt: 42 }, result)).toBe(true);
    });

    it('两端顺序不影响活跃集、墓碑和专辑的上限', () => {
        const make = (start: number) => {
            const rows = Array.from({ length: 1001 }, (_, i) => ({ ...entry, id: String(start + i), listenedAt: start + i }));
            return { ...payload(), entries: rows.map((row, i) => i % 2 ? { ...row, deletedAt: row.listenedAt } : row),
                albums: rows.map(row => ({ id: row.id, name: 'A', updatedAt: row.listenedAt })) };
        };
        const a = make(1);
        const b = make(1002);
        const merged = merge(a, b);
        expect(merged.entries).toHaveLength(2000);
        expect(merged.albums).toHaveLength(2000);
        expect(merge(b, a)).toEqual(merged);
        expect(snapshotsEqual(merged, { ...merged, entries: [...merged.entries].reverse() })).toBe(true);
    });

    it.each(['invalid', '0', '0123', '-1', '1234567890123456', '1.2', ' 123', 123])('分集和专辑均拒绝非法 ID %j', id => {
        for (const patch of [{ id }, { albumId: id }]) {
            expect(() => parseSyncPayload({ ...payload(), entries: [{ ...entry, ...patch }] })).toThrow('historyInvalid');
        }
        expect(() => parseSyncPayload({ ...payload(), albums: [{ id, name: 'A' }] })).toThrow('historyInvalid');
    });

    it.each([null, { version: 2 }, { ...payload(), version: 2 }, { ...payload(), albums: {} },
        { ...payload(), exportedAt: NaN }, payload({ duration: -1 }), payload({ position: Infinity }),
        { ...payload(), entries: [{ ...entry, completed: 1 }] }, { ...payload(), entries: Array(2001).fill(entry) },
        { ...payload(), albums: [{ id: '2', name: 'A', coverVariants: { portrait: 1 } }] },
    ])('拒绝无效快照 %#', value => {
        expect(() => parseSyncPayload(value)).toThrow();
    });
});
