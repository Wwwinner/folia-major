import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { createOnlineGridViewCollection } from '../../../components/app/home/gridViewCollectionAdapters';
import type { ProviderTimelineItem, ProviderTimelineOpenTarget } from '../../../types/onlineMusic';
import type { LibraryAccountController } from '../../core/account/account.contract';
import type { LibraryCollectionDescriptor } from '../../core/collection/collection.contract';
import type { LibraryHomeOnlineSource } from '../../core/home/homeModel.contract';
import { useLibraryHomeTimeline } from '../../core/home/online/useLibraryHomeTimeline';
import { availableLocalTabLabel, onlineWallHint } from './bravaisEmptyWallHint';
import type { BravaisHomeTool } from './bravaisHomeModels';
import type { BravaisLayer, BravaisSeamModel } from './bravaisLayer';
import type { BravaisSeamFilter } from './bravaisSeamModels';
import { projectBravaisTimeline } from './bravaisTimelineProjection';
import { useBravaisHomeAccount } from './useBravaisHomeAccount';
import type { BravaisHomeChrome } from './useBravaisHomeChrome';
import { useBravaisLayerRegistration } from './useBravaisLayerRegistration';
import { useBravaisSeamFilter } from './useBravaisSeamFilter';

// Binds a source's listening history to the native Bravais wall and its default-open tilted timeline strip.

const NO_KEYS: ReadonlySet<string> = new Set();

export const resolveTimelineBack = (chrome: Pick<BravaisHomeChrome, 'onlineSections' | 'tabs' | 'onSelectOnlineSection' | 'onSelectTab'>) => {
    const section = chrome.onlineSections?.find(candidate => candidate.key !== 'explore' && !candidate.disabled);
    if (section) return () => chrome.onSelectOnlineSection(section.key);
    const tab = chrome.tabs.find(candidate => !candidate.active && !candidate.disabled);
    return tab ? () => chrome.onSelectTab(tab.key) : undefined;
};

const BravaisHomeTimeline: FC<{
    chrome: BravaisHomeChrome;
    online: LibraryHomeOnlineSource;
    account: LibraryAccountController;
    isInteractive: boolean;
    onOpenGridView: (collection: LibraryCollectionDescriptor) => void;
}> = ({ chrome, online, account: accountController, isInteractive, onOpenGridView }) => {
    const { t } = useTranslation();
    const { providerId, providerLabel, timelineLabel, accountView, needsRelogin } = online;
    const enabled = Boolean(online.canUseTimeline && (accountView === 'authenticated' || online.canUsePublicTimeline));
    const layerKey = `home:timeline:${providerId}`;
    const { snapshot, openItem, runItemAction, selectMode } = useLibraryHomeTimeline(providerId, enabled);
    const [query, setQuery] = useState('');
    const queryRef = useRef(query);
    queryRef.current = query;
    useEffect(() => {
        setQuery('');
    }, [providerId]);
    const queryPort = useMemo(() => ({
        getQuery: () => queryRef.current,
        setQuery,
    }), []);
    const effectiveQuery = useBravaisSeamFilter({
        port: queryPort,
        query,
        isActive: isInteractive && enabled,
    });
    const filterKey = effectiveQuery.trim();
    const clearQuery = useCallback(() => setQuery(''), []);
    const account = useBravaisHomeAccount(accountController, online);
    const title = timelineLabel || t('home.timeline');
    const loading = Boolean(snapshot.loading) || (!enabled && accountView === 'resolving');
    const expired = !enabled && needsRelogin;
    const emptyLabel = filterKey ? t('libraryBravaisHome.noMatch') : (snapshot.emptyMessage || t('home.timelineEmpty'));
    const status = loading ? t('home.loadingLibrary') : expired ? t('status.loginExpired') : emptyLabel;
    const localTab = availableLocalTabLabel(chrome.tabs);

    const returnToOnlineHome = useMemo(() => resolveTimelineBack(chrome), [chrome]);

    const openTarget = useCallback((target: ProviderTimelineOpenTarget, item: ProviderTimelineItem) => {
        onOpenGridView(createOnlineGridViewCollection({
            id: target.id,
            name: target.name || item.title,
            type: target.kind,
            coverUrl: target.coverUrl || item.coverUrl,
            coverVariants: item.coverVariants,
        }, providerId));
    }, [onOpenGridView, providerId]);
    const projection = useMemo(() => projectBravaisTimeline(snapshot.buckets, {
        openTarget,
        openItem,
        runItemAction,
    }, effectiveQuery), [effectiveQuery, openItem, openTarget, runItemAction, snapshot.buckets]);

    const filter = useMemo<BravaisSeamFilter | undefined>(() => (enabled ? {
        query,
        placeholder: t('libraryBravais.filterPlaceholder'),
        matchLabel: t('libraryBravaisCollection.matchCount', { matches: projection.items.length, total: projection.totalCount }),
        clearLabel: t('libraryBravaisCollection.clearFilter'),
        setQuery,
    } : undefined), [enabled, projection.items.length, projection.totalCount, query, t]);

    const tools = useMemo<BravaisHomeTool[]>(() => [
        chrome.searchTool,
        ...chrome.appTools,
    ], [chrome.appTools, chrome.searchTool]);

    const seam = useMemo<BravaisSeamModel>(() => ({
        title: chrome.title,
        crumb: title,
        meta: providerLabel,
        status: loading || expired ? status : undefined,
        filter,
        tabs: chrome.tabs,
        onSelectTab: chrome.onSelectTab,
        home: {
            sections: chrome.onlineSections,
            onSelectSection: chrome.onSelectOnlineSection,
            tools,
            menuLabel: t('libraryBravaisHome.more'),
            pageToolsLabel: t('libraryBravaisHome.pageTools'),
            scan: chrome.scan,
            search: chrome.search,
            account,
        },
    }), [account, chrome, expired, filter, loading, providerLabel, status, t, title, tools]);

    const { activeModeId, modes } = snapshot;
    const home = useMemo(() => ({
        cycleTab: chrome.cycleTab,
        timelinePanel: enabled ? {
            title,
            groups: projection.groups,
            emptyLabel: status,
            modes: { options: modes, activeId: activeModeId, select: selectMode },
        } : undefined,
    }), [activeModeId, chrome.cycleTab, enabled, modes, projection.groups, selectMode, status, title]);
    const wall = useMemo(() => {
        if (loading) return { filterKey, planCount: projection.totalCount, loading: projection.items.length === 0 };
        const hint = enabled ? { title: emptyLabel } : onlineWallHint({ accountView, needsRelogin, providerLabel }, localTab, t);
        return { filterKey, planCount: projection.totalCount, hint };
    }, [accountView, emptyLabel, enabled, filterKey, loading, localTab, needsRelogin, projection.items.length, projection.totalCount, providerLabel, t]);
    const layer = useMemo<BravaisLayer>(() => ({
        key: layerKey,
        sessionKey: 'home',
        surface: 'home',
        mode: filterKey ? 'finite' : 'infinite',
        items: projection.items,
        seam,
        isInteractive,
        focusedEntryKey: null,
        nowPlayingKey: null,
        queuedKeys: NO_KEYS,
        onDone: enabled ? returnToOnlineHome : undefined,
        onBack: enabled ? returnToOnlineHome : undefined,
        onOpenItem: projection.onOpenItem,
        onPlayItem: projection.onPlayItem,
        entries: {
            hasPanel: false,
            panelTitle: title,
            listCrumb: title,
            hasQuery: Boolean(query),
            clearQuery,
            hasForm: false,
            menuFor: projection.menuFor,
            onMenuAction: projection.onMenuAction,
        },
        home,
        wall,
    }), [clearQuery, enabled, filterKey, home, isInteractive, layerKey, projection, query, returnToOnlineHome, seam, title, wall]);

    useBravaisLayerRegistration('home', layer);
    return null;
};

export default BravaisHomeTimeline;
