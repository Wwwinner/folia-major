import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import type { OnlineProviderId, ProviderTimelineSnapshot } from '../../../../types/onlineMusic';
import { accountStorePort } from '../../account/providerAccountDeps.service';
import { readOnlineProviderTimeline } from './onlineHomeProvider.service';

// Library core binding for `timeline@1`: subscribes to the active online provider's timeline
// snapshot and forwards lifecycle/interaction callbacks through omni without exposing core services to suites.

const EMPTY_SNAPSHOT: ProviderTimelineSnapshot = Object.freeze({ buckets: [] });
const NOOP_SUBSCRIBE = () => () => {};
const subscribeProviders = (listener: () => void) => accountStorePort.subscribe(listener);

export interface LibraryHomeTimelineBinding {
    snapshot: ProviderTimelineSnapshot;
    selectMode: (modeId: string) => void;
    openItem: (itemId: string) => void;
    runItemAction: (itemId: string, actionId: string) => void;
}

export const useLibraryHomeTimeline = (providerId: OnlineProviderId, enabled: boolean): LibraryHomeTimelineBinding => {
    const readProvider = () => enabled ? readOnlineProviderTimeline(providerId) : null;
    const provider = useSyncExternalStore(subscribeProviders, readProvider, readProvider);

    useEffect(() => {
        if (!provider) return undefined;
        provider.onActivate?.();
        return () => {
            provider.onDeactivate?.();
        };
    }, [provider]);

    const subscribe = useCallback(
        (listener: () => void) => (provider ? provider.subscribe(listener) : NOOP_SUBSCRIBE()),
        [provider],
    );
    const getSnapshot = useCallback(
        () => (provider ? provider.getSnapshot() : EMPTY_SNAPSHOT),
        [provider],
    );
    const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

    const providerRef = useRef(provider);
    providerRef.current = provider;

    const selectMode = useCallback((modeId: string) => {
        providerRef.current?.onSelectMode?.(modeId);
    }, []);
    const openItem = useCallback((itemId: string) => {
        void Promise.resolve(providerRef.current?.onOpenItem?.(itemId)).catch((error: unknown) => {
            console.warn('[Timeline] Failed to open item', error);
        });
    }, []);
    const runItemAction = useCallback((itemId: string, actionId: string) => {
        void Promise.resolve(providerRef.current?.onItemAction?.(itemId, actionId)).catch((error: unknown) => {
            console.warn('[Timeline] Failed to run item action', error);
        });
    }, []);

    return { snapshot, selectMode, openItem, runItemAction };
};
