// Keep decoded covers painted while the next portrait loads, including across a song remount.
const FADE_MS = 900;
const MAX_LAYERS = 4;

export function createMonetCover() {
    const node = document.createElement('div');
    node.className = 'dialogue-cover-layers';
    let source;
    let visible;
    let pending;
    let animateChanges;
    let reportFailure;
    let fade;
    let visibility;
    let missing;

    const cancelPending = () => {
        const image = pending;
        pending = undefined;
        image?.removeAttribute('src');
    };

    const setVisibility = (opacity, animated) => {
        const painted = animated && visible ? getComputedStyle(node).opacity : opacity;
        node.style.opacity = opacity;
        visibility?.cancel();
        visibility = animated && visible && painted !== opacity
            ? node.animate([{ opacity: painted }, { opacity }], { duration: FADE_MS, easing: 'ease-in-out' }) : undefined;
        if (opacity !== '0' || !visible) return;
        const clear = () => {
            visible = undefined;
            settle();
            node.replaceChildren();
            visibility = undefined;
        };
        if (visibility) {
            visibility.onfinish = clear;
            return;
        }
        clear();
    };

    const settle = () => {
        fade?.cancel();
        fade = undefined;
        if (visible && node.childElementCount > 1) node.replaceChildren(visible);
    };

    return {
        mount(frame) {
            const reused = Boolean(visible);
            frame.append(node);
            return reused;
        },
        unmount(frame) {
            if (node.parentNode !== frame) return;
            node.remove();
            queueMicrotask(() => {
                if (node.parentNode) return;
                source = undefined;
                cancelPending();
                clearTimeout(missing);
                reportFailure = undefined;
                visible = undefined;
                settle();
                visibility?.cancel();
                visibility = undefined;
                node.style.removeProperty('opacity');
                node.replaceChildren();
            });
        },
        show(url, animated, onError) {
            animateChanges = animated;
            reportFailure = onError;
            if (!animated) {
                settle();
                clearTimeout(missing);
                visibility?.cancel();
                visibility = undefined;
                if (!url) setVisibility('0', false);
            }
            if (source === url) return;
            source = url;
            cancelPending();
            clearTimeout(missing);
            if (!url) {
                node.removeAttribute('data-cover-content');
                if (animated && visible) missing = setTimeout(() => setVisibility('0', true), FADE_MS);
                if (!animated || !visible) setVisibility('0', false);
                return;
            }
            if (node.style.opacity === '0' && visibility) setVisibility(getComputedStyle(node).opacity, false);
            if (visible?.getAttribute('src') === url) {
                node.setAttribute('data-cover-content', '');
                if (node.style.opacity !== '1') setVisibility('1', animated);
                return;
            }

            const image = new Image();
            image.className = 'dialogue-cover';
            image.alt = '';
            image.draggable = false;
            image.decoding = 'async';
            image.src = url;
            pending = image;
            image.decode().then(() => {
                if (pending !== image || !node.parentNode) return;
                pending = undefined;
                clearTimeout(missing);
                node.setAttribute('data-cover-content', '');
                if (node.style.opacity !== '1') setVisibility('1', animateChanges);
                const hasPreviousCover = Boolean(visible);
                visible = image;
                node.append(image);
                if (!animateChanges || !hasPreviousCover) {
                    settle();
                    return;
                }
                while (node.childElementCount > MAX_LAYERS) node.firstElementChild.remove();
                // Blend against the incoming image's alpha, rather than cutting through its transparent regions.
                for (const outgoing of node.children) {
                    if (outgoing === image) continue;
                    const opacity = getComputedStyle(outgoing).opacity;
                    for (const animation of outgoing.getAnimations()) animation.cancel();
                    outgoing.style.opacity = '0';
                    outgoing.animate([{ opacity }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-in-out' });
                }
                const next = image.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-in-out' });
                fade = next;
                next.onfinish = () => { if (fade === next) settle(); };
            }, () => {
                if (pending === image && node.parentNode) reportFailure(url);
            });
        },
    };
}
