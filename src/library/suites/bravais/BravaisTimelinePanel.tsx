import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type FC } from 'react';
import { ChevronLeft, FoldHorizontal, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import type { BravaisHomeTimelinePanel, BravaisTimelineSelection } from './bravaisHomeModels';
import type { BravaisLayer } from './bravaisLayer';
import type { BravaisTimelineGroup } from './bravaisTimelineProjection';
import type { BravaisPanelActions } from './BravaisListPanel';
import BravaisSeamCrumbs from './BravaisSeamCrumbs';
import BravaisSeamFilterField from './BravaisSeamFilterField';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { cancelBravaisTimelineLocate, scheduleBravaisTimelineLocate, setBravaisLinkedKey, useBravaisUiStore } from './bravaisUiStore';
import './bravaisTimeline.css';

// The home timeline is a native tilted seam panel linked to the wall by the projected item keys.

const THUMB_COVER_PX = 160;

const escapeSelector = (value: string) => (
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(value)
        : value.replace(/["\\]/g, '\\$&')
);

const fallbackThumbBackground = (key: string) => {
    let sum = 0;
    for (let index = 0; index < key.length; index += 1) sum += key.charCodeAt(index);
    const hue = sum % 360;
    return `linear-gradient(145deg, hsl(${hue} 45% 42%), hsl(${(hue + 48) % 360} 42% 16%))`;
};

const TimelineModeSwitch: FC<{ label: string; selection: BravaisTimelineSelection }> = ({ label, selection }) => {
    const { options, activeId, select } = selection;
    if (!options || options.length < 2) return null;
    return (
        <div className="bravais-seam-daily-modes bravais-timeline-mode-switch" role="group" aria-label={label}>
            {options.map(option => (
                <button key={option.id} type="button" className={`bravais-seam-daily-mode${option.id === activeId ? ' is-active' : ''}`}
                    aria-pressed={option.id === activeId} onClick={() => {
                        cancelBravaisTimelineLocate();
                        select(option.id);
                    }}>
                    {option.label}
                </button>
            ))}
        </div>
    );
};

const TimelineRow = memo(function TimelineRow({ row, linked, selected, playLabel, locate, play, open }: {
    row: BravaisTimelineGroup['rows'][number];
    linked: boolean;
    selected: boolean;
    playLabel: string;
    locate: (key: string, clickCount: number) => void;
    play: (key: string) => void;
    open: (key: string, track: boolean) => void;
}) {
    const { item } = row;
    const rawCover = item.coverVariants?.portrait || item.coverUrl || item.albumCoverUrl || item.coverVariants?.square;
    const thumbUrl = rawCover ? getSizedCoverUrl(rawCover, THUMB_COVER_PX) : '';
    const thumbStyle = {
        backgroundImage: thumbUrl ? `url("${thumbUrl}")` : fallbackThumbBackground(item.key),
    };
    return (
        <li className={`bravais-timeline-row${linked ? ' is-linked' : ''}${selected ? ' is-selected' : ''}${item.completed ? ' is-completed' : ''}`}
            data-bravais-timeline-row={item.key}
            onMouseEnter={() => setBravaisLinkedKey(item.key)} onMouseLeave={() => setBravaisLinkedKey(null)}
            onFocus={() => setBravaisLinkedKey(item.key)} onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setBravaisLinkedKey(null);
            }}>
            <button type="button" className="bravais-timeline-thumb-play" data-bravais-timeline-play={item.key}
                aria-label={`${playLabel} · ${item.title}`} title={playLabel}
                onClick={() => play(item.key)}>
                <span className="bravais-timeline-thumb" style={thumbStyle} aria-hidden />
                <span className="bravais-timeline-thumb-scrim" aria-hidden>
                    <Play fill="currentColor" aria-hidden />
                </span>
            </button>
            <button type="button" className="bravais-timeline-entry" title={item.title} aria-current={selected || undefined}
                onClick={event => locate(item.key, event.detail)} onDoubleClick={() => open(item.key, item.kind === 'track')}>
                <span className="bravais-list-text bravais-timeline-body">
                    <span className="bravais-timeline-copy">
                        <strong className="bravais-timeline-title">{item.title}</strong>
                        {item.subtitle && <small className="bravais-timeline-sub">{item.subtitle}</small>}
                    </span>
                    {item.progress !== undefined && (
                        <span className="bravais-timeline-meter">
                            {row.progressStart && <span className="bravais-timeline-clock">{row.progressStart}</span>}
                            <span className={`bravais-timeline-progress${item.completed ? ' is-completed' : ''}${item.progress > 0 ? ' has-progress' : ''}`} aria-hidden>
                                <i style={{ width: `${item.progress * 100}%` }} />
                            </span>
                            {row.progressEnd && (
                                <span className={`bravais-timeline-clock${item.completed ? ' is-completed' : ''}`}>
                                    {row.progressEnd}
                                </span>
                            )}
                        </span>
                    )}
                </span>
            </button>
        </li>
    );
});

const BravaisTimelinePanel: FC<{
    layer: BravaisLayer;
    panel: BravaisHomeTimelinePanel;
    actions: BravaisPanelActions;
    selectedKey?: string;
    currentLayerKey?: () => string | null;
}> = ({ layer, panel, actions, selectedKey, currentLayerKey }) => {
    const { t } = useTranslation();
    const listRef = useRef<HTMLDivElement>(null);
    const backButtonRef = useRef<HTMLButtonElement>(null);
    const focusedRowRef = useRef<{ key: string; index: number } | null>(null);
    const reduced = useBravaisReducedTransitions();
    const linkedKey = useBravaisUiStore(state => state.linkedKey);

    const rowKeys = useMemo(
        () => panel.groups.flatMap(group => group.rows.map(row => row.item.key)),
        [panel.groups],
    );
    const rowOrderKey = rowKeys.join('\u0000');
    const groupLayoutKey = JSON.stringify(panel.groups.map(group => [group.id, group.rows.length]));

    const locate = useCallback((key: string, clickCount: number) => {
        cancelBravaisTimelineLocate();
        if (clickCount === 0) {
            actions.locate(key);
            return;
        }
        // Moving the seam on the first click could put the row outside the second click's hit area.
        if (clickCount === 1) scheduleBravaisTimelineLocate(() => {
            if (currentLayerKey && currentLayerKey() !== layer.key) return;
            if (listRef.current?.querySelector(`[data-bravais-timeline-row="${escapeSelector(key)}"]`)) actions.locate(key);
        });
    }, [actions, currentLayerKey, layer.key]);
    const play = useCallback((key: string) => {
        cancelBravaisTimelineLocate();
        actions.play(key);
    }, [actions]);
    const open = useCallback((key: string, track: boolean) => {
        cancelBravaisTimelineLocate();
        if (track) {
            actions.play(key);
            return;
        }
        actions.open(key);
    }, [actions]);
    useLayoutEffect(() => () => {
        cancelBravaisTimelineLocate();
    }, [layer.key, panel.modes.activeId, rowOrderKey]);

    useLayoutEffect(() => {
        const visibleKeys = new Set(rowKeys);
        const currentLinked = useBravaisUiStore.getState().linkedKey;
        if (currentLinked !== null && !visibleKeys.has(currentLinked)) {
            setBravaisLinkedKey(null);
        }

        const prevFocused = focusedRowRef.current;
        if (!prevFocused) return;
        if (visibleKeys.has(prevFocused.key)) {
            prevFocused.index = rowKeys.indexOf(prevFocused.key);
            return;
        }
        const focusDropped = !document.activeElement || document.activeElement === document.body;
        if (!focusDropped) {
            focusedRowRef.current = null;
            return;
        }
        if (rowKeys.length > 0) {
            const nextIndex = Math.min(prevFocused.index, rowKeys.length - 1);
            const nextKey = rowKeys[nextIndex];
            const nextEl = listRef.current?.querySelector<HTMLElement>(
                `[data-bravais-timeline-row="${escapeSelector(nextKey)}"] .bravais-timeline-entry`,
            );
            if (nextEl) {
                focusedRowRef.current = { key: nextKey, index: nextIndex };
                nextEl.focus({ preventScroll: true });
                return;
            }
        }
        focusedRowRef.current = null;
        backButtonRef.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rowOrderKey captures every ordered rowKeys change.
    }, [rowOrderKey]);

    useEffect(() => {
        if (!selectedKey) return;
        const row = listRef.current?.querySelector(`[data-bravais-timeline-row="${escapeSelector(selectedKey)}"]`);
        row?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced ? 'instant' : 'smooth' });
    }, [rowOrderKey, groupLayoutKey, reduced, selectedKey]);
    useEffect(() => () => setBravaisLinkedKey(null), []);

    const handleBack = () => {
        cancelBravaisTimelineLocate();
        (layer.onDone ?? actions.close)();
    };
    const handleFold = () => {
        cancelBravaisTimelineLocate();
        actions.fold();
    };
    return (
        <div className="bravais-seam-panel bravais-timeline-panel" data-bravais-timeline-panel={layer.key}>
            <div className="bravais-seam-crumbs">
                <button ref={backButtonRef} type="button" className="bravais-seam-back" data-bravais-seam-action="close-timeline" onClick={handleBack}
                    aria-label={t('libraryBravais.seamBack')} title={t('libraryBravais.seamBack')}>
                    <ChevronLeft aria-hidden />
                </button>
                <BravaisSeamCrumbs layer={layer} panelLabel={panel.title} onClosePanel={handleBack} />
                <button type="button" className="bravais-seam-icon" data-bravais-seam-action="hide" onClick={handleFold}
                    aria-label={t('libraryBravais.seamFold')} title={t('libraryBravais.seamFold')}>
                    <FoldHorizontal aria-hidden />
                </button>
            </div>
            {layer.seam.filter && <BravaisSeamFilterField filter={layer.seam.filter} variant="panel" />}
            <div className="bravais-timeline-head">
                <h2 className="bravais-panel-title" data-bravais-seam-title>{panel.title}</h2>
                <TimelineModeSwitch label={t('home.timelineMode')} selection={panel.modes} />
            </div>
            <div
                ref={listRef}
                className="bravais-panel-list bravais-timeline-list"
                onFocusCapture={event => {
                    const row = event.target.closest<HTMLElement>('[data-bravais-timeline-row]');
                    const key = row?.dataset.bravaisTimelineRow;
                    if (key) {
                        const index = rowKeys.indexOf(key);
                        if (index >= 0) focusedRowRef.current = { key, index };
                    }
                }}
                onBlurCapture={event => {
                    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
                        focusedRowRef.current = null;
                    }
                }}
                onFocus={event => {
                    const row = event.target.closest('[data-bravais-timeline-row]');
                    if (event.target.matches(':focus-visible')) row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                }}
            >
                {panel.groups.length > 0 ? (
                    <div className="bravais-timeline-groups">
                        {panel.groups.map((group, groupIndex) => (
                            <section key={group.id} data-bravais-timeline-group={group.id} data-first={groupIndex === 0 || undefined}>
                                <h3>
                                    <span className="bravais-timeline-group-label">{group.label}</span>
                                    {group.sublabel && <span className="bravais-timeline-group-sub">{group.sublabel}</span>}
                                    <span className="bravais-timeline-group-rule" aria-hidden />
                                </h3>
                                <ul>
                                    {group.rows.map(row => (
                                        <TimelineRow key={row.item.key} row={row} linked={row.item.key === linkedKey} selected={row.item.key === selectedKey}
                                            playLabel={t('libraryBravais.playNow')} locate={locate} play={play} open={open} />
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                ) : <p className="bravais-form-message" role="status">{panel.emptyLabel}</p>}
            </div>
        </div>
    );
};

export default BravaisTimelinePanel;
