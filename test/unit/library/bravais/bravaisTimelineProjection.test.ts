import { describe, expect, it, vi } from 'vitest';
import type { ProviderTimelineBucket, ProviderTimelineItem } from '../../../../src/types/onlineMusic';
import { projectBravaisTimeline } from '../../../../src/library/suites/bravais/bravaisTimelineProjection';

// The wall and panel must preserve the timeline order and route actions to the same source IDs.

const show: ProviderTimelineItem = {
    id: 'show:42',
    kind: 'album',
    title: 'The far shore',
    subtitle: '2 episodes',
    statusBadge: '00:21 / 32:02',
    coverUrl: 'cover.jpg',
    coverVariants: { landscape: 'wide.jpg', portrait: 'tall.jpg', square: 'square.jpg' },
    openTarget: { id: '42', kind: 'album', coverUrl: 'album.jpg' },
    progress: 0.48,
};
const episode: ProviderTimelineItem = {
    id: 'episode:7',
    kind: 'track',
    title: 'The storm',
    subtitle: 'The far shore',
    statusBadge: 'Finished',
    completed: true,
    progress: 0.9,
    actions: [
        { id: 'reset', label: 'Reset progress' },
        { id: 'remove', label: 'Remove from history', danger: true },
    ],
};

const makeActions = () => ({ openTarget: vi.fn(), openItem: vi.fn(), runItemAction: vi.fn() });

describe('Bravais history timeline', () => {
    it('projects chronological buckets onto native wall tiles with artwork, a single badge, and progress', () => {
        const earlier = { id: 'earlier:1', kind: 'playlist', title: 'Earlier series' } satisfies ProviderTimelineItem;
        const projection = projectBravaisTimeline([
            { id: 'today', label: 'Today', items: [show] },
            { id: 'week', label: 'This week', items: [episode, earlier] },
        ], makeActions());

        expect(projection.items.map(item => [item.key, item.kind])).toEqual([
            ['timeline:show:42', 'album'], ['timeline:episode:7', 'track'], ['timeline:earlier:1', 'playlist'],
        ]);
        expect(projection.items[0]).toMatchObject({
            badge: '00:21 / 32:02',
            coverUrl: 'cover.jpg',
            coverVariants: show.coverVariants,
            albumCoverUrl: 'album.jpg',
            progress: 0.48,
        });
        expect(projection.items[1]).toMatchObject({ badge: 'Finished', progress: 1, completed: true, canEnqueue: false });
        expect(projection.items[2].progress).toBeUndefined();
    });

    it('drops empty groups and reuses the wall item and key in each panel row', () => {
        const buckets: ProviderTimelineBucket[] = [
            { id: 'today', label: 'Today', items: [show] },
            { id: 'week', label: 'This week', items: [] },
            { id: 'earlier', label: 'Earlier', items: [episode, show] },
        ];
        const { groups, items, menuFor } = projectBravaisTimeline(buckets, makeActions());

        expect(groups.map(group => [group.id, group.label, group.rows.length])).toEqual([
            ['today', 'Today', 1], ['earlier', 'Earlier', 1],
        ]);
        expect(groups[0].rows[0]).toMatchObject({ progressStart: '00:21', progressEnd: '32:02', actions: [] });
        expect(groups[1].rows[0]).toMatchObject({ progressEnd: 'Finished' });
        expect(groups[0].rows[0].item).toBe(items[0]);
        expect(groups[1].rows[0].item).toBe(items[1]);
        expect(groups[1].rows[0].actions).toBe(menuFor(items[1].key));
        expect(menuFor(items[1].key)).toEqual(episode.actions);
        expect(menuFor('missing')).toEqual([]);
    });

    it('opens the collection target, plays an episode, and dispatches the chosen row action', () => {
        const actions = makeActions();
        const direct = { id: 'direct:1', kind: 'playlist', title: 'Source collection' } satisfies ProviderTimelineItem;
        const projection = projectBravaisTimeline([{ id: 'today', label: 'Today', items: [show, episode, direct] }], actions);
        const [albumItem, trackItem, directItem] = projection.items;

        projection.onOpenItem(albumItem.key);
        projection.onOpenItem(trackItem.key);
        projection.onPlayItem(albumItem.key);
        projection.onPlayItem(trackItem.key);
        projection.onOpenItem(directItem.key);
        projection.onMenuAction(trackItem.key, 'remove');
        projection.onMenuAction('removed-item', 'reset');

        expect(actions.openTarget.mock.calls).toEqual([[show.openTarget, show]]);
        expect(actions.openItem.mock.calls).toEqual([[show.id], [episode.id], [direct.id]]);
        expect(directItem.direct).toBe(true);
        expect(actions.runItemAction.mock.calls).toEqual([[episode.id, 'remove']]);
    });

    it('filters projected items and groups by query while preserving the unfiltered total count', () => {
        const filtered = projectBravaisTimeline([
            { id: 'today', label: 'Today', items: [show] },
            { id: 'week', label: 'This week', items: [{ ...episode, searchText: 'The storm · Night Studio' }] },
        ], makeActions(), 'night storm');

        expect(filtered.totalCount).toBe(2);
        expect(filtered.items.map(item => item.key)).toEqual(['timeline:episode:7']);
        expect(filtered.groups.map(group => group.id)).toEqual(['week']);
    });
});
