// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useLibraryHomeTimeline } from '@/library/core/home/online/useLibraryHomeTimeline';
import { buildFoliumSourceProvider, readFoliumSourceParts } from '@/mods/folium/registries/sources';
import { createFoliumSourceTextBook } from '@/mods/folium/registries/sourceText';
import { registerOnlineMusicProvider, unregisterOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';

// A source can replace its timeline while the same home tab remains selected.
it('rebinds on same-id replacement and catches rejected timeline actions', async () => {
    const id = 'folium.sample.history';
    const text = createFoliumSourceTextBook('sample', id);
    const openError = new Error('open failed');
    const editError = new Error('edit failed');
    const install = (label: string) => {
        const unsubscribe = vi.fn();
        const snapshot = { buckets: [], emptyMessage: label };
        const timeline = {
            getSnapshot: () => snapshot, subscribe: vi.fn(() => unsubscribe),
            onActivate: vi.fn(), onDeactivate: vi.fn(),
            onOpenItem: vi.fn(async () => { throw openError; }),
            onItemAction: vi.fn(async () => { throw editError; }),
        };
        const def = { id: 'history', displayName: 'History', capabilities: { 'timeline@1': timeline } };
        const parts = readFoliumSourceParts('sample', def.capabilities, () => {});
        const provider = buildFoliumSourceProvider({ modId: 'sample', hostId: id, text, tells: new Set() }, def, parts);
        registerOnlineMusicProvider({ ...provider, timeline });
        return { timeline, unsubscribe };
    };
    const Probe = () => {
        const binding = useLibraryHomeTimeline(id, true);
        return React.createElement('button', { onClick: () => {
            binding.openItem('one');
            binding.runItemAction('one', 'edit');
        } }, binding.snapshot.emptyMessage);
    };
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
        const first = install('First');
        act(() => root.render(React.createElement(Probe)));
        expect(container.textContent).toBe('First');
        expect(first.timeline.onActivate).toHaveBeenCalledOnce();
        const second = await act(async () => install('Second'));
        expect(first.timeline.onDeactivate).toHaveBeenCalledOnce();
        expect(first.unsubscribe).toHaveBeenCalledOnce();
        expect(second.timeline.subscribe).toHaveBeenCalledOnce();
        expect(second.timeline.onActivate).toHaveBeenCalledOnce();
        expect(container.textContent).toBe('Second');
        await act(async () => { container.querySelector('button')?.click(); });
        expect(first.timeline.onOpenItem).not.toHaveBeenCalled();
        expect(second.timeline.onItemAction).toHaveBeenCalledWith('one', 'edit');
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('[Timeline]'), openError);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('[Timeline]'), editError);
    } finally {
        act(() => root.unmount());
        unregisterOnlineMusicProvider(id);
        text.dispose();
        warn.mockRestore();
        vi.unstubAllGlobals();
    }
});
