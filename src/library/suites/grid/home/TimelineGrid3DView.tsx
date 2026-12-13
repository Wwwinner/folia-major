import React from 'react';
import { useTranslation } from 'react-i18next';
import { CustomSelect } from '../../../../components/shared/CustomSelect';
import type { OnlineProviderId, ProviderTimelineItem, ProviderTimelineOpenTarget } from '../../../../types/onlineMusic';
import { useLibraryHomeTimeline } from '../../../core/home/online/useLibraryHomeTimeline';
import { createOnlineGridViewCollection } from '../../../../components/app/home/gridViewCollectionAdapters';
import type { LibraryCollectionDescriptor } from '../../../core/collection/collection.contract';

// Lightweight Grid suite renderer for `timeline@1` so switching away from Bravais stays functional.

const TimelineGrid3DView: React.FC<{
    providerId: OnlineProviderId;
    hasOnlineTabs: boolean;
    onOpenCollection?: (collection: LibraryCollectionDescriptor) => void;
}> = ({ providerId, hasOnlineTabs, onOpenCollection }) => {
    const { t } = useTranslation();
    const { snapshot, selectMode, openItem, runItemAction } = useLibraryHomeTimeline(providerId, true);

    const handleOpen = (item: ProviderTimelineItem, target?: ProviderTimelineOpenTarget) => {
        if (target && onOpenCollection) {
            onOpenCollection(createOnlineGridViewCollection({
                id: target.id,
                name: target.name || item.title,
                type: target.kind,
                coverUrl: target.coverUrl || item.coverUrl,
                coverVariants: item.coverVariants,
            }, providerId));
            return;
        }
        openItem(item.id);
    };

    return (
        <div className={`flex w-full self-stretch flex-1 min-h-0 flex-col px-6 pb-4 gap-6 ${hasOnlineTabs ? 'pt-14' : 'pt-4'}`}>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
                {snapshot.modes && snapshot.modes.length > 1 && (
                    <div className="inline-flex rounded-lg border border-current/15 p-0.5 gap-1">
                        {snapshot.modes.map((mode) => (
                            <button
                                key={mode.id}
                                type="button"
                                onClick={() => selectMode(mode.id)}
                                className={`rounded-md px-3 py-1 text-xs ${mode.id === snapshot.activeModeId ? 'bg-current/15 font-semibold' : 'opacity-65 hover:opacity-100'}`}
                            >
                                {mode.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {snapshot.buckets.every((bucket) => bucket.items.length === 0) ? (
                <div className="flex flex-1 items-center justify-center opacity-60 text-sm">
                    {snapshot.emptyMessage || t('home.timelineEmpty')}
                </div>
            ) : (
                <div className="flex min-h-0 flex-col gap-6 overflow-y-auto">
                    {snapshot.buckets.map((bucket) => (
                        bucket.items.length > 0 && (
                            <section key={bucket.id} className="flex flex-col gap-3">
                                <h3 className="text-xs font-semibold uppercase tracking-widest opacity-70">
                                    {bucket.label}
                                    {bucket.sublabel ? ` · ${bucket.sublabel}` : ''}
                                </h3>
                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                                    {bucket.items.map((item) => (
                                        <div key={item.id} className="relative aspect-square">
                                            <button
                                                type="button"
                                                onClick={() => handleOpen(item, item.openTarget)}
                                                className="group absolute inset-0 overflow-hidden rounded-xl border border-current/10 text-left"
                                            >
                                                {item.coverUrl && (
                                                    <img src={item.coverUrl} alt="" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105" />
                                                )}
                                                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                                                <div className="absolute inset-x-3 bottom-3">
                                                    <div className="truncate text-sm font-semibold text-white">{item.title}</div>
                                                    {item.subtitle && <div className="truncate text-xs text-white/75">{item.subtitle}</div>}
                                                </div>
                                                {(item.progress !== undefined || item.completed) && (
                                                    <div className="absolute inset-x-0 bottom-0 h-1 bg-white/15">
                                                        <div
                                                            className={`h-full ${item.completed ? 'bg-emerald-400' : 'bg-blue-400'}`}
                                                            style={{ width: `${item.completed ? 100 : Math.round((item.progress ?? 0) * 100)}%` }}
                                                        />
                                                    </div>
                                                )}
                                            </button>
                                            {item.actions && item.actions.length > 0 && (
                                                <div className="absolute right-2 top-2">
                                                    <CustomSelect
                                                        compact
                                                        value=""
                                                        ariaLabel={`${item.title} · ${t('libraryBravaisCollection.more')}`}
                                                        placeholder={t('libraryBravaisCollection.more')}
                                                        options={item.actions.map(action => ({ value: action.id, label: action.label }))}
                                                        onChange={actionId => runItemAction(item.id, actionId)}
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )
                    ))}
                </div>
            )}
        </div>
    );
};

export default TimelineGrid3DView;
