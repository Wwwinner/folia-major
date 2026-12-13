import { useCallback, useMemo, useState } from 'react';
import BravaisStage from '../../../src/library/suites/bravais/BravaisStage';
import type { BravaisItem, BravaisLayer } from '../../../src/library/suites/bravais/bravaisLayer';
import { useBravaisLayerRegistration } from '../../../src/library/suites/bravais/useBravaisLayerRegistration';
import { DEFAULT_THEME } from '../../../src/services/baseThemes';

// Synthetic history and collection layers for the real stage, panel and cover flight.

const noop = () => {};
const itemCount = new URLSearchParams(location.search).has('large') ? 96 : 16;
const baseLayer = {
    mode: 'infinite',
    isInteractive: true,
    focusedEntryKey: null,
    nowPlayingKey: null,
    queuedKeys: new Set<string>(),
} satisfies Partial<BravaisLayer>;

const makeCover = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The timeline probe needs a 2D canvas');
    context.fillStyle = '#213052';
    context.fillRect(0, 0, 160, 160);
    context.fillStyle = '#d49ac2';
    context.beginPath();
    context.arc(80, 80, 56, 0, Math.PI * 2);
    context.fill();
    return canvas.toDataURL();
};

const Here = ({ slot, layer }: { slot: 'home' | 'top'; layer: BravaisLayer }) => {
    useBravaisLayerRegistration(slot, layer);
    return null;
};

const BravaisTimelineProbe = () => {
    const [coverUrl] = useState(makeCover);
    const [timeline, setTimeline] = useState(true);
    const [mode, setMode] = useState('dramas');
    const [opened, setOpened] = useState<string | null>(null);
    const [plays, setPlays] = useState(0);
    const [completed, setCompleted] = useState<string>();
    const play = useCallback(() => setPlays(count => count + 1), []);
    const backToRecommendations = useCallback(() => setTimeline(false), []);
    const backToWall = useCallback(() => setOpened(null), []);
    const items = useMemo<BravaisItem[]>(() => Array.from({ length: itemCount }, (_, index) => ({
        key: `history:${index}`,
        kind: mode === 'episodes' ? 'track' : 'album',
        title: `${mode === 'episodes' ? 'Episode' : 'Drama'} ${index + 1}`,
        subtitle: 'The North Shore',
        badge: `${index + 1}h`,
        progress: 0.6,
        completed: completed === `history:${index}`,
        coverUrl,
        canEnqueue: false,
    })), [completed, coverUrl, mode]);
    const home = useMemo<BravaisLayer>(() => ({
        ...baseLayer,
        key: timeline ? 'home:timeline:sample' : 'home:radio',
        sessionKey: 'home',
        surface: 'home',
        items,
        seam: {
            title: 'Library', crumb: 'Library', meta: 'Sample source',
            tabs: [{ key: 'online', label: 'Online', active: true, disabled: false }],
            home: {
                sections: [
                    { key: 'radio', label: 'Radio', active: !timeline },
                    { key: 'explore', label: 'History', icon: 'history', active: timeline },
                ],
                onSelectSection: key => setTimeline(key === 'explore'),
                tools: [],
                menuLabel: 'More',
                pageToolsLabel: 'Page',
                search: { title: 'Search', placeholder: '', hint: '', submitLabel: 'Search', closeLabel: 'Close', onSubmit: noop },
            },
        },
        onBack: backToRecommendations,
        onDone: backToRecommendations,
        onOpenItem: setOpened,
        onPlayItem: play,
        entries: {
            hasPanel: false, panelTitle: 'History', listCrumb: 'History', hasQuery: false, hasForm: false,
            menuFor: () => [{ id: 'done', label: 'Mark completed' }],
            onMenuAction: key => setCompleted(key),
        },
        home: timeline ? {
            timelinePanel: {
                title: 'History',
                emptyLabel: 'Empty',
                groups: [{ id: 'today', label: 'Today', rows: items.map(item => ({ item, actions: [] })) }],
                modes: { options: [{ id: 'dramas', label: 'By drama' }, { id: 'episodes', label: 'By episode' }], activeId: mode, select: setMode },
            },
        } : undefined,
    }), [backToRecommendations, items, mode, play, timeline]);
    const collection = useMemo<BravaisLayer>(() => ({
        ...baseLayer,
        key: 'sample:album',
        sessionKey: 'sample:album',
        surface: 'collection',
        items: items.map((item, index) => ({ ...item, key: `collection:${index}`, kind: 'track', title: `Episode ${index + 1}` })),
        seam: {
            title: 'Drama episodes', crumb: 'Drama episodes', meta: '',
            album: { coverUrl, artists: [], kicker: 'Drama', facts: [] },
            collection: { menu: [], moreLabel: 'More', listLabel: 'Tracks' },
        },
        entries: { hasPanel: true, panelTitle: 'Tracks', listCrumb: 'Tracks', hasQuery: false, hasForm: false },
        onBack: backToWall,
        onDone: backToWall,
    }), [backToWall, coverUrl, items]);

    return (
        <div className="fixed inset-0 overflow-hidden bg-black" data-bravais-timeline-probe="" data-plays={plays} data-opened={opened ?? undefined}>
            <Here slot="home" layer={home} />
            {opened && <Here slot="top" layer={collection} />}
            <BravaisStage isInteractive theme={DEFAULT_THEME} isDaylight={false}
                navigation={{ depth: opened ? 1 : 0, origin: opened ? 'home' : null, activeType: opened ? 'album' : null }}
                reportPlayerOcclusion={noop} reportPlayerBackdrop={noop} />
        </div>
    );
};

export default BravaisTimelineProbe;
