import type {
    FoliumClientApi,
    FoliumSourceSong,
    FoliumSourceTimeline,
    FoliumSourceTimelineAction,
    FoliumSourceTimelineBucket,
    FoliumSourceTimelineItem,
    FoliumSourceTimelineSnapshot,
} from '@folia/folium';
import type { FanjiaoAlbumMeta, FanjiaoHistoryEntry } from '../contracts';
import { needsAlbumMetaBackfill, type FanjiaoHistory } from './history';

// 将饭角本机听剧记录投影为 Folium 2 的 `timeline@1` 时间线（按剧追更 / 按集流水、断点续播与单条编辑）。
type TimelineMode = 'dramas' | 'episodes';
type TimelineBucketId = 'today' | 'week' | 'earlier';

const BACKFILL_SCAN_LIMIT = 24;

export interface FanjiaoTimelineHandlers {
    onPlayEntry: (entry: FanjiaoHistoryEntry) => Promise<void>;
}

interface DramaGroup {
    albumId: string;
    latest: FanjiaoHistoryEntry;
    episodes: FanjiaoHistoryEntry[];
    allCompleted: boolean;
}

export function historyArtworkOf(
    entry: FanjiaoHistoryEntry,
    meta?: FanjiaoAlbumMeta,
): { coverUrl?: string; coverVariants?: FanjiaoAlbumMeta['coverVariants'] } {
    const coverUrl = meta?.coverUrl || entry.coverUrl || undefined;
    return {
        ...(coverUrl ? { coverUrl } : {}),
        ...(meta?.coverVariants ? { coverVariants: meta.coverVariants } : {}),
    };
}

export function historySongOf(entry: FanjiaoHistoryEntry, meta?: FanjiaoAlbumMeta): FoliumSourceSong {
    const studio = meta?.studio || entry.studio || '';
    const albumName = meta?.name || entry.albumTitle;
    const coverUrl = meta?.coverUrl || entry.coverUrl || undefined;
    return {
        id: entry.id,
        title: entry.title,
        artists: studio ? [{ id: studio, name: studio, ref: false }] : [],
        album: { id: entry.albumId, name: albumName, ...(coverUrl ? { coverUrl } : {}) },
        ...(entry.duration > 0 ? { durationMs: Math.round(entry.duration * 1000) } : {}),
        kind: 'episode',
    };
}

export function timelineBucketIdOf(listenedAt: number, now = Date.now()): TimelineBucketId {
    const current = new Date(now);
    const startOfToday = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
    if (listenedAt >= startOfToday) return 'today';
    const mondayOffset = (current.getDay() + 6) % 7;
    const startOfWeek = new Date(current.getFullYear(), current.getMonth(), current.getDate() - mondayOffset).getTime();
    if (listenedAt >= startOfWeek) return 'week';
    return 'earlier';
}

const formatPlaybackPosition = (position: number): string => {
    const total = Math.floor(Math.max(0, position));
    const hours = Math.floor(total / 3600);
    const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
    const seconds = String(total % 60).padStart(2, '0');
    return hours > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`;
};

const progressRatioOf = (entry: FanjiaoHistoryEntry): number => {
    if (entry.completed) return 1;
    if (entry.duration > 0) return Math.max(0, Math.min(1, entry.position / entry.duration));
    return entry.position > 0 ? 0.08 : 0;
};

function groupDramas(entries: readonly FanjiaoHistoryEntry[]): DramaGroup[] {
    const byAlbum = new Map<string, FanjiaoHistoryEntry[]>();
    for (const entry of entries) {
        const list = byAlbum.get(entry.albumId);
        if (list) list.push(entry);
        else byAlbum.set(entry.albumId, [entry]);
    }
    const groups: DramaGroup[] = [];
    for (const [albumId, list] of byAlbum) {
        const sorted = [...list].sort((a, b) => b.listenedAt - a.listenedAt);
        groups.push({
            albumId,
            latest: sorted[0],
            episodes: sorted,
            allCompleted: sorted.every(item => item.completed),
        });
    }
    return groups.sort((a, b) => b.latest.listenedAt - a.latest.listenedAt);
}

const resumeEpisodeOf = (group: DramaGroup): FanjiaoHistoryEntry => (
    group.episodes.find(episode => !episode.completed) ?? group.latest
);

export function createFanjiaoTimeline(
    folium: FoliumClientApi,
    history: FanjiaoHistory,
    signal: AbortSignal,
    handlers: FanjiaoTimelineHandlers,
    now: () => number = () => Date.now(),
): FoliumSourceTimeline {
    let mode: TimelineMode = 'dramas';
    let entries: readonly FanjiaoHistoryEntry[] = [];
    let albums: ReadonlyMap<string, FanjiaoAlbumMeta> = new Map();
    let loading = false;
    let active = false;
    let loadSeq = 0;
    let midnight: ReturnType<typeof setTimeout> | undefined;
    let unsubscribeHistory: (() => void) | null = null;
    const listeners = new Set<() => void>();

    const buildDramaItem = (group: DramaGroup): FoliumSourceTimelineItem => {
        const focus = resumeEpisodeOf(group);
        const meta = albums.get(group.albumId);
        const dramaName = meta?.name || focus.albumTitle;
        const studio = meta?.studio || focus.studio || '';
        const statusBadge = focus.completed
            ? folium.i18n.key('historyCompleted')
            : focus.duration > 0
                ? `${formatPlaybackPosition(focus.position)} / ${formatPlaybackPosition(focus.duration)}`
                : formatPlaybackPosition(focus.position);
        const subtitle = focus.title;
        const actions: FoliumSourceTimelineAction[] = [];
        const hasUnfinished = group.episodes.some(episode => !episode.completed);
        const hasProgress = group.episodes.some(episode => episode.position > 0 || episode.completed);
        if (hasUnfinished) {
            actions.push({ id: 'mark-completed', label: folium.i18n.key('timelineMarkCompleted') });
        }
        if (hasProgress) {
            actions.push({ id: 'reset-progress', label: folium.i18n.key('timelineResetProgress') });
        }
        actions.push({ id: 'remove-album', label: folium.i18n.key('timelineRemoveDrama'), danger: true });
        const artwork = historyArtworkOf(focus, meta);
        return {
            id: `drama:${group.albumId}`,
            kind: 'album',
            title: dramaName,
            subtitle,
            statusBadge,
            completed: group.allCompleted,
            progress: progressRatioOf(focus),
            ...artwork,
            openTarget: {
                kind: 'album',
                id: group.albumId,
                name: dramaName,
                ...(artwork.coverUrl ? { coverUrl: artwork.coverUrl } : {}),
            },
            actions,
            searchText: [dramaName, studio, focus.title, group.latest.title].filter(Boolean).join(' '),
        };
    };

    const buildEpisodeItem = (entry: FanjiaoHistoryEntry): FoliumSourceTimelineItem => {
        const meta = albums.get(entry.albumId);
        const dramaName = meta?.name || entry.albumTitle;
        const studio = meta?.studio || entry.studio || '';
        const statusBadge = entry.completed
            ? folium.i18n.key('historyCompleted')
            : entry.duration > 0
                ? `${formatPlaybackPosition(entry.position)} / ${formatPlaybackPosition(entry.duration)}`
                : formatPlaybackPosition(entry.position);
        const actions: FoliumSourceTimelineAction[] = [
            entry.completed
                ? { id: 'mark-uncompleted', label: folium.i18n.key('timelineMarkUncompleted') }
                : { id: 'mark-completed', label: folium.i18n.key('timelineMarkCompleted') },
        ];
        if (entry.position > 0 || entry.completed) {
            actions.push({ id: 'reset-progress', label: folium.i18n.key('timelineResetProgress') });
        }
        actions.push({ id: 'remove-episode', label: folium.i18n.key('timelineRemoveEpisode'), danger: true });
        return {
            id: `episode:${entry.id}`,
            kind: 'track',
            title: entry.title,
            subtitle: dramaName,
            statusBadge,
            completed: entry.completed,
            progress: progressRatioOf(entry),
            ...historyArtworkOf(entry, meta),
            actions,
            searchText: [entry.title, dramaName, studio].filter(Boolean).join(' '),
        };
    };

    const computeSnapshot = (): FoliumSourceTimelineSnapshot => {
        const timestamp = now();
        const bucketsMap: Record<TimelineBucketId, FoliumSourceTimelineItem[]> = {
            today: [],
            week: [],
            earlier: [],
        };

        if (mode === 'dramas') {
            groupDramas(entries).forEach(group => {
                const bucketId = timelineBucketIdOf(group.latest.listenedAt, timestamp);
                bucketsMap[bucketId].push(buildDramaItem(group));
            });
        } else {
            entries.forEach(entry => {
                const bucketId = timelineBucketIdOf(entry.listenedAt, timestamp);
                bucketsMap[bucketId].push(buildEpisodeItem(entry));
            });
        }

        const bucketDefs: Array<{ id: TimelineBucketId; labelKey: string }> = [
            { id: 'today', labelKey: 'historyToday' },
            { id: 'week', labelKey: 'timelineThisWeek' },
            { id: 'earlier', labelKey: 'timelineEarlierBucket' },
        ];
        const buckets: FoliumSourceTimelineBucket[] = bucketDefs
            .filter(def => bucketsMap[def.id].length > 0)
            .map(def => ({
                id: def.id,
                label: folium.i18n.key(def.labelKey),
                sublabel: folium.i18n.key(`${def.labelKey}Sublabel`),
                items: bucketsMap[def.id],
            }));

        return {
            loading,
            emptyMessage: folium.i18n.key('timelineEmpty'),
            modes: [
                { id: 'dramas', label: folium.i18n.key('timelineModeDramas') },
                { id: 'episodes', label: folium.i18n.key('timelineModeEpisodes') },
            ],
            activeModeId: mode,
            buckets,
        };
    };

    let snapshot: FoliumSourceTimelineSnapshot = computeSnapshot();

    const emit = () => {
        snapshot = computeSnapshot();
        for (const listener of [...listeners]) listener();
    };

    const scheduleMidnight = () => {
        const timestamp = now();
        const tomorrow = new Date(timestamp);
        tomorrow.setHours(24, 0, 0, 0);
        midnight = setTimeout(() => {
            scheduleMidnight();
            emit();
        }, tomorrow.getTime() - timestamp);
    };
    const deactivate = () => {
        active = false;
        ++loadSeq;
        clearTimeout(midnight);
        unsubscribeHistory?.();
        unsubscribeHistory = null;
    };
    signal.addEventListener('abort', deactivate, { once: true });

    const isStale = (seq: number) => seq !== loadSeq || signal.aborted;
    const isInactive = () => !active;

    const refresh = async (withBackfill: boolean) => {
        const seq = ++loadSeq;
        if (!entries.length && active) {
            loading = true;
            emit();
        }
        try {
            const [nextEntries, nextAlbums] = await Promise.all([history.list(), history.listAlbumMeta()]);
            if (isStale(seq)) return;
            entries = nextEntries;
            albums = nextAlbums;
            loading = false;
            emit();

            if (!withBackfill || isInactive()) return;
            const missingIds: string[] = [];
            const seen = new Set<string>();
            for (const entry of nextEntries) {
                if (seen.has(entry.albumId)) continue;
                seen.add(entry.albumId);
                if (needsAlbumMetaBackfill(nextAlbums.get(entry.albumId))) missingIds.push(entry.albumId);
                if (missingIds.length >= BACKFILL_SCAN_LIMIT) break;
            }
            if (missingIds.length === 0) return;
            await history.backfillAlbumMeta(missingIds, signal);
            if (isStale(seq) || isInactive()) return;
            const refreshedAlbums = await history.listAlbumMeta();
            if (isStale(seq)) return;
            albums = refreshedAlbums;
            emit();
        } catch (error) {
            if (isStale(seq)) return;
            loading = false;
            folium.log.warn('[Fanjiao] Could not load timeline history', error);
            emit();
        }
    };

    return {
        label: folium.i18n.key('historyTimelineTab'),
        icon: 'history',
        publicTimeline: true,
        getSnapshot: () => snapshot,
        subscribe(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        onActivate() {
            if (active || signal.aborted) return;
            active = true;
            scheduleMidnight();
            unsubscribeHistory = history.subscribe(() => { void refresh(false); });
            void refresh(true);
        },
        onDeactivate: deactivate,
        onSelectMode(modeId) {
            if (modeId !== 'dramas' && modeId !== 'episodes') return;
            if (mode === modeId) return;
            mode = modeId;
            emit();
        },
        async onOpenItem(itemId) {
            if (itemId.startsWith('episode:')) {
                const episodeId = itemId.slice('episode:'.length);
                const entry = entries.find(item => item.id === episodeId) ?? await history.getEntry(episodeId);
                if (entry) await handlers.onPlayEntry(entry);
                return;
            }
            if (itemId.startsWith('drama:')) {
                const albumId = itemId.slice('drama:'.length);
                const sourceEntries = entries.length > 0 ? entries : await history.list();
                const group = groupDramas(sourceEntries).find(item => item.albumId === albumId);
                const target = group ? resumeEpisodeOf(group) : undefined;
                if (target) await handlers.onPlayEntry(target);
            }
        },
        async onItemAction(itemId, actionId) {
            try {
                if (itemId.startsWith('drama:')) {
                    const albumId = itemId.slice('drama:'.length);
                    if (actionId === 'remove-album') await history.removeAlbum(albumId);
                    if (actionId === 'mark-completed') await history.markAlbumCompleted(albumId, true);
                    if (actionId === 'reset-progress') await history.resetAlbumProgress(albumId);
                    return;
                }
                if (itemId.startsWith('episode:')) {
                    const episodeId = itemId.slice('episode:'.length);
                    if (actionId === 'mark-completed') await history.markCompleted(episodeId, true);
                    else if (actionId === 'mark-uncompleted') await history.markCompleted(episodeId, false);
                    else if (actionId === 'reset-progress') await history.resetProgress(episodeId);
                    else if (actionId === 'remove-episode') await history.removeEpisode(episodeId);
                }
            } catch (error) {
                folium.log.warn('[Fanjiao] Timeline history edit failed', error);
                folium.ui.toast(folium.i18n.text('requestFailed'), { type: 'error' });
            }
        },
    };
}
