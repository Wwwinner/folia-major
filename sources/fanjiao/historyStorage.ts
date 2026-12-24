import type { FoliumStorage } from '@folia/folium';
import type { FanjiaoAlbumMeta, FanjiaoHistoryEntry } from './contracts';
import { snapshotChanges, type FanjiaoHistorySyncPayload } from './historySyncCodec';

// 主进程与独立历史仓库共用提交逻辑。一旦开始写入就必须完成或回滚，不依赖窗口生命周期。
export const HISTORY_KEY = 'episodeHistory';
export const META_KEY = 'albumMeta';

export async function commitHistorySnapshot(storage: FoliumStorage, payload: FanjiaoHistorySyncPayload,
    warn: (message: string, error: unknown) => void) {
    const oldMeta = await storage.get<Record<string, FanjiaoAlbumMeta>>(META_KEY);
    const oldEntries = await storage.get<FanjiaoHistoryEntry[]>(HISTORY_KEY);
    const changes = snapshotChanges({ ...payload, albums: Object.values(oldMeta ?? {}), entries: oldEntries ?? [] }, payload);
    if (changes.albums) await storage.set(META_KEY, Object.fromEntries(payload.albums.map(album => [album.id, album])));
    if (!changes.entries) return null;
    try {
        await storage.set(HISTORY_KEY, payload.entries);
    } catch (error) {
        if (!changes.albums) throw error;
        try {
            await (oldMeta === undefined ? storage.delete(META_KEY) : storage.set(META_KEY, oldMeta));
        } catch (rollbackError) {
            warn('[Fanjiao] Could not roll back listening history', rollbackError);
        }
        throw error;
    }
    return null;
}
