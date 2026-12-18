// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import type * as ReactI18next from 'react-i18next';
import { expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import type { LibraryArtistResource, LibraryArtistSnapshot } from '@/library/core/artist/artist.contract';
import { LIBRARY_ARTIST_ACTION_IDS } from '@/library/core/suite/librarySuites';
import LibraryTuiArtist from '@/library/suites/tui/LibraryTuiArtist';

// The TUI keeps albums keyboard-accessible when an artist has no singles.
vi.mock('react-i18next', async importOriginal => ({
    ...(await importOriginal<typeof ReactI18next>()),
    useTranslation: () => ({ t: (key: string) => key }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('hides the songs pane and opens albums by keyboard once the album-only artist is ready', () => {
    const key = 'online:studio-source:artist:32';
    let snapshot: LibraryArtistSnapshot = {
        key, status: 'loading', detail: null, topSongs: [], hasMoreSongs: false, albums: [],
        albumSync: { state: 'none' }, error: null, hint: 'urgent',
    };
    let notify = () => {};
    const resource: LibraryArtistResource = {
        source: 'online', key, getSnapshot: () => snapshot,
        subscribe: listener => { notify = listener; return () => { notify = () => {}; }; },
        ensure: vi.fn(), retryAlbums: vi.fn(), reload: vi.fn(), pause: vi.fn(), dispose: vi.fn(), canReuse: () => true,
    };
    const onOpenAlbum = vi.fn();
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    vi.stubGlobal('ResizeObserver', class {
        observe() {}
        unobserve() {}
        disconnect() {}
    });

    try {
        act(() => root.render(React.createElement(LibraryTuiArtist, {
            collection: { source: 'online', providerId: 'studio-source', type: 'artist', id: '32', name: 'Studio' },
            resource, playback: { playTrack: vi.fn(), playAll: vi.fn(), enqueueTrack: vi.fn(), enqueueAll: vi.fn() },
            theme: { name: 'Test', backgroundColor: '#000', primaryColor: '#fff', accentColor: '#ace',
                secondaryColor: '#aaa', fontStyle: 'mono', animationIntensity: 'normal' },
            isDaylight: false, isInteractive: true, declaredActions: { actions: LIBRARY_ARTIST_ACTION_IDS, extraActions: [] },
            onEditEntity: vi.fn(), onBack: vi.fn(), onDone: vi.fn(), onOpenAlbum, onOpenArtist: vi.fn(),
        })));
        expect(host.querySelector('[data-tui-empty]')?.textContent).toBe('playlist.loading');
        act(() => {
            snapshot = {
                ...snapshot, status: 'ready', detail: { name: 'Studio' },
                albums: [{ id: 'first', name: 'First work' }, { id: 'second', name: 'Second work' }],
            };
            notify();
        });
        expect(host.querySelector('[data-tui-pane="songs"], [data-tui-artist-songs]')).toBeNull();
        expect(host.textContent).not.toContain('home.loadingLibrary');
        expect(host.querySelector('[data-tui-pane="albums"]')?.getAttribute('aria-current')).toBe('true');

        for (const key of ['Tab', 'Enter', 'ArrowDown', 'Enter']) {
            act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true })); });
        }
        expect(onOpenAlbum.mock.calls.map(([id]) => id)).toEqual(['first', 'second']);
    } finally {
        act(() => root.unmount());
        host.remove();
        vi.unstubAllGlobals();
    }
});
