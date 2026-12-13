import i18n from '@/i18n/config';
import type {
    OnlineTimelineProvider,
    ProviderTimelineAction,
    ProviderTimelineBucket,
    ProviderTimelineItem,
    ProviderTimelineOption,
    ProviderTimelineSnapshot,
} from '@/types/onlineMusic';
import type { FoliumSourceTimeline } from '../../sources/contract';
import { finite, list, record, text, type SourceAdapterKit } from './kit';

// Adapts a Folium 2 `timeline@1` capability into the host's internal `OnlineTimelineProvider`,
// resolving localized `FoliumText` values and keeping adapted snapshots reference-stable for React.

const EMPTY_SNAPSHOT: ProviderTimelineSnapshot = Object.freeze({ buckets: [] });

const adaptOption = (kit: SourceAdapterKit, value: unknown, slot: string): ProviderTimelineOption | null => {
    const entry = record(value);
    const id = text(entry?.id);
    if (!id) return null;
    return { id, label: kit.now(entry?.label, slot) || id };
};

const adaptAction = (kit: SourceAdapterKit, value: unknown, slot: string): ProviderTimelineAction | null => {
    const entry = record(value);
    const id = text(entry?.id);
    if (!id) return null;
    const icon = text(entry?.icon);
    return {
        id,
        label: kit.now(entry?.label, slot) || id,
        ...(icon ? { icon } : {}),
        ...(entry?.danger === true ? { danger: true } : {}),
    };
};

const adaptCoverVariants = (value: unknown): ProviderTimelineItem['coverVariants'] | undefined => {
    const variants = record(value);
    if (!variants) return undefined;
    const landscape = text(variants.landscape);
    const portrait = text(variants.portrait);
    const square = text(variants.square);
    if (!landscape && !portrait && !square) return undefined;
    return {
        ...(landscape ? { landscape } : {}),
        ...(portrait ? { portrait } : {}),
        ...(square ? { square } : {}),
    };
};

const adaptItem = (kit: SourceAdapterKit, value: unknown): ProviderTimelineItem | null => {
    const entry = record(value);
    const id = text(entry?.id);
    const title = text(entry?.title);
    if (!id || !title) return null;
    const kind = entry?.kind === 'track' || entry?.kind === 'playlist' ? entry.kind : 'album';
    const subtitle = text(entry?.subtitle);
    // Progress strings change with playback and do not need a permanent translation key.
    const statusBadge = typeof entry?.statusBadge === 'string'
        ? text(entry.statusBadge)
        : kit.now(entry?.statusBadge, 'timeline.item.statusBadge');
    const coverUrl = text(entry?.coverUrl);
    const coverVariants = adaptCoverVariants(entry?.coverVariants);
    const progressRaw = finite(entry?.progress);
    const progress = progressRaw === undefined ? undefined : Math.max(0, Math.min(1, progressRaw));
    const searchText = text(entry?.searchText);
    const target = record(entry?.openTarget);
    const targetKind: 'album' | 'playlist' | 'artist' | null = target?.kind === 'album' || target?.kind === 'playlist' || target?.kind === 'artist' ? target.kind : null;
    const targetId = text(target?.id);
    const openTarget = targetKind && targetId ? {
        kind: targetKind,
        id: targetId,
        ...(text(target?.name) ? { name: text(target?.name) } : {}),
        ...(text(target?.coverUrl) ? { coverUrl: text(target?.coverUrl) } : {}),
    } : undefined;
    const actions = list(entry?.actions)
        .map((action) => adaptAction(kit, action, 'timeline.itemAction'))
        .filter((action): action is ProviderTimelineAction => action !== null);
    return {
        id,
        kind,
        title,
        ...(subtitle ? { subtitle } : {}),
        ...(statusBadge ? { statusBadge } : {}),
        ...(entry?.completed === true ? { completed: true } : {}),
        ...(progress !== undefined ? { progress } : {}),
        ...(coverUrl ? { coverUrl } : {}),
        ...(coverVariants ? { coverVariants } : {}),
        ...(openTarget ? { openTarget } : {}),
        ...(actions.length > 0 ? { actions } : {}),
        ...(searchText ? { searchText } : {}),
    };
};

const adaptBucket = (kit: SourceAdapterKit, value: unknown): ProviderTimelineBucket | null => {
    const entry = record(value);
    const id = text(entry?.id);
    if (!id) return null;
    const sublabel = kit.now(entry?.sublabel, 'timeline.bucket.sublabel');
    const items = list(entry?.items)
        .map((item) => adaptItem(kit, item))
        .filter((item): item is ProviderTimelineItem => item !== null);
    return {
        id,
        label: kit.now(entry?.label, 'timeline.bucket.label') || id,
        ...(sublabel ? { sublabel } : {}),
        items,
    };
};

const adaptSnapshot = (kit: SourceAdapterKit, value: unknown): ProviderTimelineSnapshot => {
    const raw = record(value);
    if (!raw) return EMPTY_SNAPSHOT;
    const emptyMessage = raw.emptyMessage !== undefined ? kit.now(raw.emptyMessage, 'timeline.emptyMessage') : '';
    const modes = list(raw.modes)
        .map((option) => adaptOption(kit, option, 'timeline.mode'))
        .filter((option): option is ProviderTimelineOption => option !== null);
    const buckets = list(raw.buckets)
        .map((bucket) => adaptBucket(kit, bucket))
        .filter((bucket): bucket is ProviderTimelineBucket => bucket !== null);
    const activeModeId = text(raw.activeModeId);
    return {
        ...(raw.loading === true ? { loading: true } : {}),
        ...(emptyMessage ? { emptyMessage } : {}),
        ...(modes.length > 0 ? { modes } : {}),
        ...(activeModeId ? { activeModeId } : {}),
        buckets,
    };
};

export const buildTimeline = (kit: SourceAdapterKit, timeline: FoliumSourceTimeline): OnlineTimelineProvider => {
    const getSnapshot = timeline.getSnapshot.bind(timeline);
    const subscribe = timeline.subscribe.bind(timeline);
    const onActivate = timeline.onActivate?.bind(timeline);
    const onDeactivate = timeline.onDeactivate?.bind(timeline);
    const onSelectMode = timeline.onSelectMode?.bind(timeline);
    const onOpenItem = timeline.onOpenItem?.bind(timeline);
    const onItemAction = timeline.onItemAction?.bind(timeline);
    let cachedRaw: unknown = undefined;
    let cachedLanguage = '';
    let cachedAdapted: ProviderTimelineSnapshot = EMPTY_SNAPSHOT;
    const readSnapshot = kit.sync('timeline.getSnapshot', () => {
        const raw = getSnapshot();
        const language = i18n.language || '';
        if (raw === cachedRaw && language === cachedLanguage) return cachedAdapted;
        cachedRaw = raw;
        cachedLanguage = language;
        cachedAdapted = adaptSnapshot(kit, raw);
        return cachedAdapted;
    }, () => EMPTY_SNAPSHOT);
    const built: OnlineTimelineProvider = {
        getSnapshot: readSnapshot,
        subscribe: kit.sync('timeline.subscribe', (listener: () => void) => {
            const onUpdate = () => {
                cachedRaw = undefined;
                listener();
            };
            const dispose = subscribe(onUpdate);
            i18n.on('languageChanged', onUpdate);
            return () => {
                i18n.off('languageChanged', onUpdate);
                if (typeof dispose === 'function') dispose();
            };
        }, () => () => {}),
        ...(onActivate ? { onActivate: kit.sync('timeline.onActivate', () => { onActivate(); }, () => {}) } : {}),
        ...(onDeactivate ? { onDeactivate: kit.sync('timeline.onDeactivate', () => { onDeactivate(); }, () => {}) } : {}),
        ...(onSelectMode ? { onSelectMode: kit.sync('timeline.onSelectMode', (modeId: string) => { onSelectMode(modeId); }, () => {}) } : {}),
        ...(onOpenItem ? { onOpenItem: async (itemId: string) => { await kit.run('timeline.onOpenItem', async () => { await onOpenItem(itemId); }); } } : {}),
        ...(onItemAction ? { onItemAction: async (itemId: string, actionId: string) => { await kit.run('timeline.onItemAction', async () => { await onItemAction(itemId, actionId); }); } } : {}),
    };
    Object.defineProperties(built, {
        label: { enumerable: true, get: () => (timeline.label !== undefined ? kit.now(timeline.label, 'timeline.label') || undefined : undefined) },
        icon: { enumerable: true, get: () => (text(timeline.icon) || undefined) },
        publicTimeline: { enumerable: true, get: () => timeline.publicTimeline === true },
    });
    return built;
};
