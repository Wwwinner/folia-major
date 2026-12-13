import type { ProviderTimelineBucket, ProviderTimelineItem, ProviderTimelineOpenTarget } from '../../../types/onlineMusic';
import type { BravaisItem } from './bravaisLayer';
import type { BravaisEntryMenuItem } from './bravaisSeamModels';

// Projects the ordered provider buckets into a wall and a panel that share the same item keys and actions.

type BravaisTimelineRow = {
    item: BravaisItem;
    progressStart?: string;
    progressEnd?: string;
    actions: readonly BravaisEntryMenuItem[];
};

export type BravaisTimelineGroup = {
    id: string;
    label: string;
    sublabel?: string;
    rows: readonly BravaisTimelineRow[];
};

type TimelineActions = {
    openTarget: (target: ProviderTimelineOpenTarget, item: ProviderTimelineItem) => void;
    openItem: (id: string) => void;
    runItemAction: (id: string, actionId: string) => void;
};

const NO_ACTIONS: readonly BravaisEntryMenuItem[] = [];

const splitProgressLabels = (
    status?: string,
    completed?: boolean,
    progress?: number,
): { progressStart?: string; progressEnd?: string } => {
    if (!status) return {};
    const slash = status.indexOf(' / ');
    if (slash > 0) {
        const start = status.slice(0, slash).trim();
        const end = status.slice(slash + 3).trim();
        return { ...(start ? { progressStart: start } : {}), ...(end ? { progressEnd: end } : {}) };
    }
    return completed || progress === 1 ? { progressEnd: status } : { progressStart: status };
};

const matchesTimelineQuery = (entry: ProviderTimelineItem, terms: readonly string[]): boolean => {
    if (terms.length === 0) return true;
    const haystack = [entry.searchText, entry.title, entry.subtitle, entry.statusBadge]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return terms.every(term => haystack.includes(term));
};

export const projectBravaisTimeline = (
    buckets: readonly ProviderTimelineBucket[],
    actions: TimelineActions,
    query = '',
) => {
    const items: BravaisItem[] = [];
    const groups: BravaisTimelineGroup[] = [];
    const byKey = new Map<string, ProviderTimelineItem>();
    const seenKeys = new Set<string>();
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

    for (const bucket of buckets) {
        const rows: BravaisTimelineRow[] = [];
        for (const entry of bucket.items) {
            const key = `timeline:${entry.id}`;
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);
            if (!matchesTimelineQuery(entry, terms)) continue;
            const item: BravaisItem = {
                key,
                kind: entry.kind,
                title: entry.title,
                subtitle: entry.subtitle ?? '',
                badge: entry.statusBadge ?? '',
                coverUrl: entry.coverUrl,
                coverVariants: entry.coverVariants,
                albumCoverUrl: entry.openTarget?.kind === 'album' ? entry.openTarget.coverUrl || entry.coverUrl : undefined,
                progress: entry.completed ? 1 : entry.progress,
                completed: entry.completed,
                canEnqueue: entry.kind === 'track' ? false : undefined,
                direct: entry.kind !== 'track' && !entry.openTarget,
            };
            byKey.set(key, entry);
            items.push(item);
            rows.push({
                item,
                ...splitProgressLabels(entry.statusBadge, entry.completed, item.progress),
                actions: entry.actions ?? NO_ACTIONS,
            });
        }
        if (rows.length > 0) groups.push({ id: bucket.id, label: bucket.label, sublabel: bucket.sublabel, rows });
    }

    return {
        items,
        groups,
        totalCount: seenKeys.size,
        onOpenItem: (key: string) => {
            const entry = byKey.get(key);
            if (!entry || entry.kind === 'track') return;
            if (entry.openTarget) {
                actions.openTarget(entry.openTarget, entry);
                return;
            }
            actions.openItem(entry.id);
        },
        onPlayItem: (key: string) => {
            const entry = byKey.get(key);
            if (entry) actions.openItem(entry.id);
        },
        menuFor: (key: string) => byKey.get(key)?.actions ?? NO_ACTIONS,
        onMenuAction: (key: string, actionId: string) => {
            const entry = byKey.get(key);
            if (entry) actions.runItemAction(entry.id, actionId);
        },
    };
};
