import type { FoliumClientApi, FoliumCollection, FoliumLabel, FoliumSong } from '@folia/folium';
import type { FanjiaoHistoryEntry } from '../contracts';
import { createFanjiaoHistory, latestResume, resumePositionOf } from './history';
import { createFanjiaoPlayer } from './player';
import { createFanjiaoRequest, createFanjiaoSource } from './provider';

// 在首个异步请求前登记；继续收听只走模组存储、公开 Omni 目录和宿主队列。
const HISTORY_LABEL: FoliumLabel = {
    'zh-CN': '听剧记录', 'zh-TW': '聽劇記錄', en: 'Listening History',
    in: 'Riwayat Mendengarkan', vi: 'Lịch sử nghe',
};

const songKey = (song: FoliumSong | null) => song ? `${song.source}:${song.id}` : '';

export default function activate(folium: FoliumClientApi) {
    const request = createFanjiaoRequest(folium);
    const settings = folium.registries.settingsSections.register({
        id: 'history-settings',
        label: HISTORY_LABEL,
        settings: [{
            key: 'autoResume', type: 'boolean', defaultValue: true,
            label: {
                'zh-CN': '自动断点续播', 'zh-TW': '自動斷點續播', en: 'Resume episodes automatically',
                in: 'Lanjutkan episode secara otomatis', vi: 'Tự động nghe tiếp tập',
            },
        }, {
            key: 'deviceName', type: 'text', defaultValue: '',
            label: {
                'zh-CN': '设备名称', 'zh-TW': '裝置名稱', en: 'Device name', in: 'Nama perangkat', vi: 'Tên thiết bị',
            },
        }],
    });
    const deviceName = () => (settings.settings.get().deviceName as string | undefined) ?? '';
    const history = createFanjiaoHistory(folium.storage, folium.log, { request, deviceName });
    let configured: boolean | undefined;
    let playReqSeq = 0;
    let lastSongKey: string | undefined;
    let startingOwnPlay: string | undefined;
    let inFlightHostPlay: Promise<void> | null = null;
    let lastOwnQueueVersion: string | undefined;
    let stopped = false;
    const isStopped = () => stopped;
    const player = createFanjiaoPlayer(folium, request, history, () => settings.settings.get().autoResume !== false);
    const historyBackfill = new AbortController();
    const source = folium.sources.register(createFanjiaoSource(
        folium, request, player, () => configured, history, historyBackfill.signal, {
            onPlayEntry: entry => playHistory(() => Promise.resolve(entry)),
        },
    ));
    const { major, minor } = folium.host.folium;
    const supportsHistory = major > 2 || (major === 2 && minor >= 1);
    const toggleAutoResume = supportsHistory ? folium.registries.commands.register({
        id: 'toggle-auto-resume',
        label: {
            'zh-CN': '切换饭角自动断点续播', 'zh-TW': '切換飯角自動斷點續播', en: 'Toggle automatic resume for Fanjiao',
            in: 'Aktifkan atau nonaktifkan lanjut otomatis Fanjiao', vi: 'Bật hoặc tắt tự động nghe tiếp trên Fanjiao',
        },
        run: () => settings.settings.set({ autoResume: settings.settings.get().autoResume === false }),
    }) : undefined;
    const continueCommand = supportsHistory ? folium.registries.commands.register({
        id: 'continue-listening',
        label: {
            'zh-CN': '继续收听饭角', 'zh-TW': '繼續收聽飯角', en: 'Continue listening to Fanjiao',
            in: 'Lanjutkan mendengarkan Fanjiao', vi: 'Tiếp tục nghe Fanjiao',
        },
        run: () => playHistory(async () => latestResume(await history.list())),
    }) : undefined;
    let showingFanjiao = false;
    const unsubscribe = folium.events.on('playback.songChanged', ({ song }) => {
        // The host also emits this for lyric and metadata updates to the displayed track.
        const nextKey = songKey(song);
        if (nextKey === lastSongKey) return;
        lastSongKey = nextKey;
        if (nextKey !== startingOwnPlay) ++playReqSeq;
        const wasShowing = showingFanjiao;
        showingFanjiao = song?.source === source.id;
        if (wasShowing && !showingFanjiao) player.dispose();
    });
    const page = typeof window === 'undefined' ? undefined : window;
    page?.addEventListener('pagehide', player.dispose);
    const updateAvailability = (ready: boolean) => {
        const changed = (configured !== false) !== ready;
        configured = ready;
        if (changed && !stopped) source.changed();
    };
    void request('status').then(({ configured: ready }) => {
        if (!stopped && configured === undefined) updateAvailability(ready);
    }, (error: unknown) => {
        if (!stopped) folium.log.warn('[Fanjiao] Could not read source status', error);
    });

    async function albumTracks(collection: FoliumCollection, seq: number): Promise<FoliumSong[]> {
        const songs: FoliumSong[] = [];
        let cursor: string | undefined;
        do {
            const result = await folium.omni.getTracks(collection, { cursor, limit: 100 });
            if (isStopped() || seq !== playReqSeq) return [];
            songs.push(...result.items);
            cursor = result.nextCursor ?? undefined;
        } while (cursor && songs.length < 5000);
        if (cursor) throw new Error('The saved album exceeds the playback queue limit');
        return songs;
    }

    async function playHistory(select: () => Promise<FanjiaoHistoryEntry | undefined>): Promise<void> {
        const seq = ++playReqSeq;
        try {
            lastSongKey ??= songKey(folium.playback.getState().song);
            const previousPlay = inFlightHostPlay;
            const expectedVersion = folium.playback.getQueue().version;
            const ready = (await request('status')).configured;
            if (isStopped() || seq !== playReqSeq) return;
            updateAvailability(ready);
            if (!ready) {
                folium.ui.toast(folium.i18n.text('notConfigured'), { type: 'error' });
                return;
            }
            const entry = await select();
            if (isStopped() || seq !== playReqSeq) return;
            if (!entry) {
                folium.ui.toast(folium.i18n.text('nothingToContinue'), { type: 'info' });
                return;
            }
            const collection = await folium.omni.resolveCollection({ source: source.id, kind: 'album', id: entry.albumId });
            if (isStopped() || seq !== playReqSeq) return;
            if (!collection) throw new Error('The saved album was not found');
            const songs = await albumTracks(collection, seq);
            if (isStopped() || seq !== playReqSeq) return;
            // Only our own preceding start may have replaced the queue while this request loaded.
            if (previousPlay) {
                await previousPlay;
                if (isStopped() || seq !== playReqSeq) return;
            }
            const resumeEpoch = history.currentEpoch();
            const latest = await history.getEntry(entry.id);
            if (isStopped() || seq !== playReqSeq || !latest) return;
            const song = songs.find(item => item.id === entry.id);
            if (!song) throw new Error('The saved episode is no longer in its album');
            const version = folium.playback.getQueue().version;
            if (version !== expectedVersion && (!previousPlay || version !== lastOwnQueueVersion)) return;
            startingOwnPlay = songKey(song);
            lastOwnQueueVersion = undefined;
            player.setPendingResume({ id: entry.id, epoch: resumeEpoch });
            try {
                const start = folium.playback.playSongWithQueue(song, {
                    queue: songs, expectedVersion: version, startAtSec: resumePositionOf(latest),
                });
                // The next request waits for settlement only. This request handles its own errors.
                inFlightHostPlay = start.then(() => {}, () => {});
                const started = await start;
                if (isStopped()) return;
                if (!started) throw new Error('The playback queue or episode changed before playback could start');
                const queue = folium.playback.getQueue();
                if (queue.length === songs.length && queue.items.every(item => songKey(item.song) === songKey(songs[item.index]))) {
                    lastOwnQueueVersion = queue.version;
                }
            } finally {
                player.setPendingResume(undefined);
                startingOwnPlay = undefined;
                inFlightHostPlay = null;
            }
        } catch (error) {
            if (isStopped() || seq !== playReqSeq) return;
            folium.log.warn('[Fanjiao] Could not continue listening', error);
            folium.ui.toast(folium.i18n.text('playbackFailed'), { type: 'error' });
        }
    }

    return () => {
        if (stopped) return;
        stopped = true;
        page?.removeEventListener('pagehide', player.dispose);
        unsubscribe();
        player.dispose();
        historyBackfill.abort();
        continueCommand?.unregister();
        toggleAutoResume?.unregister();
        settings.unregister();
        source.unregister();
    };
}
