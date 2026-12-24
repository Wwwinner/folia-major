// @builtin-sources
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { omni } from '@/services/onlineMusic/omni';
import { canResolveSongCatalogRef } from '@/services/onlineMusic/catalogRefs';
import { itemTraits } from '@/services/onlineMusic/itemTraits';
import { toFoliumSong } from '@/mods/folium/dto';
import { emitFoliumEvent } from '@/mods/folium/events';
import { createFoliumOmniService, registerFoliumOmniSource } from '@/mods/folium/omni/service';
import { FOLIUM_HOST_OMNI_SOURCE } from '@/mods/runtime/omni/hostOmni';
import { useOnlineProviderAccountStore } from '@/stores/useOnlineProviderAccountStore';
import { useSearchNavigationStore } from '@/stores/useSearchNavigationStore';
import { createFoliumClientApi } from '@/mods/folium/api';
import { commandsRegistry } from '@/mods/folium/registries/commands';
import { homeTabsRegistry } from '@/mods/folium/registries/homeTabs';
import { settingsSectionsRegistry } from '@/mods/folium/registries/settingsSections';
import { createLibraryHomePort } from '@/library/app/createLibraryHomePort';
import { freshFmSongs } from '@/utils/fmQueue';
import type * as ModIpc from '@/mods/ipc';
import type { FoliumClientApi, FoliumStorage } from '@/mods/folium/contract';
import type { FoliumSourceSong } from '@/mods/folium/sources/contract';
import type { FanjiaoAlbum, FanjiaoEpisode, FanjiaoHistoryEntry, FanjiaoParams, FanjiaoPlaylist, FanjiaoRequest, FanjiaoResponses, FanjiaoRpcResponse, FanjiaoStudio } from '../../../sources/fanjiao/contracts';
import activate from '../../../sources/fanjiao/client/index';
import { createFanjiaoHistory } from '../../../sources/fanjiao/client/history';
import { createFanjiaoService } from '../../../sources/fanjiao/main/service';
import { createFanjiaoPlayer } from '../../../sources/fanjiao/client/player';
import { setBuiltinSourceRpc } from '../helpers/builtinSources';
import { clientApiOptions } from '../mod-system/clientApiOptions';

// 驱动宿主的 Omni 与音源适配器，仅替换上游响应和本测试环境无法播放的媒体。
const modStorage = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/mods/ipc', async importOriginal => ({
    ...await importOriginal<typeof ModIpc>(),
    invokeModSecrets: async () => ({ ok: true }),
    invokeModStorage: async (id: string, operation: string, key: string, value: unknown) => {
        const address = `${id}:${key}`;
        if (operation === 'set') modStorage.set(address, structuredClone(value));
        if (operation === 'delete') modStorage.delete(address);
        return { ok: true, result: structuredClone(modStorage.get(address)) };
    },
}));
const loadSource = vi.hoisted(() => vi.fn());
const destroyHls = vi.hoisted(() => vi.fn());
vi.mock('hls.js', () => ({ default: class {
    static isSupported = () => true;
    static Events = { ERROR: 'error' };
    constructor(private readonly config: { startPosition: number }) {}
    on() {}
    loadSource = loadSource;
    destroy = destroyHls;
    attachMedia(audio: { currentTime: number }) { audio.currentTime = this.config.startPosition; }
} }));

class TestAudio extends EventTarget {
    currentTime = 0;
    paused = true;
    play() {
        if (this.paused) { this.paused = false; this.dispatchEvent(new Event('playing')); }
        return Promise.resolve();
    }
    pause() { this.paused = true; }
    removeAttribute() {}
    load() {}
}

class TestAudioContext extends EventTarget {
    state: AudioContextState = 'suspended';
    destination = {};
    analyser = {
        fftSize: 0,
        smoothingTimeConstant: 0,
        frequencyBinCount: 1024,
        connect: vi.fn(),
        disconnect: vi.fn(),
        getByteFrequencyData: vi.fn((target: Uint8Array<ArrayBuffer>) => target.fill(192)),
    };
    createAnalyser = vi.fn(() => this.analyser);
    createMediaElementSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
    close = vi.fn(() => Promise.resolve());
    resume = vi.fn(() => {
        this.setState('running');
        return Promise.resolve();
    });

    setState(state: AudioContextState) {
        this.state = state;
        this.dispatchEvent(new Event('statechange'));
    }
}

const activeTokens = new Set<string>();
let issuance = 0;
let nextAudio: Promise<void> | undefined;
let failReopen = false;
const provider = 'fanjiao';
const album: FanjiaoAlbum = {
    id: '20', name: '冬日花火', author: 'Writer', publisher: 'Studio', publisherId: '32', description: '', coverUrl: '',
    coverVariants: { landscape: 'https://example.com/wide.png', portrait: 'https://example.com/tall.png', square: 'https://example.com/square.png' },
};
const recommended: FanjiaoAlbum = { ...album, id: '21', name: '夏日花火' };
const studio: FanjiaoStudio = { id: '32', name: 'Studio', coverUrl: 'https://example.com/studio.png', description: 'Bio', albumCount: 2 };
const popularPlaylist: FanjiaoPlaylist = {
    kind: 'playlist', id: 'featured:popular', name: '热门速递',
    coverUrl: 'https://example.com/popular.png', playlistContents: 'albums',
    coverVariants: album.coverVariants,
};
const weeklyPlaylist: FanjiaoPlaylist = {
    kind: 'playlist', id: 'featured:weekly', name: '精品周更',
    coverUrl: 'https://example.com/weekly.png', playlistContents: 'albums',
};
let failRecommendations = false;
let includePlaylists = false;
const episodes: FanjiaoEpisode[] = ['103', '99', '101'].map((id) => ({
    id, name: `剧集 ${id}`, durationMs: 20_000, author: album.author,
    albumId: album.id, albumName: album.name, coverUrl: album.coverUrl,
}));
const summerEpisode = { ...episodes[0], id: '121', albumId: recommended.id, albumName: recommended.name };
const unbind = setBuiltinSourceRpc(provider, {
    async fanjiao(operation, params) {
        if (operation === 'status') return { ok: true, data: { configured: true } };
        if (operation === 'searchAlbums') return { ok: true, data: { items: [album], total: 1, hasMore: false, nextOffset: 20 } };
        if (operation === 'recommendations') {
            const items = includePlaylists ? [popularPlaylist, weeklyPlaylist, album, recommended] : [album, recommended];
            return failRecommendations ? { ok: false, code: 'network' } : { ok: true, data: items };
        }
        if (operation === 'playlistAlbums') {
            const page = params as { id?: string; limit?: number; offset?: number };
            if (page.id !== popularPlaylist.id) return { ok: false, code: 'invalid' };
            const all = [album, recommended];
            const offset = page.offset ?? 0;
            const limit = page.limit ?? 20;
            const items = all.slice(offset, offset + limit);
            return { ok: true, data: { items, total: all.length, hasMore: offset + items.length < all.length,
                nextOffset: offset + items.length } };
        }
        if (operation === 'album') return { ok: true, data: album };
        const values = params as FanjiaoParams | undefined;
        if (operation === 'episodes') return { ok: true, data: values?.id === recommended.id ? [summerEpisode] : episodes };
        if (operation === 'studio') return { ok: true, data: values?.id === studio.id ? studio : null };
        if (operation === 'studioAlbums') {
            const offset = values?.offset ?? 0;
            const limit = values?.limit ?? 50;
            const items = [album, recommended].slice(offset, offset + limit);
            return { ok: true, data: { items, total: 2, hasMore: offset + items.length < 2, nextOffset: offset + items.length } };
        }
        if (operation === 'audioSource') {
            const token = `${values?.id}-${++issuance}`;
            if (failReopen) { failReopen = false; return { ok: false, code: 'network' }; }
            await nextAudio;
            activeTokens.add(token);
            return { ok: true, data: { token, url: `folia-mod://fanjiao/_media/${token}` } };
        }
        if (operation === 'hasAudio') return { ok: true, data: activeTokens.has(values?.token ?? '') };
        if (operation === 'closeAudio') { activeTokens.delete(values?.token ?? ''); return { ok: true, data: null }; }
        throw new Error(`Unexpected Fanjiao operation: ${String(operation)}`);
    },
});
afterAll(unbind);
afterEach(() => {
    failRecommendations = false;
    includePlaylists = false;
    useOnlineProviderAccountStore.setState({ accounts: {}, activeProviderId: 'netease', chosenProviderId: 'netease' });
    omni.invalidateActiveRequests();
});

describe('饭角经 Omni 的原生目录', () => {
    it('经工作室标识读取资料与作品，同时保留真实分集专辑链接', async () => {
        const page = { limit: 1, offset: 0 };
        const [work] = (await omni.searchProviderCollections(provider, 'album', album.name, page)).items;
        expect(work).toMatchObject({ publisher: studio.name, publisherId: studio.id });
        await expect(omni.getAlbumDetail(work)).resolves.toMatchObject({ publisherId: studio.id });
        await vi.waitFor(() => expect(modStorage.get('fanjiao:albumMeta')).toMatchObject({
            [album.id]: { studio: studio.name, coverVariants: album.coverVariants },
        }));
        expect(omni.getProviderCapabilities(provider)).toMatchObject({ albums: true, artists: true });

        const key = { providerId: provider, id: studio.id, type: 'artist', name: '' };
        const detail = await omni.getArtistDetail(key);
        expect(detail).toMatchObject({ ...studio, type: 'artist', providerId: provider });
        await expect(omni.getArtistDetail({ ...key, id: '999' })).resolves.toBeNull();
        const works = await omni.getArtistAlbums(key, page);
        expect(works).toMatchObject({ items: [{ id: album.id, publisherId: studio.id }], total: 2, hasMore: true, nextOffset: 1 });
        await expect(omni.getArtistAlbums(key, { ...page, offset: works.nextOffset })).resolves.toMatchObject({
            items: [{ id: recommended.id }], total: 2, hasMore: false, nextOffset: 2,
        });
        await expect(omni.getArtistSongs(key, page)).resolves.toMatchObject({ items: [], hasMore: false });

        const [episode] = (await omni.getCollectionTracks(work, page)).items;
        expect(episode.artists[0]).not.toHaveProperty('catalogRef');
        expect(canResolveSongCatalogRef(episode, 'artist', episode.artists[0])).toBe(false);
        expect(canResolveSongCatalogRef(episode, 'album', episode.album)).toBe(true);

        registerFoliumOmniSource(FOLIUM_HOST_OMNI_SOURCE);
        try {
            const api = createFoliumOmniService({
                id: 'script-book', name: 'Script book', version: '1.0.0', folium: 2, author: null, description: null,
                permissions: [], status: 'loaded', error: null, enabled: true, trustStale: false,
                signature: { status: 'unsigned', reason: null, keyId: null, keyLabel: null, signedAt: null },
                devSource: false, experimental: [], embedOrigins: [], folia: null, hasMain: false, clientUrl: null,
            }, 'main');
            const summary = await api.getAlbum(toFoliumSong(episode)!);
            const fullWork = await api.resolveCollection(summary!);
            expect(fullWork).toMatchObject({ publisher: studio.name, publisherId: studio.id });
            const publisher = await api.resolveCollection({ source: fullWork!.source, kind: 'artist', id: fullWork!.publisherId! });
            expect(publisher).toMatchObject({ kind: 'artist', name: studio.name, albumCount: 2, publisherId: null });
            await expect(api.getArtistAlbums(publisher!, { limit: 1 })).resolves.toMatchObject({
                items: [{ kind: 'album', id: album.id, publisherId: studio.id }], total: 2,
            });
        } finally { registerFoliumOmniSource(null); }
    });
    it('从原生搜索回车直接搜专辑，并能恢复旧的单曲搜索记录', async () => {
        const previous = useSearchNavigationStore.getState();
        const deps = { localSongs: [], t: (key: string) => key };
        const search = { query: '冬日花火', sourceTab: provider };
        try {
            useSearchNavigationStore.setState({ searchKind: 'song' });
            await expect(previous.submitSearch({ ...search, deps })).resolves.toBe(true);
            expect(useSearchNavigationStore.getState().collectionResults).toMatchObject([{ id: album.id, type: 'album' }]);
            previous.restoreSearch({ ...search, kind: 'song' });
            expect(useSearchNavigationStore.getState()).toMatchObject({
                searchKind: 'album', collectionResults: [{ id: album.id, type: 'album' }],
            });
        } finally {
            useSearchNavigationStore.setState(previous);
        }
    });

    it('不造歌曲结果，以官方分集顺序分页播放和读自己的字幕', async () => {
        const page = { limit: 20, offset: 0 };
        const albums = await omni.searchProviderCollections(provider, 'album', '冬日花火', page);
        expect(albums.items).toMatchObject([{ type: 'album', providerId: provider, id: album.id }]);
        expect((await omni.searchProviderSongs(provider, '冬日花火', page)).items).toEqual([]);
        const first = await omni.getCollectionTracks(albums.items[0], { limit: 2, offset: 0 });
        expect(first.items.map(song => song.id)).toEqual(['103', '99']);
        expect(first).toMatchObject({ total: 3, hasMore: true, nextOffset: 2 });
        const last = await omni.getCollectionTracks(albums.items[0], { limit: 2, offset: first.nextOffset });
        expect(last.items.map(song => song.id)).toEqual(['101']);
        expect(last.hasMore).toBe(false);
        expect(itemTraits(last.items[0])).toEqual({ kind: 'episode', lyrics: 'own', likable: false, reported: false, route: 'external' });
    });

    it('把推荐作为专辑集合交给首页，并能沿目录继续打开分集', async () => {
        useOnlineProviderAccountStore.getState().setActiveProviderId(provider);
        const feed = await omni.getHomeFeed(2);
        expect(feed).toMatchObject({
            personalFm: [], dailySongs: [],
            recommendedCollections: [
                { type: 'album', providerId: provider, id: album.id, name: album.name },
                { type: 'album', providerId: provider, id: recommended.id, name: recommended.name },
            ],
        });
        expect(feed.partial).toBeUndefined();
        await vi.waitFor(() => expect(modStorage.get('fanjiao:albumMeta')).toMatchObject({
            [recommended.id]: { studio: studio.name, coverVariants: recommended.coverVariants },
        }));
        const tracks = await omni.getCollectionTracks(feed.recommendedCollections[0], { limit: 20, offset: 0 });
        expect(tracks.items.map(song => song.id)).toEqual(['103', '99', '101']);
        expect(tracks.items.every(song => song.sourceRef.kind === 'online' && song.sourceRef.providerId === provider)).toBe(true);
    });

    it('把两个官方播放列表交给首页，打开时只按专辑页读取', async () => {
        includePlaylists = true;
        useOnlineProviderAccountStore.getState().setActiveProviderId(provider);
        const feed = await omni.getHomeFeed();
        expect(feed.recommendedCollections.slice(0, 2)).toMatchObject([
            { type: 'playlist', providerId: provider, id: popularPlaylist.id, playlistContents: 'albums', coverVariants: popularPlaylist.coverVariants },
            { type: 'playlist', providerId: provider, id: weeklyPlaylist.id, playlistContents: 'albums' },
        ]);
        expect(feed.recommendedCollections[0]).not.toHaveProperty('trackCount');
        expect(feed.recommendedCollections.slice(2)).toMatchObject([
            { type: 'album', providerId: provider, id: album.id, coverVariants: album.coverVariants },
            { type: 'album', providerId: provider, id: recommended.id },
        ]);
        const first = await omni.getPlaylistAlbums(feed.recommendedCollections[0], { limit: 1, offset: 0 });
        expect(first).toMatchObject({ total: 2, hasMore: true, nextOffset: 1 });
        expect(first.items).toMatchObject([{ type: 'album', providerId: provider, id: album.id, coverVariants: album.coverVariants }]);
        const rest = await omni.getPlaylistAlbums(feed.recommendedCollections[0], { limit: 1, offset: first.nextOffset });
        expect(rest.items.map(item => item.id)).toEqual([recommended.id]);
        expect(rest.hasMore).toBe(false);
    });

    it('经 Omni 暴露免登录时间线能力，不再提供伪造的账户资料库', () => {
        expect(omni.getProviderCapabilities(provider)).toMatchObject({
            auth: false,
            userLibrary: false,
            timeline: true,
            publicTimeline: true,
        });
        expect(omni.supportsTimeline(provider)).toBe(true);
        expect(omni.getTimelineMeta(provider)).toMatchObject({ icon: 'history', publicTimeline: true });
    });

    it('推荐失败时，Omni 标记为部分加载失败以便重试', async () => {
        failRecommendations = true;
        useOnlineProviderAccountStore.getState().setActiveProviderId(provider);
        await expect(omni.getHomeFeed(2)).resolves.toEqual({
            personalFm: [], dailySongs: [], recommendedCollections: [], partial: true,
        });
    });

    it('重开失败后仍可续播，重复播放指令和旧集字幕不打断时钟', async () => {
        vi.stubGlobal('Audio', TestAudio);
        const original = new TestAudioContext();
        const reopened = new TestAudioContext();
        const contexts = [original, reopened];
        vi.stubGlobal('AudioContext', function () { return contexts.shift(); });
        let resolve!: () => void;
        const promise = new Promise<void>(complete => { resolve = complete; });
        try {
            const albums = await omni.searchProviderCollections(provider, 'album', '冬日花火', { limit: 20, offset: 0 });
            const { items: [first, second] } = await omni.getCollectionTracks(albums.items[0], { limit: 2, offset: 0 });
            await omni.playSongExternally(first);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(first) });
            await omni.seekExternalPlayback(first, 12);
            await omni.pauseExternalPlayback(first);
            activeTokens.clear();
            failReopen = true;
            await expect(omni.resumeExternalPlayback(first)).rejects.toMatchObject({ code: 'network' });
            expect(original.createMediaElementSource.mock.results[0].value.disconnect).toHaveBeenCalledOnce();
            expect(original.analyser.disconnect).toHaveBeenCalledOnce();
            expect(original.close).toHaveBeenCalledOnce();
            await omni.resumeExternalPlayback(first);
            expect(reopened.createMediaElementSource).toHaveBeenCalledOnce();
            expect(omni.readExternalPlaybackFrequencyData(first, new Uint8Array(1024))).toBe(true);
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({ mediaId: first.id, isPlaying: true, positionMs: 12000 });
            await omni.resumeExternalPlayback(first);
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({ mediaId: first.id, isPlaying: true, positionMs: 12000 });
            expect(issuance).toBe(3);

            nextAudio = promise;
            const starting = omni.playSongExternally(second);
            await vi.waitFor(() => expect(issuance).toBe(4));
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong({ ...first }) });
            resolve();
            await starting;
            expect(await omni.getExternalPlaybackStatus(second)).toMatchObject({ mediaId: second.id, isPlaying: true });
        } finally {
            resolve();
            nextAudio = undefined;
            failReopen = false;
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });

    it.each(['pause', 'songChanged'])('首次起播等待媒体时 %s 立即释放音频图，迟到的令牌只归还不加载', async action => {
        const context = new TestAudioContext();
        const contexts = [context, new TestAudioContext()];
        vi.stubGlobal('Audio', TestAudio);
        vi.stubGlobal('AudioContext', function () { return contexts.shift(); });
        const previous = { id: 'other', title: 'Other', artist: '', album: '', source: 'other', ref: 'other' };
        let release!: () => void;
        nextAudio = new Promise<void>(resolve => { release = resolve; });
        try {
            emitFoliumEvent('playback.songChanged', { song: previous });
            const albums = await omni.searchProviderCollections(provider, 'album', album.name, { limit: 1, offset: 0 });
            const { items: [first] } = await omni.getCollectionTracks(albums.items[0], { limit: 1, offset: 0 });
            const expected = issuance + 1;
            loadSource.mockClear();
            const starting = omni.playSongExternally(first, 12);
            await vi.waitFor(() => expect(issuance).toBe(expected));
            if (action === 'pause') await omni.pauseExternalPlayback(first);
            if (action === 'songChanged') emitFoliumEvent('playback.songChanged', { song: { ...previous, id: 'next' } });
            expect(context.close).toHaveBeenCalledOnce();
            release();
            await starting;
            expect(activeTokens.has(`${first.id}-${expected}`)).toBe(false);
            expect(loadSource).not.toHaveBeenCalled();
            expect(context.createMediaElementSource).not.toHaveBeenCalled();
            expect(context.close).toHaveBeenCalledOnce();
            await omni.resumeExternalPlayback(first);
            if (action === 'songChanged') {
                expect(loadSource).not.toHaveBeenCalled();
                return;
            }
            expect(loadSource).toHaveBeenCalledOnce();
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({
                mediaId: first.id, isPlaying: true, positionMs: 12000,
            });
            expect(omni.readExternalPlaybackFrequencyData(first, new Uint8Array(1024))).toBe(true);
        } finally {
            release();
            nextAudio = undefined;
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });

    it('末集自然结束后暂停释放媒体，再次播放从头重开同一集', async () => {
        const audio = Object.assign(new TestAudio(), { ended: false, duration: 20 });
        const audios = [audio, new TestAudio()];
        const context = new TestAudioContext();
        const contexts = [context, new TestAudioContext()];
        vi.stubGlobal('Audio', function () { return audios.shift(); });
        vi.stubGlobal('AudioContext', function () { return contexts.shift(); });
        try {
            const albums = await omni.searchProviderCollections(provider, 'album', album.name, { limit: 1, offset: 0 });
            const { items: [first] } = await omni.getCollectionTracks(albums.items[0], { limit: 1, offset: 0 });
            await omni.playSongExternally(first, 12);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(first) });
            const token = `${first.id}-${issuance}`;
            expect(activeTokens.has(token)).toBe(true);
            destroyHls.mockClear();
            audio.currentTime = audio.duration;
            audio.paused = true;
            audio.ended = true;
            audio.dispatchEvent(new Event('ended'));
            await omni.pauseExternalPlayback(first);
            await omni.pauseExternalPlayback(first);
            expect(context.close).toHaveBeenCalledOnce();
            expect(context.analyser.disconnect).toHaveBeenCalledOnce();
            expect(context.createMediaElementSource.mock.results[0].value.disconnect).toHaveBeenCalledOnce();
            expect(destroyHls).toHaveBeenCalledOnce();
            expect(activeTokens.has(token)).toBe(false);
            expect(omni.readExternalPlaybackFrequencyData(first, new Uint8Array(1024))).toBe(false);
            await omni.resumeExternalPlayback(first);
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({
                mediaId: first.id, positionMs: 0, isPlaying: true,
            });
            expect(omni.readExternalPlaybackFrequencyData(first, new Uint8Array(1024))).toBe(true);
        } finally {
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });

    it('首播网络失败后，手动重播同一集从零开始', async () => {
        vi.stubGlobal('Audio', TestAudio);
        try {
            const albums = await omni.searchProviderCollections(provider, 'album', '冬日花火', { limit: 20, offset: 0 });
            const { items: [first] } = await omni.getCollectionTracks(albums.items[0], { limit: 1, offset: 1 });
            failReopen = true;
            await expect(omni.playSongExternally(first, 12)).rejects.toMatchObject({ code: 'network' });
            await omni.playSongExternally(first);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(first) });
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({ mediaId: first.id, positionMs: 0, isPlaying: true });
        } finally {
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });

    it('经 Omni 读取播放中的频谱，切集时复用分析图，离开音源时释放', async () => {
        const context = new TestAudioContext();
        const { analyser, createAnalyser, createMediaElementSource, close } = context;
        const firstSource = { connect: vi.fn(), disconnect: vi.fn() };
        const secondSource = { connect: vi.fn(), disconnect: vi.fn() };
        createMediaElementSource
            .mockReturnValueOnce(firstSource)
            .mockReturnValueOnce(secondSource);
        vi.stubGlobal('Audio', TestAudio);
        vi.stubGlobal('AudioContext', function () { return context; });
        try {
            const albums = await omni.searchProviderCollections(provider, 'album', '冬日花火', { limit: 20, offset: 0 });
            const { items: [first, second] } = await omni.getCollectionTracks(albums.items[0], { limit: 2, offset: 0 });
            await omni.playSongExternally(first);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(first) });

            const target = new Uint8Array(1026).fill(255);
            expect(omni.readExternalPlaybackFrequencyData(first, target)).toBe(true);
            expect(target.slice(0, 1024)).toEqual(new Uint8Array(1024).fill(192));
            expect(target.slice(1024)).toEqual(new Uint8Array(2));
            expect(analyser.fftSize).toBe(2048);
            expect(analyser.smoothingTimeConstant).toBe(0.6);
            expect(firstSource.connect).toHaveBeenCalledWith(analyser);

            await omni.pauseExternalPlayback(first);
            expect(omni.readExternalPlaybackFrequencyData(first, target)).toBe(false);

            await omni.playSongExternally(second);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(second) });
            expect(firstSource.disconnect).toHaveBeenCalledOnce();
            expect(secondSource.connect).toHaveBeenCalledWith(analyser);
            expect(createAnalyser).toHaveBeenCalledOnce();
            expect(createMediaElementSource).toHaveBeenCalledTimes(2);
            expect(close).not.toHaveBeenCalled();
            const shortTarget = new Uint8Array(2);
            expect(omni.readExternalPlaybackFrequencyData(second, shortTarget)).toBe(true);
            expect(shortTarget).toEqual(new Uint8Array(2).fill(192));

            emitFoliumEvent('playback.songChanged', { song: null });
            expect(secondSource.disconnect).toHaveBeenCalledOnce();
            expect(analyser.disconnect).toHaveBeenCalledOnce();
            expect(close).toHaveBeenCalledOnce();
            expect(omni.readExternalPlaybackFrequencyData(second, target)).toBe(false);
        } finally {
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });

    it.each(['rejects', 'pending'] as const)('启动时恢复音频上下文 %s，仍通过音频元素播放', async (resumeBehavior) => {
        const context = new TestAudioContext();
        const resumeError = new Error('Audio context could not resume');
        if (resumeBehavior === 'rejects') context.resume.mockRejectedValue(resumeError);
        if (resumeBehavior === 'pending') context.resume.mockReturnValue(new Promise<void>(() => {}));
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('Audio', TestAudio);
        vi.stubGlobal('AudioContext', function () { return context; });
        try {
            const albums = await omni.searchProviderCollections(provider, 'album', '冬日花火', { limit: 20, offset: 0 });
            const { items: [first] } = await omni.getCollectionTracks(albums.items[0], { limit: 1, offset: 0 });
            await omni.playSongExternally(first);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(first) });

            expect(context.resume).toHaveBeenCalledOnce();
            expect(context.createMediaElementSource).not.toHaveBeenCalled();
            expect(context.close).toHaveBeenCalledOnce();
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({ isPlaying: true, starting: false });
            expect(omni.readExternalPlaybackFrequencyData(first, new Uint8Array(1024))).toBe(false);
            if (resumeBehavior === 'rejects') {
                expect(warn).toHaveBeenCalledWith(
                    expect.stringContaining('[Fanjiao] Could not attach audio spectrum analyser'), resumeError,
                );
            }
        } finally {
            emitFoliumEvent('playback.songChanged', { song: null });
            warn.mockRestore();
            vi.unstubAllGlobals();
        }
    });

    it('播放中挂起时回退频谱和播放状态，恢复失败时显式报错', async () => {
        const context = new TestAudioContext();
        context.state = 'running';
        let completeResume!: () => void;
        const pending = new Promise<void>(complete => { completeResume = complete; });
        context.resume.mockReturnValueOnce(pending).mockRejectedValueOnce(new Error('Audio context could not resume'));
        vi.stubGlobal('Audio', TestAudio);
        vi.stubGlobal('AudioContext', function () { return context; });
        try {
            const albums = await omni.searchProviderCollections(provider, 'album', '冬日花火', { limit: 20, offset: 0 });
            const { items: [first] } = await omni.getCollectionTracks(albums.items[0], { limit: 1, offset: 0 });
            await omni.playSongExternally(first);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(first) });

            const target = new Uint8Array(1024);
            expect(omni.readExternalPlaybackFrequencyData(first, target)).toBe(true);
            context.state = 'suspended';
            expect(omni.readExternalPlaybackFrequencyData(first, target)).toBe(false);
            expect(context.resume).not.toHaveBeenCalled();
            context.dispatchEvent(new Event('statechange'));
            context.dispatchEvent(new Event('statechange'));
            expect(context.resume).toHaveBeenCalledOnce();
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({ isPlaying: false, starting: true });

            context.setState('running');
            completeResume();
            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({ isPlaying: true, starting: false });
            expect(omni.readExternalPlaybackFrequencyData(first, target)).toBe(true);

            context.setState('suspended');
            expect(context.resume).toHaveBeenCalledTimes(2);
            await Promise.resolve();
            await expect(omni.getExternalPlaybackStatus(first)).rejects.toMatchObject({ code: 'network' });
            expect(context.analyser.disconnect).toHaveBeenCalledOnce();
            expect(context.close).toHaveBeenCalledOnce();
            expect(omni.readExternalPlaybackFrequencyData(first, target)).toBe(false);
        } finally {
            completeResume();
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });

    it('创建音频上下文失败时继续播放并报告频谱不可用', async () => {
        function BrokenAudioContext() {
            throw new Error('Audio context unavailable');
        }
        vi.stubGlobal('Audio', TestAudio);
        vi.stubGlobal('AudioContext', BrokenAudioContext);
        try {
            const albums = await omni.searchProviderCollections(provider, 'album', '冬日花火', { limit: 20, offset: 0 });
            const { items: [first] } = await omni.getCollectionTracks(albums.items[0], { limit: 1, offset: 0 });
            await omni.playSongExternally(first);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(first) });

            expect(await omni.getExternalPlaybackStatus(first)).toMatchObject({ mediaId: first.id, isPlaying: true });
            expect(omni.readExternalPlaybackFrequencyData(first, new Uint8Array(1024))).toBe(false);
        } finally {
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });
});

describe('Bravais 继续听剧与首页推荐', () => {
    it('首页推荐不再注入继续听剧电台卡，同时保留续播站点队列解析能力', async () => {
        vi.stubGlobal('Audio', TestAudio);
        useOnlineProviderAccountStore.getState().setActiveProviderId(provider);
        try {
            const show = { id: album.id, providerId: provider, type: 'album' as const, name: album.name };
            const { items: [saved] } = await omni.getCollectionTracks(show, { limit: 1, offset: 1 });
            await omni.playSongExternally(saved, 1);
            emitFoliumEvent('playback.songChanged', { song: toFoliumSong(saved) });
            await omni.seekExternalPlayback(saved, 8);
            await omni.pauseExternalPlayback(saved);
            emitFoliumEvent('playback.stateChanged', { state: 'paused' });

            const feed = await omni.getHomeFeed();
            expect(feed.personalFm).toEqual([]);
            expect(feed.recommendedCollections.some(item => item.id === 'fanjiao:continue-listening')).toBe(false);

            const station = { mode: 'DEFAULT' as const, scene: null, station: 'continue:20:99' };
            const onPlaySong = vi.fn();
            const port = createLibraryHomePort(() => ({ localSongs: [], onRefreshLocalSongs: vi.fn(), onPlaySong }));
            const queue = await port.getPersonalFm(station, provider);
            expect(queue.map(song => song.id)).toEqual(['99', '101']);
            port.playPersonalFm(queue[0], queue);
            const batch = await omni.getPersonalFm({ station: station.station });
            expect(freshFmSongs(queue, batch)).toEqual([]);
            expect(onPlaySong).toHaveBeenLastCalledWith(queue[0], queue, true);
        } finally {
            emitFoliumEvent('playback.songChanged', { song: null });
            vi.unstubAllGlobals();
        }
    });
});

function historyTestApi(minor: number) {
    const id = `fanjiao-history-test-${minor}`;
    const base = createFoliumClientApi({
        id, name: 'Fanjiao', version: '1.0.0', folium: 2, author: null, description: null,
        permissions: ['playback.control', 'playback.queue'], status: 'loaded', error: null, enabled: true, trustStale: false,
        signature: { status: 'unsigned', reason: null, keyId: null, keyLabel: null, signedAt: null },
        devSource: false, experimental: [], embedOrigins: [], folia: null, hasMain: false, clientUrl: null,
    }, clientApiOptions('main'));
    const unregister = vi.fn();
    const changed = vi.fn();
    const register = vi.fn<FoliumClientApi['sources']['register']>(() => ({ id, unregister, changed, notify: () => {} }));
    const toast = vi.fn();
    const folium: FoliumClientApi = {
        ...base,
        host: { ...base.host, folium: { ...base.host.folium, minor } },
        sources: { ...base.sources, register },
        playback: {
            ...base.playback,
            getState: () => ({ song: null, state: 'stopped', position: 0, duration: 0, liked: false, canLike: false }),
        },
        rpc: { ...base.rpc, call: async <T>() => ({ ok: true, data: { configured: true } }) as T },
        ui: { ...base.ui, toast },
        i18n: { ...base.i18n, text: (key, params) => key === 'autoResumedAt' ? `Resumed at ${params?.time}` : key },
    };
    return { id, folium, register, unregister, toast, changed };
}

function resumeCatalog(id: string, saved: FanjiaoHistoryEntry[]) {
    const queue = saved.map(({ id: episodeId, title }) => ({ id: episodeId, title, artist: '', album: album.name, source: id, ref: episodeId }));
    const resolveCollection = vi.fn<FoliumClientApi['omni']['resolveCollection']>().mockResolvedValue({
        kind: 'album', source: id, id: album.id, name: album.name, artist: album.author,
        coverUrl: null, description: null, trackCount: queue.length, albumCount: null, publishedAt: null,
        publisher: studio.name, publisherId: studio.id, ref: 'album-ref',
    });
    const getTracks = vi.fn<FoliumClientApi['omni']['getTracks']>().mockResolvedValue({ items: queue, nextCursor: null, total: queue.length });
    return { queue, resolveCollection, getTracks };
}

describe('饭角启动与续播事件', () => {
    it('切换目标后旧连接测试晚到不会弹出成功提示', async () => {
        const { id, folium, toast } = historyTestApi(2);
        let release!: () => void;
        const waiting = new Promise<void>(resolve => { release = resolve; });
        const rpc = async (_name: string, operation: string, params: FanjiaoParams) => {
            if (operation === 'status') return { ok: true, data: { configured: false } };
            if (params.config?.bucket === 'first') await waiting;
            return { ok: true, data: null };
        };
        const dispose = activate({ ...folium, rpc: { ...folium.rpc, call: rpc as FoliumClientApi['rpc']['call'] } });
        const settings = settingsSectionsRegistry.get(id + ':s3-sync')!.def.access;
        const run = () => commandsRegistry.get(id + ':test-s3-sync')!.def.def.run({ values: {} });
        try {
            settings.set({ s3Endpoint: 'https://demo.test', s3Bucket: 'first' });
            const pending = run();
            settings.set({ s3Bucket: 'second' });
            await run();
            expect(toast).toHaveBeenCalledExactlyOnceWith('s3Connected', { type: 'success' });
            release();
            await pending;
            expect(toast).toHaveBeenCalledOnce();
        } finally {
            settings.reset();
            dispose();
        }
    });

    it('无饭角凭据时可测试连接与手动同步，卸载清理命令和设置', async () => {
        const { id, folium, toast } = historyTestApi(2);
        const snapshot = { version: 1, exportedAt: 1, albums: [], entries: [{
            id: '42', albumId: '7', albumTitle: '剧', title: '集', duration: 90, listenedAt: 1, position: 30, completed: false,
        }] };
        const service = createFanjiaoService({ storage: folium.storage, mediaUrl: path => path });
        const rpc = vi.fn(async (_name: string, operation: string, params: FanjiaoParams) => {
            expect(Object.keys(params)).not.toContain('s3SecretAccessKey');
            if (operation === 'commitHistorySnapshot') return service.rpc(operation, params);
            if (operation === 'status') return { ok: true, data: { configured: false } };
            if (operation === 's3SyncPull') return { ok: true, data: { status: 'ok', etag: '"v1"', payload: snapshot } };
            return { ok: true, data: null };
        });
        const dispose = activate({ ...folium, rpc: { ...folium.rpc, call: rpc as FoliumClientApi['rpc']['call'] } });
        const settings = settingsSectionsRegistry.get(id + ':s3-sync')!.def.access;
        const run = (name: string) => commandsRegistry.get(id + ':' + name)!.def.def.run({ values: {} });
        try {
            expect(settings.get()).toEqual({ s3Endpoint: '', s3Bucket: '', s3Enabled: false, s3Region: 'auto',
                s3Prefix: 'fanjiao-sync', s3AddressStyle: 'auto' });
            await run('sync-history-now');
            expect(toast).toHaveBeenCalledWith('s3Missing', { type: 'error' });
            settings.set({ s3Endpoint: 'https://demo.test', s3Bucket: 'demo' });
            await run('test-s3-sync');
            expect(toast).toHaveBeenCalledWith('s3Connected', { type: 'success' });
            await run('sync-history-now');
            expect(await folium.storage.get('episodeHistory')).toEqual(snapshot.entries);
            expect(toast).toHaveBeenCalledWith('s3Synced', { type: 'success' });
            expect(rpc.mock.calls.filter(call => ['s3SyncTest', 's3SyncPull'].includes(call[1]))
                .map(call => call[2].authorize)).toEqual([true, true]);
            expect(rpc.mock.calls.find(call => call[1] === 's3SyncPull')?.[2].config).toEqual({
                endpoint: 'https://demo.test', bucket: 'demo', region: 'auto', prefix: 'fanjiao-sync', addressStyle: 'auto',
            });
            await run('sync-history-now');
            expect(toast).toHaveBeenCalledWith('s3Current', { type: 'info' });
            settings.set({ s3Enabled: true });
            expect(settings.get().s3Enabled).toBe(true);
        } finally {
            settings.reset();
            dispose();
            service.dispose();
            await folium.storage.delete('episodeHistory');
            await folium.storage.delete('albumMeta');
        }
        expect(settingsSectionsRegistry.get(id + ':s3-sync')).toBeNull();
    });

    it('签名查询未返回时默认可用，确认签名缺失后时间线仍可读、点击续播提示配置', async () => {
        const { id, folium, register, toast, changed } = historyTestApi(2);
        const saved = [{
            id: '103', title: 'First', albumId: album.id, albumTitle: album.name, position: 12, duration: 60, completed: false, listenedAt: 100,
        }];
        await folium.storage.set('episodeHistory', saved);
        const { resolveCollection, getTracks } = resumeCatalog(id, saved);
        const playSongWithQueue = vi.fn<FoliumClientApi['playback']['playSongWithQueue']>().mockResolvedValue(true);
        type StatusResponse = FanjiaoRpcResponse<FanjiaoResponses['status']>;
        let resolveStatus!: (response: StatusResponse) => void;
        const status = new Promise<StatusResponse>(resolve => { resolveStatus = resolve; });
        let ready = false;
        const dispose = activate({
            ...folium,
            rpc: { ...folium.rpc, call: async <T>(_name: string, operation: string) => (
                operation !== 'status' ? { ok: false, code: 'not-configured' }
                    : ready ? { ok: true, data: { configured: true } } : await status
            ) as T },
            omni: { ...folium.omni, resolveCollection, getTracks },
            playback: { ...folium.playback, playSongWithQueue, getQueue: () => ({ items: [], length: 0, currentIndex: -1, kind: 'queue', version: 'queue-v1' }) },
        });
        try {
            const [[source]] = register.mock.calls;
            const { capabilities } = source;
            expect(source.getAvailability?.()).toEqual({ configured: true });
            expect(capabilities['auth@1']).toBeUndefined();
            expect(capabilities['timeline@1']?.publicTimeline).toBe(true);
            const failure = await capabilities['catalog@1']!.getAlbumTracks!(album.id).catch((error: unknown) => error);
            expect(source.describeFailure?.('collection', failure)).toBeNull();

            resolveStatus({ ok: true, data: { configured: false } });
            await vi.waitFor(() => expect(source.describeFailure?.('collection', failure)).toEqual({ case: 'not-configured', message: 'notConfigured' }));
            expect(source.getAvailability?.()).toMatchObject({ configured: false, reason: 'not-configured' });
            const timeline = capabilities['timeline@1']!;
            await timeline.onOpenItem!('episode:103');
            expect(toast).toHaveBeenCalledExactlyOnceWith('notConfigured', { type: 'error' });
            expect(changed).toHaveBeenCalledOnce();
            ready = true;
            await timeline.onOpenItem!('episode:103');
            expect(playSongWithQueue).toHaveBeenCalledOnce();
            expect(source.getAvailability?.()).toEqual({ configured: true });
            expect(changed).toHaveBeenCalledTimes(2);
        } finally {
            dispose();
            await folium.storage.delete('episodeHistory');
        }
    });

    it('请求续播队列期间，前一首非饭角歌曲更新元数据仍会返回队列', async () => {
        const { folium, register } = historyTestApi(2);
        type EpisodeResponse = FanjiaoRpcResponse<FanjiaoEpisode[]>;
        let resolveEpisodes!: (response: EpisodeResponse) => void;
        const pendingEpisodes = new Promise<EpisodeResponse>(resolve => { resolveEpisodes = resolve; });
        const loadEpisodes = vi.fn(() => pendingEpisodes);
        const dispose = activate({
            ...folium,
            rpc: { ...folium.rpc, call: async <T>(_name: string, operation: string) => (
                operation === 'status' ? { ok: true, data: { configured: true } }
                    : await loadEpisodes()
            ) as T },
        });
        const previous = { id: 'track', title: 'Previous song', artist: '', album: '', source: 'netease', ref: 'track' };
        try {
            const [[source]] = register.mock.calls;
            emitFoliumEvent('playback.songChanged', { song: previous });
            const launch = source.capabilities['recommendations@1']!.getPersonalFm!({ station: 'continue:20:99' });
            await vi.waitFor(() => expect(loadEpisodes).toHaveBeenCalledOnce());
            emitFoliumEvent('playback.songChanged', { song: { ...previous, title: 'Updated previous song' } });
            resolveEpisodes({ ok: true, data: episodes });
            await expect(launch).resolves.toMatchObject([{ id: '99' }, { id: '101' }]);
        } finally {
            dispose();
        }
    });
});

describe('饭角听剧记录与断点续播', () => {
    const song: FoliumSourceSong = { id: 'episode', title: '剧集', artists: [], album: { id: 'album', name: '广播剧' } };
    const request = (async (operation: keyof FanjiaoResponses) => (
        operation === 'audioSource' ? { token: 'local-media', url: 'folia-mod://fanjiao/_media/local-media' }
            : operation === 'hasAudio' ? true : null
    )) as FanjiaoRequest;

    function playerFixture(enabled = true) {
        const { folium, toast } = historyTestApi(5);
        const data = new Map<string, unknown>();
        const storage: FoliumStorage = {
            get: async <T>(key: string) => data.get(key) as T | undefined,
            set: async (key, value) => { data.set(key, structuredClone(value)); },
            keys: async () => [...data.keys()],
            has: async key => data.has(key),
            delete: async key => { data.delete(key); },
        };
        const history = createFanjiaoHistory(storage, console);
        const player = createFanjiaoPlayer(folium, request, history, () => enabled);
        return { history, player, toast };
    }

    it.each(['timeout', 'resume'])('播放中恢复音频图一直挂起时，%s 后按原断点重开', async action => {
        const context = new TestAudioContext();
        context.state = 'running';
        context.resume.mockReturnValue(new Promise<void>(() => {}));
        const contexts = [context, new TestAudioContext()];
        vi.stubGlobal('AudioContext', function () { return contexts.shift(); });
        vi.stubGlobal('Audio', TestAudio);
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const { player } = playerFixture(false);
        try {
            await player.play(song, 12);
            context.setState('suspended');
            await expect(player.getStatus()).resolves.toMatchObject({ isPlaying: false, starting: true });
            if (action === 'timeout') {
                await vi.advanceTimersByTimeAsync(2500);
                await expect(player.getStatus()).rejects.toMatchObject({ code: 'network' });
                expect(context.close).toHaveBeenCalledOnce();
            }
            await player.resume();
            expect(context.close).toHaveBeenCalledOnce();
            await expect(player.getStatus()).resolves.toMatchObject({ isPlaying: true, starting: false, positionMs: 12000 });
            expect(player.readFrequencyData(new Uint8Array(1024))).toBe(true);
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            player.dispose();
            vi.useRealTimers();
            vi.unstubAllGlobals();
        }
    });

    it.each([
        { position: 12, duration: 60, completed: false, enabled: true, start: 0, expected: 12 },
        { position: 5, duration: 0, completed: false, enabled: true, start: 0, expected: 5 },
        { position: 12, duration: 60, completed: false, enabled: false, start: 0, expected: 0 },
        { position: 4.9, duration: 60, completed: false, enabled: true, start: 0, expected: 0 },
        { position: 50, duration: 60, completed: false, enabled: true, start: 0, expected: 0 },
        { position: 12, duration: 60, completed: true, enabled: true, start: 0, expected: 0 },
        { position: 12, duration: 60, completed: false, enabled: true, start: 20, expected: 20 },
    ])('断点 $position/$duration，完成 $completed，续播设置 $enabled，从 $start 请求后播放到 $expected',
        async ({ position, duration, completed, enabled, start, expected }) => {
            const { history, player, toast } = playerFixture(enabled);
            vi.stubGlobal('Audio', TestAudio);
            try {
                history.record(song, position, duration, completed);
                await player.play(song, start);
                expect(await player.getStatus()).toMatchObject({ positionMs: expected * 1000, isPlaying: true });
                if (start === 0 && expected > 0) expect(toast).toHaveBeenCalledWith(`Resumed at 0:${String(expected).padStart(2, '0')}`, { type: 'info' });
                if (start > 0 || expected === 0) expect(toast).not.toHaveBeenCalled();
            } finally {
                player.dispose();
                vi.unstubAllGlobals();
            }
        });

    it('到达长集片尾时保存完成，手动回到开头时清除，短集结束时同样保存完成', async () => {
        const { history, player } = playerFixture();
        const audio = Object.assign(new TestAudio(), { duration: 60, ended: false });
        vi.stubGlobal('Audio', function () { return audio; });
        try {
            await player.play(song, 45);
            audio.dispatchEvent(new Event('timeupdate'));
            audio.currentTime = 50;
            audio.dispatchEvent(new Event('timeupdate'));
            expect(await history.getEntry(song.id)).toMatchObject({ completed: true, position: 50 });
            await player.seek(0);
            expect(await history.getEntry(song.id)).toMatchObject({ completed: false, position: 0 });
            audio.duration = 30;
            audio.currentTime = 30;
            audio.ended = true;
            audio.dispatchEvent(new Event('ended'));
            expect(await history.getEntry(song.id)).toMatchObject({ completed: true, position: 30 });
        } finally {
            player.dispose();
            vi.unstubAllGlobals();
        }
    });

    it('已完成分集从头重播后清除完成状态，且暂停后归零不会被旧会话覆盖回原断点', async () => {
        const { history, player } = playerFixture();
        const audios: Array<TestAudio & { duration: number; ended: boolean }> = [];
        vi.stubGlobal('Audio', function () {
            const next = Object.assign(new TestAudio(), { duration: 120, ended: false });
            audios.push(next);
            return next;
        });
        try {
            history.record(song, 120, 120, true);
            await player.play(song, 0);
            audios[0].currentTime = 2;
            audios[0].dispatchEvent(new Event('timeupdate'));
            await player.pause();
            expect(await history.getEntry(song.id)).toMatchObject({ position: 2, completed: false });

            await player.play(song, 30);
            audios[1].currentTime = 30;
            await player.pause();
            expect(await history.getEntry(song.id)).toMatchObject({ position: 30, completed: false });

            await history.resetProgress(song.id);
            expect(await history.getEntry(song.id)).toMatchObject({ position: 0, completed: false });

            await player.play(song, 0);
            expect(await player.getStatus()).toMatchObject({ positionMs: 0, isPlaying: true });
            audios[2].currentTime = 8;
            await player.pause();
            expect(await history.getEntry(song.id)).toMatchObject({ position: 8, completed: false });

            // Reset while paused, then resume the same live media session: new progress & completion must still save.
            await history.resetProgress(song.id);
            expect(await history.getEntry(song.id)).toMatchObject({ position: 0, completed: false });
            await player.resume();
            expect(audios).toHaveLength(3);
            audios[2].currentTime = 70;
            audios[2].dispatchEvent(new Event('timeupdate'));
            await player.pause();
            expect(await history.getEntry(song.id)).toMatchObject({ position: 70, completed: false });

            await player.resume();
            expect(audios).toHaveLength(3);
            audios[2].currentTime = 120;
            audios[2].ended = true;
            audios[2].dispatchEvent(new Event('ended'));
            expect(await history.getEntry(song.id)).toMatchObject({ position: 120, completed: true });
        } finally {
            player.dispose();
            vi.unstubAllGlobals();
        }
    });

    it.each(['new-play', 'remove-episode', 'reset-progress', 'mark-completed'])('加载队列期间执行 %s，旧请求不能恢复原断点', async action => {
        const { id, folium, register, toast } = historyTestApi(3);
        const saved: FanjiaoHistoryEntry[] = ['103', '99'].map((episodeId, index) => ({
            id: episodeId, albumId: album.id, albumTitle: album.name, title: episodeId,
            position: 12 + index, duration: 60, completed: false, listenedAt: 100,
        }));
        await folium.storage.set('episodeHistory', saved);
        const queue = saved.map(entry => ({ id: entry.id, title: entry.title, artist: '', album: album.name, source: id, ref: entry.id }));
        const page = { items: queue, nextCursor: null, total: 2 };
        let release!: () => void;
        const pending = new Promise<void>(resolve => { release = resolve; });
        const getTracks = vi.fn<FoliumClientApi['omni']['getTracks']>().mockResolvedValue(page).mockImplementationOnce(async () => {
            await pending;
            return page;
        });
        const playSongWithQueue = vi.fn<FoliumClientApi['playback']['playSongWithQueue']>().mockResolvedValue(true);
        const dispose = activate({
            ...folium,
            omni: {
                ...folium.omni, getTracks,
                resolveCollection: async () => ({
                    kind: 'album', source: id, id: album.id, name: album.name, artist: album.author,
                    coverUrl: null, description: null, trackCount: 2, albumCount: null, publishedAt: null,
                    publisher: studio.name, publisherId: studio.id, ref: 'album-ref',
                }),
            },
            playback: {
                ...folium.playback, playSongWithQueue,
                getQueue: () => ({ items: [], length: 0, currentIndex: -1, kind: 'queue', version: 'queue-v1' }),
            },
        });
        try {
            const timeline = register.mock.calls[0][0].capabilities['timeline@1'];
            const first = timeline?.onOpenItem?.('episode:103');
            await vi.waitFor(() => expect(getTracks).toHaveBeenCalledOnce());
            if (action === 'new-play') await timeline?.onOpenItem?.('episode:99');
            if (action !== 'new-play') await timeline?.onItemAction?.('episode:103', action);
            release();
            await first;
            expect(toast).not.toHaveBeenCalled();
            if (action === 'remove-episode') {
                expect(playSongWithQueue).not.toHaveBeenCalled();
                return;
            }
            expect(playSongWithQueue).toHaveBeenCalledExactlyOnceWith(queue[action === 'new-play' ? 1 : 0], {
                queue, expectedVersion: 'queue-v1', startAtSec: action === 'new-play' ? 13 : 0,
            });
        } finally {
            release();
            dispose();
            await folium.storage.delete('episodeHistory');
        }
    });

    it.each([0, 1, 2])('在 Folium 2.%i 保留历史设置和时间线续播，按版本注册 S3 命令', async minor => {
        const { id, folium, register, unregister, changed } = historyTestApi(minor);
        const saved: FanjiaoHistoryEntry[] = [
            { id: '103', title: 'First', albumId: album.id, albumTitle: album.name, position: 12, duration: 60, completed: false, listenedAt: 100 },
            { id: '99', title: 'Second', albumId: album.id, albumTitle: album.name, position: 60, duration: 60, completed: true, listenedAt: 200 },
        ];
        const { queue, resolveCollection, getTracks } = resumeCatalog(id, saved);
        const playSongWithQueue = vi.fn<FoliumClientApi['playback']['playSongWithQueue']>().mockResolvedValue(true);
        await folium.storage.set('episodeHistory', saved);
        const dispose = activate({
            ...folium,
            omni: { ...folium.omni, resolveCollection, getTracks },
            playback: {
                ...folium.playback, playSongWithQueue,
                getQueue: () => ({ items: [], length: 0, currentIndex: -1, kind: 'queue', version: 'queue-v1' }),
            },
        });
        const tabId = `${id}:history`;
        const commandNames = () => commandsRegistry.list().filter(item => item.modId === id).map(item => item.name).sort();
        const settingsId = `${id}:history-settings`;
        const settings = settingsSectionsRegistry.get(settingsId)?.def.access;
        try {
            expect(homeTabsRegistry.get(tabId)).toBeNull();
            expect(commandNames()).toEqual(minor === 0 ? [] : ['sync-history-now', 'test-s3-sync']);
            expect(settings?.get()).toMatchObject({ autoResume: true, deviceName: '' });
            settings?.set({ autoResume: false, deviceName: '书房' });
            expect(settings?.get()).toMatchObject({ autoResume: false, deviceName: '书房' });
            await register.mock.calls[0][0].capabilities['timeline@1']!.onOpenItem!('episode:103');
            expect(resolveCollection).toHaveBeenCalledExactlyOnceWith({ source: id, kind: 'album', id: album.id });
            expect(playSongWithQueue).toHaveBeenCalledExactlyOnceWith(queue[0], { queue, expectedVersion: 'queue-v1', startAtSec: 12 });
            expect(changed).not.toHaveBeenCalled();
        } finally {
            settings?.reset();
            dispose();
            await folium.storage.delete('episodeHistory');
            expect(commandNames()).toEqual([]);
            expect(settingsSectionsRegistry.get(settingsId)).toBeNull();
            expect(unregister).toHaveBeenCalledOnce();
        }
    });
});
