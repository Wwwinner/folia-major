import type { FanjiaoAlbum, FanjiaoPage } from '../contracts';
import { albumDto, requireId } from './catalog';
import type { FanjiaoClient } from './client';
import { invalid, record } from './normalize';

// Studio listings use fixed 50-row upstream pages and raw offsets across malformed or repeated albums.
const PAGE_SIZE = 50;
const MAX_EMPTY_PAGES = 5;

export async function fetchStudioAlbums(
    client: FanjiaoClient,
    idValue: unknown,
    limitValue: unknown,
    offsetValue: unknown,
): Promise<FanjiaoPage<FanjiaoAlbum>> {
    const id = requireId(idValue);
    const limit = limitValue === undefined ? PAGE_SIZE : limitValue;
    const offset = offsetValue === undefined ? 0 : offsetValue;
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw invalid('Invalid Fanjiao studio album limit');
    }
    if (typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0) {
        throw invalid('Invalid Fanjiao studio album offset');
    }

    const end = Math.min(offset + limit, Number.MAX_SAFE_INTEGER);
    const firstPage = Math.floor(offset / PAGE_SIZE) + 1;
    const items = new Map<string, FanjiaoAlbum>();
    let total = 0;
    let nextOffset = offset;
    for (let page = firstPage; page < firstPage + MAX_EMPTY_PAGES; page++) {
        const data = await client.get('/walkman/api/up/album_list', { up_id: id, page, size: PAGE_SIZE });
        const paging = record(data.paging);
        const pageTotal = paging.total;
        if (Number(paging.page) !== page || Number(paging.page_size) !== PAGE_SIZE
            || typeof pageTotal !== 'number' || !Number.isSafeInteger(pageTotal) || pageTotal < 0) {
            throw new Error('Invalid Fanjiao studio album pagination');
        }
        total = pageTotal;
        const list: unknown = data.list ?? [];
        if (!Array.isArray(list)) throw new Error('Invalid Fanjiao studio album list');
        const pageStart = (page - 1) * PAGE_SIZE;
        const pageEnd = Math.min(pageStart + PAGE_SIZE, total);
        const from = Math.max(offset - pageStart, 0);
        const to = Math.min(pageEnd - pageStart, list.length);
        // The library stops at an empty result. Scan past an entirely damaged slice without skipping the next good row.
        for (let index = from; index < to; index++) {
            nextOffset = pageStart + index + 1;
            try {
                const album = albumDto(record(list[index]));
                if (album.name.trim() && !items.has(album.id)) items.set(album.id, album);
            } catch { /* skip malformed albums without shifting subsequent offsets */ }
            if (nextOffset >= end && items.size > 0) break;
        }
        nextOffset = Math.max(nextOffset, items.size ? Math.min(end, pageEnd) : pageEnd);
        if (nextOffset >= total || (nextOffset >= end && items.size > 0)) break;
    }
    return { items: [...items.values()], total, hasMore: nextOffset < total, nextOffset };
}
