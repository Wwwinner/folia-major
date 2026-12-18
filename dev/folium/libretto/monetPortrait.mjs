// Keep the selected image and position in the mod's own storage.
export function createMonetPortrait(folium) {
    const listeners = new Set();
    let image = null;
    let offset = 0;
    const key = 'portraitFileGrant';
    const offsetKey = 'portraitOffset';
    const notify = () => { for (const listener of listeners) listener(); };
    const publish = next => {
        image = next;
        notify();
    };
    const ready = folium.env.context === 'main'
        ? Promise.all([folium.storage.get(key), folium.storage.get(offsetKey)]).then(async ([grant, storedOffset]) => {
            offset = typeof storedOffset === 'number' ? Math.max(-150, Math.min(0, storedOffset)) : 0;
            publish(grant ? await folium.ui.restoreFile(grant) : null);
        }).catch(error => console.warn('[Libretto] Cannot restore portrait', error)) : Promise.resolve();
    return {
        get: () => image,
        getOffset: () => offset,
        async move(next) {
            await ready;
            if (offset === next) return;
            await folium.storage.set(offsetKey, next);
            offset = next;
            notify();
        },
        subscribe(notify) {
            listeners.add(notify);
            return () => listeners.delete(notify);
        },
        async pick() {
            await ready;
            const next = await folium.ui.pickFile({ accept: 'image', persist: true });
            if (!next) return false;
            try {
                const probe = new Image();
                probe.src = next.url;
                await probe.decode();
                await folium.storage.set(key, next.grantId);
            } catch (error) {
                await folium.ui.releaseFile(next.grantId);
                throw error;
            }
            const previous = image;
            publish(next);
            if (previous) await folium.ui.releaseFile(previous.grantId);
            return true;
        },
        async clear() {
            await ready;
            const previous = image;
            await folium.storage.delete(key);
            publish(null);
            if (previous) await folium.ui.releaseFile(previous.grantId);
        },
    };
}
