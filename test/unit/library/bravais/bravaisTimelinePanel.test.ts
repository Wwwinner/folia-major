// @vitest-environment jsdom
import React, { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BravaisHomeTimelinePanel } from '@/library/suites/bravais/bravaisHomeModels';
import type { BravaisItem, BravaisLayer } from '@/library/suites/bravais/bravaisLayer';
import type { BravaisPanelActions } from '@/library/suites/bravais/BravaisListPanel';
import BravaisTimelinePanel from '@/library/suites/bravais/BravaisTimelinePanel';
import BravaisTile from '@/library/suites/bravais/BravaisTile';
import { resolveTimelineBack } from '@/library/suites/bravais/BravaisHomeTimeline';
import BravaisSeamContent from '@/library/suites/bravais/BravaisSeamContent';
import { resolveSeamTarget } from '@/library/suites/bravais/bravaisSeamTarget';
import { setBravaisLinkedKey, setBravaisWallHoverKey, useBravaisUiStore } from '@/library/suites/bravais/bravaisUiStore';
import { createBravaisDisplay } from '@/library/suites/bravais/bravaisDisplay';
import { BRAVAIS_BLOCK_SHAPE } from '@/library/suites/bravais/bravaisWallShape';
import { useBravaisFocus } from '@/library/suites/bravais/useBravaisFocus';
import { useBravaisFrame } from '@/library/suites/bravais/useBravaisFrame';
import { useBravaisInteractions } from '@/library/suites/bravais/useBravaisInteractions';

// Component regression tests for timeline focus restoration and selection-driven scrolling.

const makeItem = (key: string, title: string): BravaisItem => ({
    key,
    kind: 'album',
    title,
    subtitle: 'Episode 1',
    badge: '1h · 2',
    progress: 0.4,
});

const makeLayer = (items: BravaisItem[]): BravaisLayer => ({
    key: 'home:timeline:test',
    sessionKey: 'home',
    surface: 'home',
    mode: 'infinite',
    items,
    seam: { title: 'Library', crumb: 'Library', meta: 'Source' },
    isInteractive: true,
    focusedEntryKey: null,
    nowPlayingKey: null,
    queuedKeys: new Set(),
    onOpenItem: vi.fn(),
    onPlayItem: vi.fn(),
});

const makeActions = (): BravaisPanelActions => ({
    close: vi.fn(),
    locate: vi.fn(),
    play: vi.fn(),
    open: vi.fn(),
    fold: vi.fn(),
});

const makePanel = (
    groups: BravaisHomeTimelinePanel['groups'],
): BravaisHomeTimelinePanel => ({
    title: 'History',
    emptyLabel: 'Empty',
    groups,
    modes: { options: [], activeId: undefined, select: vi.fn() },
});

const noop = () => {};
const getShape = () => BRAVAIS_BLOCK_SHAPE;

const TimelineHarness = ({ layer, panel, actions }: { layer: BravaisLayer; panel: BravaisHomeTimelinePanel; actions: BravaisPanelActions }) => {
    const rootRef = useRef<HTMLDivElement>(null);
    const fieldRef = useRef<HTMLDivElement>(null);
    const seamRef = useRef<HTMLDivElement>(null);
    const tabRef = useRef<HTMLButtonElement>(null);
    const displayRef = useRef(createBravaisDisplay(layer, null));
    const { stateRef: frameRef } = useBravaisFrame({
        left: useRef(null), right: useRef(null), seam: seamRef, seamTrack: useRef(null), seamContent: useRef(null), tab: tabRef, hint: useRef(null),
    });
    const focus = useBravaisFocus({ frameRef, tweenTo: noop, getBottomInset: () => 20, onFocusEntry: noop, getShape, setAnchor: noop });
    const interactions = useBravaisInteractions({
        displayRef, focus, slotsRef: useRef([]), frameRef, tweenTo: noop, rootRef, fieldRef, seamRef, seamTabRef: tabRef,
        playbackRef: useRef({}), togglesCurrent: false, hasEnter: false,
    });
    return React.createElement('div', { ref: rootRef },
        React.createElement('button', { 'data-cancel': 'escape', onClick: () => interactions.handleAction({ type: 'escape' }, null) }),
        React.createElement('button', { 'data-cancel': 'blank', onClick: interactions.dismissFocusCard }),
        React.createElement('button', { 'data-cancel': 'wall', onClick: () => interactions.handlers.activate('0,0,1') }),
        layer.entries && React.createElement(BravaisTile, {
            item: layer.items[0], slotKey: '0,0,1', kind: 'content', rect: { x: 0, y: 0, width: 300, height: 300 },
            handlers: interactions.handlers, seeThrough: false, step: undefined, nowPlayingKey: null, expanded: true,
            timeline: true, keyboardFocused: false, queued: false, pixelScale: 1, reducedMotion: true, didDragRef: { current: false },
        }),
        React.createElement(BravaisTimelinePanel, { layer, panel, actions }),
    );
};

describe('BravaisTimelinePanel', () => {
    let container: HTMLDivElement;
    let root: Root;
    let scrollIntoView: ReturnType<typeof vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>>;

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        scrollIntoView = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
        HTMLElement.prototype.scrollIntoView = scrollIntoView;
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        setBravaisLinkedKey(null);
        setBravaisWallHoverKey(null);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
        setBravaisLinkedKey(null);
        setBravaisWallHoverKey(null);
        vi.useRealTimers();
    });

    it('prefers another online section, then an enabled group, and never targets a hidden page', () => {
        const active = { key: 'online', label: 'Source', active: true, disabled: false };
        const local = { key: 'local', label: 'Local', active: false, disabled: false };
        const chrome = {
            tabs: [active, { ...local, key: 'offline', disabled: true }, local],
            onSelectTab: vi.fn(), onSelectOnlineSection: vi.fn(),
        };
        const explore = { ...active, key: 'explore' };
        resolveTimelineBack({ ...chrome, onlineSections: [explore, { ...local, key: 'playlist' }] })?.();
        expect(chrome.onSelectOnlineSection).toHaveBeenCalledExactlyOnceWith('playlist');
        resolveTimelineBack({ ...chrome, onlineSections: undefined })?.();
        expect(chrome.onSelectTab).toHaveBeenCalledExactlyOnceWith('local');
        expect(resolveTimelineBack({ ...chrome, tabs: [active], onlineSections: [explore, { ...local, disabled: true }] })).toBeUndefined();
    });

    it('runs album actions from the expanded timeline tile without opening the album', () => {
        const item = makeItem('timeline:show:1', 'Show');
        const panel = makePanel([]);
        const onMenuAction = vi.fn();
        const menu = ['mark-completed', 'reset-progress', 'remove-album'].map(id => ({ id, label: id }));
        const layer: BravaisLayer = {
            ...makeLayer([item]), home: { timelinePanel: panel },
            entries: {
                hasPanel: false, hasForm: false, hasQuery: false, panelTitle: '', listCrumb: '',
                menuFor: () => menu, onMenuAction,
            },
        };
        act(() => root.render(React.createElement(TimelineHarness, { layer, panel, actions: makeActions() })));
        const click = (id: string) => act(() => container.querySelector<HTMLButtonElement>(`[data-bravais-action="${id}"]`)?.click());
        for (const entry of menu) {
            click('more');
            click(entry.id);
            expect(onMenuAction).toHaveBeenLastCalledWith(item.key, entry.id);
            expect(container.querySelector('[role="menu"]')).toBeNull();
        }
        expect(layer.onOpenItem).not.toHaveBeenCalled();
    });

    it('opens a source timeline from the wide contents page and returns through the library crumb', () => {
        const home = makeLayer([]);
        const panel = { ...makePanel([]), title: '听剧' };
        const actions = { setLevel: noop, panel: makeActions() };
        const render = (timelineOpen: boolean) => {
            const { variant } = resolveSeamTarget({ surface: 'home', level: 'full', viewportWidth: 1100, timelineOpen });
            const layer = timelineOpen ? { ...home, home: { timelinePanel: panel }, onDone: () => render(false) } : home;
            root.render(React.createElement(BravaisSeamContent, { variant, layer, depth: 0, actions }));
        };
        home.seam.home = {
            sections: [
                { key: 'radio', label: 'Radio', active: true },
                { key: 'explore', label: panel.title, icon: 'history', active: false },
            ],
            onSelectSection: key => render(key === 'explore'),
            tools: [],
            menuLabel: 'More',
            pageToolsLabel: 'Page',
            search: { title: 'Search', placeholder: '', hint: '', submitLabel: 'Search', closeLabel: 'Close', onSubmit: noop },
        };
        act(() => render(false));
        const entry = '[data-bravais-home-wide] [data-bravais-section="explore"]';
        expect(container.querySelector(entry + ' .lucide-history')).not.toBeNull();
        act(() => container.querySelector<HTMLButtonElement>(entry)?.click());
        expect(container.querySelector('[data-bravais-crumbs]')?.textContent).toBe('Library›听剧');
        act(() => container.querySelector<HTMLButtonElement>('[data-bravais-crumb="current"]')?.click());
        expect(container.querySelector(entry)).not.toBeNull();
    });

    it('clears stale linkedKey and restores keyboard focus when the focused row disappears', () => {
        const first = makeItem('timeline:show:1', 'First show');
        const second = makeItem('timeline:show:2', 'Second show');
        const actions = makeActions();

        const renderWithItems = (items: BravaisItem[]) => {
            const groups = items.length > 0
                ? [{ id: 'today', label: 'Today', rows: items.map(item => ({ item, actions: [{ id: 'done', label: 'Done' }] })) }]
                : [];
            act(() => {
                root.render(React.createElement(BravaisTimelinePanel, {
                    layer: makeLayer(items),
                    panel: makePanel(groups),
                    actions,
                }));
            });
        };

        renderWithItems([first, second]);

        const firstPlay = container.querySelector<HTMLButtonElement>('[data-bravais-timeline-row="timeline:show:1"] [data-bravais-timeline-play="timeline:show:1"]');
        expect(firstPlay).not.toBeNull();
        act(() => {
            firstPlay?.focus();
        });
        expect(useBravaisUiStore.getState().linkedKey).toBe('timeline:show:1');

        // Removing the focused row must not leave stale linkedKey or drop focus to document.body.
        renderWithItems([second]);
        const secondEntry = container.querySelector<HTMLButtonElement>('[data-bravais-timeline-row="timeline:show:2"] .bravais-timeline-entry');
        expect(document.activeElement).toBe(secondEntry);
        expect(useBravaisUiStore.getState().linkedKey).toBe('timeline:show:2');

        // Removing the final row clears linkedKey and falls back to the panel back button.
        renderWithItems([]);
        const backButton = container.querySelector<HTMLButtonElement>('[data-bravais-seam-action="close-timeline"]');
        expect(document.activeElement).toBe(backButton);
        expect(useBravaisUiStore.getState().linkedKey).toBeNull();
    });

    it('ignores wall hover and keeps selection separate from a linked row', () => {
        const first = makeItem('timeline:show:1', 'First show');
        const second = makeItem('timeline:show:2', 'Second show');
        const actions = makeActions();

        const renderGroups = (groups: BravaisHomeTimelinePanel['groups'], selectedKey?: string) => {
            act(() => {
                root.render(React.createElement(BravaisTimelinePanel, {
                    layer: makeLayer([first, second]),
                    panel: makePanel(groups),
                    actions,
                    selectedKey,
                }));
            });
        };

        const groups = [
            { id: 'today', label: 'Today', rows: [{ item: first, actions: [] }] },
            { id: 'week', label: 'Week', rows: [{ item: second, actions: [] }] },
        ];
        renderGroups(groups);

        act(() => {
            setBravaisWallHoverKey('timeline:show:2');
        });
        expect(scrollIntoView).not.toHaveBeenCalled();
        expect(container.querySelector('.is-selected')).toBeNull();

        renderGroups(groups, second.key);
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(container.querySelector('.is-selected .bravais-timeline-entry')?.getAttribute('aria-current')).toBe('true');
        act(() => setBravaisLinkedKey(first.key));
        expect(container.querySelector('.is-linked')?.getAttribute('data-bravais-timeline-row')).toBe(first.key);
        expect(container.querySelector('.is-selected')?.getAttribute('data-bravais-timeline-row')).toBe(second.key);
        expect(scrollIntoView).toHaveBeenCalledTimes(1);

        renderGroups([...groups].reverse(), second.key);
        expect(scrollIntoView).toHaveBeenCalledTimes(2);
        renderGroups([{ ...groups[0], rows: [...groups[1].rows, ...groups[0].rows] }], second.key);
        expect(scrollIntoView).toHaveBeenCalledTimes(3);
        renderGroups(groups);
        expect(container.querySelector('.is-selected')).toBeNull();
        expect(container.querySelector('.is-linked')?.getAttribute('data-bravais-timeline-row')).toBe(first.key);
        expect(scrollIntoView).toHaveBeenCalledTimes(3);
    });

    it.each([
        { name: 'Escape', selector: '[data-cancel="escape"]' },
        { name: 'blank wall', selector: '[data-cancel="blank"]' },
        { name: 'another tile', selector: '[data-cancel="wall"]' },
        { name: 'mode switch', selector: '.bravais-timeline-mode-switch button:last-child' },
    ])('cancels a pending pointer locate on $name', ({ selector }) => {
        vi.useFakeTimers();
        const items = [makeItem('first', 'First show'), makeItem('second', 'Second show')];
        const panel = {
            ...makePanel([{ id: 'today', label: 'Today', rows: items.map(item => ({ item, actions: [] })) }]),
            modes: { options: [{ id: 'dramas', label: 'Dramas' }, { id: 'episodes', label: 'Episodes' }], activeId: 'dramas', select: vi.fn() },
        };
        const layer = { ...makeLayer(items), home: { timelinePanel: panel }, onBack: vi.fn() };
        const actions = makeActions();
        act(() => root.render(React.createElement(TimelineHarness, { layer, panel, actions })));
        const locate = () => container.querySelector('button.bravais-timeline-entry')?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

        act(() => {
            locate();
            vi.advanceTimersByTime(100);
            container.querySelector<HTMLButtonElement>(selector)?.click();
            vi.advanceTimersByTime(250);
        });
        expect(actions.locate).not.toHaveBeenCalled();
        expect(layer.onBack).not.toHaveBeenCalled();

        act(() => {
            locate();
            vi.advanceTimersByTime(250);
        });
        expect(actions.locate).toHaveBeenCalledExactlyOnceWith('first');

        // Clicking the portrait cover plays directly without triggering locate.
        const playButton = container.querySelector<HTMLButtonElement>('[data-bravais-timeline-play="first"]');
        expect(playButton).not.toBeNull();
        act(() => {
            playButton?.click();
        });
        expect(actions.play).toHaveBeenCalledExactlyOnceWith('first');
    });

    it('renders the native seam filter field when provided on the layer', () => {
        const setQuery = vi.fn();
        const item = makeItem('timeline:show:1', 'First show');
        const layer: BravaisLayer = {
            ...makeLayer([item]),
            seam: {
                title: 'Library',
                crumb: 'History',
                meta: 'Source',
                filter: {
                    query: '',
                    placeholder: 'Filter this page',
                    matchLabel: '1 / 1',
                    clearLabel: 'Clear filter',
                    setQuery,
                },
            },
        };
        const panel = makePanel([{ id: 'today', label: 'Today', rows: [{ item, actions: [] }] }]);
        act(() => {
            root.render(React.createElement(BravaisTimelinePanel, { layer, panel, actions: makeActions() }));
        });

        const input = container.querySelector<HTMLInputElement>('[data-bravais-filter-input]');
        expect(input).not.toBeNull();
        expect(input?.placeholder).toBe('Filter this page');
    });
});
