import type { FoliumClientApi, FoliumSourceCollection, FoliumSourceDef, FoliumSourceExternalPlayback, FoliumSourceNamedRef, FoliumSourceSong } from '@folia/folium';
import type {
    FanjiaoAlbum, FanjiaoEpisode, FanjiaoRecommendation, FanjiaoRequest, FanjiaoRpcResponse,
    FanjiaoResponses, FanjiaoStudio,
} from '../contracts';
import { albumMetaOf, type FanjiaoHistory } from './history';
import { SyncError } from '../historySyncCodec';
import { createFanjiaoTimeline, historySongOf, type FanjiaoTimelineHandlers } from './historyTimeline';

// 将饭角公开目录交给 Folium；媒体地址只由音源自己的播放器读取。
const CONTINUE_LISTENING_STATION = 'continue';

function parseContinueStation(station?: string | null): { albumId: string; episodeId: string } | null {
    if (!station) return null;
    const [kind, albumId, episodeId, ...extra] = station.split(':');
    if (kind !== CONTINUE_LISTENING_STATION || !albumId || !episodeId || extra.length) return null;
    try {
        return { albumId: decodeURIComponent(albumId), episodeId: decodeURIComponent(episodeId) };
    } catch {
        return null;
    }
}

export function createFanjiaoRequest(folium: FoliumClientApi): FanjiaoRequest {
    return async <K extends keyof FanjiaoResponses>(operation: K, params = {}) => {
        const response = await folium.rpc.call<FanjiaoRpcResponse<FanjiaoResponses[K]>>('fanjiao', operation, params);
        if (response.ok) return response.data;
        if (response.code === 'history-sync') throw new SyncError(response.reason);
        if (response.code === 'not-configured') {
            throw folium.sources.error('unavailable', folium.i18n.text('notConfigured'), { cause: response.code });
        }
        if (response.code === 'not-playable') {
            throw folium.sources.error('not-playable', folium.i18n.text('notPlayable'));
        }
        throw folium.sources.error(response.code === 'invalid' ? 'invalid-response' : 'network', folium.i18n.text('requestFailed'));
    };
}

const authors = (name: string): FoliumSourceNamedRef[] => name ? [{ id: name, name, ref: false }] : [];
const collectionOf = (album: FanjiaoAlbum): FoliumSourceCollection => ({
    id: album.id,
    type: 'album',
    name: album.name,
    coverUrl: album.coverUrl,
    coverVariants: album.coverVariants,
    description: album.description,
    publisher: album.publisher,
    ...(album.publisherId ? { publisherId: album.publisherId } : {}),
    artists: authors(album.author),
    playCount: album.playCount,
});

const studioCollectionOf = (studio: FanjiaoStudio): FoliumSourceCollection => ({
    id: studio.id,
    type: 'artist',
    name: studio.name,
    coverUrl: studio.coverUrl,
    description: studio.description,
    albumCount: studio.albumCount,
});

const recommendationCollectionOf = (item: FanjiaoRecommendation): FoliumSourceCollection => (
    'kind' in item ? {
        id: item.id,
        type: 'playlist',
        name: item.name,
        coverUrl: item.coverUrl,
        coverVariants: item.coverVariants,
        playlistContents: item.playlistContents,
    } : collectionOf(item)
);

const songOf = (episode: FanjiaoEpisode): FoliumSourceSong => ({
    id: episode.id,
    title: episode.name,
    artists: authors(episode.author),
    album: { id: episode.albumId, name: episode.albumName, coverUrl: episode.coverUrl },
    durationMs: episode.durationMs,
    kind: 'episode',
    ...(episode.playCount === undefined ? {} : { row: { listenCount: episode.playCount } }),
});

export function createFanjiaoSource(
    folium: FoliumClientApi,
    request: FanjiaoRequest,
    player: FoliumSourceExternalPlayback,
    configured: () => boolean | undefined,
    history: FanjiaoHistory,
    historySignal: AbortSignal,
    timelineHandlers: FanjiaoTimelineHandlers,
): FoliumSourceDef {
    const timeline = createFanjiaoTimeline(folium, history, historySignal, timelineHandlers);
    return {
        id: 'fanjiao',
        displayName: folium.i18n.key('sourceName'),
        getAvailability: () => (configured() === false
            ? { configured: false, reason: 'not-configured', message: folium.i18n.key('notConfigured') }
            : { configured: true }),
        describeFailure: (_operation, error) => (
            configured() === false && error instanceof Error && error.cause === 'not-configured'
                ? { case: 'not-configured', message: folium.i18n.text('notConfigured') } : null
        ),
        itemKinds: { episode: { lyrics: 'own', likable: false, reported: false } },
        capabilities: {
            'timeline@1': timeline,
            'search@1': {
                supportsSongs: false,
                searchSongs: () => Promise.resolve({ items: [], total: 0, hasMore: false }),
                async searchAlbums(query, limit, offset) {
                    const page = await request('searchAlbums', { query, limit, offset });
                    return { ...page, items: page.items.map(collectionOf) };
                },
            },
            'songs@1': { getSong: async id => songOf(await request('episode', { id })) },
            'catalog@1': {
                canResolveSongCatalogRefs: () => false,
                async getAlbumDetail(id) {
                    const album = await request('album', { id });
                    void history.upsertAlbumMeta(albumMetaOf(album));
                    return collectionOf(album);
                },
                async getAlbumTracks(id, limit = 100, offset = 0) {
                    const episodes = await request('episodes', { id });
                    const items = episodes.slice(offset, offset + limit).map(songOf);
                    return { items, total: episodes.length, hasMore: offset + items.length < episodes.length };
                },
                async getArtistDetail(id) {
                    const studio = await request('studio', { id });
                    return studio ? studioCollectionOf(studio) : null;
                },
                async getArtistAlbums(id, limit, offset) {
                    const page = await request('studioAlbums', { id, limit, offset });
                    return { ...page, items: page.items.map(collectionOf) };
                },
                async getPlaylistAlbums(id, limit, offset) {
                    const page = await request('playlistAlbums', { id, limit, offset });
                    if (page.items.length) void history.upsertAlbumMeta(...page.items.map(albumMetaOf));
                    return { ...page, items: page.items.map(collectionOf) };
                },
            },
            'recommendations@1': {
                getPersonalFmCatalog(station) {
                    const empty = { modes: [], scenes: [], categories: [] };
                    if (!parseContinueStation(station)) return Promise.resolve(empty);
                    const name = folium.i18n.key('continueListeningTitle');
                    return Promise.resolve({ ...empty, name, modes: [{ id: 'DEFAULT', label: name }] });
                },
                async getRecommendedCollections(limit) {
                    const items = await request('recommendations', { limit });
                    const albums = items.filter((item): item is FanjiaoAlbum => !('kind' in item));
                    if (albums.length) void history.upsertAlbumMeta(...albums.map(albumMetaOf));
                    const collections = items.map(recommendationCollectionOf);
                    return limit > 0 ? collections.slice(0, limit) : collections;
                },
                async getPersonalFm(options) {
                    const target = parseContinueStation(options?.station);
                    if (!target) return [];
                    // Lookahead asks for the original station again. The host drops songs already in its queue.
                    const episodes = await request('episodes', { id: target.albumId });
                    const index = episodes.findIndex(episode => episode.id === target.episodeId);
                    if (index >= 0) return episodes.slice(index).map(songOf);
                    const entry = await history.getEntry(target.episodeId);
                    return entry?.albumId === target.albumId ? [historySongOf(entry, await history.getAlbumMeta(target.albumId))] : [];
                },
            },
            'playback.external@1': player,
            'lyrics@1': { getLyrics: song => request('lyrics', { id: song.id }) },
        },
    };
}
