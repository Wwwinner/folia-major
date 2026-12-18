// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { MONET_SCALE_EASE, MONET_SCALE_MS } from '../../../dev/folium/libretto/monetType.mjs';
import { mountScript } from '../../../dev/folium/libretto/scriptStage.mjs';
import { scriptStyles } from '../../../dev/folium/libretto/scriptStyles.mjs';
import { createSpringRail, stepOverdampedSpring } from '../../../dev/folium/libretto/springRail.mjs';

// 驱动真实台本与弹簧逻辑，显式推进 jsdom 缺少的浏览器动画帧。
const frames = new Map<number, FrameRequestCallback>();
let frameId = 0;
let frameTime = 0;
let disposeStage: (() => void) | undefined;
const animate = vi.fn(function (this: Element) {
    return { cancel: vi.fn(), onfinish: null, oncancel: null };
});

function frame(dt = 16) {
    frameTime += dt;
    const pending = [...frames.values()];
    frames.clear();
    for (const callback of pending) callback(frameTime);
}

beforeEach(() => {
    frames.clear();
    frameTime = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
        frames.set(++frameId, callback);
        return frameId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});

afterEach(() => {
    disposeStage?.();
    disposeStage = undefined;
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    animate.mockClear();
});

describe('overdamped script rail', () => {
    it.each([1 / 144, 1 / 60, 1 / 24, 0.05, 60])('converges from rest without overshoot at dt = %s', dt => {
        let state = { y: 0, velocity: 0 };
        for (let i = 0; i < 180; i++) {
            const next = stepOverdampedSpring(state.y, 80, state.velocity, dt);
            expect(next.y).toBeGreaterThanOrEqual(state.y);
            expect(next.y).toBeLessThanOrEqual(80);
            state = next;
        }
        expect(state.y).toBeCloseTo(80, 1);
        expect(stepOverdampedSpring(0, 80, 0, -1)).toEqual({ y: 0, velocity: 0 });
        expect(stepOverdampedSpring(79, 80, 500, dt)).toEqual({ y: 80, velocity: 0 });
    });

    it('retargets in place with the same velocity and schedules nothing once settled', () => {
        const node = document.createElement('div');
        const rail = createSpringRail();
        rail.snap('cue', node, 0);
        expect(frames.size).toBe(0);
        rail.setTarget('cue', node, 200);
        frame();
        frame(32);
        const moving = rail.read('cue')!;
        expect(moving.velocity).toBeGreaterThan(0);
        rail.setTarget('cue', node, -50);
        expect(rail.read('cue')).toEqual(moving);
        frame(1);
        expect(rail.read('cue')!.y).toBeGreaterThan(moving.y);
        for (let i = 0; frames.size && i < 120; i++) frame();
        expect(rail.read('cue')).toEqual({ y: -50, velocity: 0 });
        expect(node.style.transform).toBe('translateY(-50px)');
        expect(frames.size).toBe(0);
    });
});

function mountStage({
    paused = true, reduced = false, initialTime = 15.2, sharedCueStart = false, canvasLead = false, overflowingCue = false,
} = {}) {
    const noop = () => {};
    const noopSubscription = () => noop;
    const motion = Object.assign(new EventTarget(), { matches: reduced });
    vi.stubGlobal('matchMedia', () => motion);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string) {
        return canvasLead && type === '2d' && this.classList.contains('libretto-lead-canvas') ? {} : null;
    } as typeof HTMLCanvasElement.prototype.getContext);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('libretto-window') ? 600 : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
        if (this.parentElement?.dataset.librettoIndex !== '16') return 42;
        return overflowingCue ? 1000 : 80;
    });
    Object.defineProperties(Element.prototype, {
        animate: { configurable: true, value: animate },
        getAnimations: { configurable: true, value: () => [] },
    });
    Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() });
    // jsdom does not parse the stage's container queries and nested starting styles.
    const container = document.createElement('div');
    onTestFinished(() => {
        Reflect.deleteProperty(Element.prototype, 'animate');
        Reflect.deleteProperty(Element.prototype, 'getAnimations');
        Reflect.deleteProperty(document, 'fonts');
    });

    let time = initialTime;
    let update: ((time: number) => void) | undefined;
    let syncDisplay: (() => void) | undefined;
    const theme = { name: '台本', isDaylight: false };
    const display = { showText: true, lyricsFontScale: 1, subtitleFontScale: 1, hideTranslationSubtitle: true };
    const seek = vi.fn();
    let destroy: (() => void) | null = mountScript({
        env: { context: 'main' },
        events: { on: noopSubscription },
        i18n: { text: (key: string) => key },
        playback: { seekToLyricTime: seek },
        theme: { resolveFontWeight: (_theme: unknown, weight: number) => weight, resolveFontStack: () => 'serif', resolveTranslationFontStack: () => 'serif' },
        ui: { icon: async () => null },
    }, container, {
        song: { title: '剧场' },
        lines: Array.from({ length: 25 }, (_, i) => ({
            startTime: sharedCueStart && i === 14 ? 15.1 : i + 0.1,
            endTime: sharedCueStart && i === 14 ? 16 : i + 1,
            fullText: `第 ${i} 句`,
        })),
        lyricTime: { get: () => time },
        getDuration: () => 25,
        isPaused: () => paused,
        getTheme: () => theme,
        getSubtitleTheme: () => theme,
        getDisplay: () => display,
        getSettings: () => ({ fontScale: 1, cover: 'none', upcomingLead: true, renderScale: '1', customDescription: '' }),
        getCoverUrl: () => null,
        onChange: (callback: () => void) => { syncDisplay = callback; },
        onLyricTime: (callback: (value: number) => void) => { update = callback; },
        onResize: noop,
    }, { get: () => null, subscribe: noopSubscription, getOffset: () => 0 }, { mount: () => false, unmount: noop, show: noop });
    const cleanup = () => {
        destroy?.();
        destroy = null;
    };
    disposeStage = cleanup;

    const viewport = container.querySelector<HTMLElement>('.libretto-window')!;
    const stack = container.querySelector<HTMLElement>('.libretto-stack')!;
    const back = container.querySelector<HTMLButtonElement>('.libretto-back')!;
    return {
        stack, back, seek,
        lead: container.querySelector<HTMLElement>('.libretto-lead-wrap')!,
        active: () => Number(stack.querySelector<HTMLElement>('[data-libretto-state="active"]:not([data-libretto-exiting])')?.dataset.librettoIndex),
        row: (index: number) => stack.querySelector<HTMLElement>(`[data-libretto-index="${index}"]:not([data-libretto-exiting])`)!,
        wheel: (deltaY: number) => viewport.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true })),
        key: (key: string) => viewport.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })),
        touch: (type: string, clientY?: number) => viewport.dispatchEvent(new TouchEvent(type, {
            cancelable: true, touches: clientY === undefined ? [] : [{ clientY } as Touch],
        })),
        time(value: number) {
            time = value;
            update?.(value);
        },
        hide() {
            display.showText = false;
            syncDisplay?.();
        },
        cleanup,
    };
}

describe('script stage motion', () => {
    it('rolls and follows while paused, using the surviving rows to position new history', () => {
        const stage = mountStage();
        const initial = stage.row(14).style.transform;
        expect(stage.active()).toBe(15);
        stage.wheel(65);
        stage.wheel(-72);
        expect(stage.active()).toBe(14);
        expect(stage.stack.hasAttribute('data-libretto-cue-motion')).toBe(true);
        expect(stage.row(14).style.transform).toBe(initial);
        expect(stage.row(12).style.transform).not.toBe('translateY(0px)');
        expect(stage.lead.hidden).toBe(true);
        frame();
        frame();
        expect(stage.row(14).style.transform).not.toBe(initial);
        const beforeFollow = stage.row(15).style.transform;
        stage.back.click();
        expect(stage.active()).toBe(15);
        expect(stage.row(15).style.transform).toBe(beforeFollow);
        expect(stage.lead.hidden).toBe(false);
        expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        expect(animate.mock.contexts.every(node => !(node as HTMLElement).classList.contains('libretto-text'))).toBe(true);
        expect(frames.size).toBe(1);
    });

    it('resets touch distance on reversal and cancellation, then follows after 1800 ms', () => {
        const stage = mountStage();
        stage.touch('touchstart', 100);
        stage.touch('touchmove', 55);
        stage.touch('touchmove', 108);
        expect(stage.active()).toBe(14);
        stage.touch('touchcancel');
        stage.touch('touchmove', 200);
        expect(stage.active()).toBe(14);
        vi.advanceTimersByTime(1799);
        expect(stage.active()).toBe(14);
        vi.advanceTimersByTime(1);
        expect(stage.active()).toBe(15);
        expect(frames.size).toBe(1);
    });

    it('keeps a newly exposed history row at the same distance from its moving neighbor', () => {
        const stage = mountStage();
        const y = (index: number) => Number.parseFloat(stage.row(index).style.transform.slice('translateY('.length));
        stage.key('ArrowUp');
        frame();
        frame(36);
        const before = y(3);
        stage.key('ArrowUp');
        expect(y(3)).toBe(before);
        const gap = y(3) - y(2);
        expect(gap).toBeGreaterThan(0);
        frame();
        expect(y(3)).not.toBe(before);
        expect(y(3) - y(2)).toBeCloseTo(gap);
    });

    it('seeks a historical cue without rendering the latest cue first', () => {
        const stage = mountStage();
        stage.key('ArrowUp');
        stage.row(14).querySelector('button')!.click();
        expect(stage.seek).toHaveBeenCalledWith(14.1);
        expect(stage.active()).toBe(14);
        stage.time(14.1);
        expect(stage.back.hidden).toBe(true);
        expect(stage.active()).toBe(14);
        expect(vi.getTimerCount()).toBe(0);
        expect(stage.stack.hasAttribute('data-libretto-cue-motion')).toBe(false);
        expect(frames.size).toBe(0);
    });

    it.each(['time event', 'no time event'] as const)('exits paused review after a seek to a shared cue start with %s', event => {
        const stage = mountStage({ initialTime: event === 'time event' ? 15.2 : 15.1, sharedCueStart: true });
        stage.key('ArrowUp');
        expect(stage.active()).toBe(14);
        expect(stage.back.hidden).toBe(false);
        if (event === 'time event') stage.seek.mockImplementationOnce(() => stage.time(15.1));

        stage.row(14).querySelector('button')!.click();
        expect(stage.seek).toHaveBeenCalledWith(15.1);
        if (event === 'no time event') {
            expect(stage.active()).toBe(14);
            vi.advanceTimersByTime(120);
        }
        expect(stage.active()).toBe(15);
        expect(stage.back.hidden).toBe(true);
        expect(stage.lead.hidden).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('seeks the latest cue from both follow and review, returning smoothly from review', () => {
        const stage = mountStage({ paused: false });
        stage.row(15).querySelector('button')!.click();
        expect(stage.seek).toHaveBeenNthCalledWith(1, 15.1);
        expect(stage.back.hidden).toBe(true);

        stage.key('ArrowUp');
        expect(stage.active()).toBe(14);
        stage.row(15).querySelector('button')!.click();
        expect(stage.seek).toHaveBeenNthCalledWith(2, 15.1);
        expect(stage.active()).toBe(15);
        expect(stage.back.hidden).toBe(true);
        expect(stage.stack.hasAttribute('data-libretto-cue-motion')).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('cancels pending seek alignment when browsing resumes', () => {
        const stage = mountStage();
        stage.key('ArrowUp');
        stage.row(14).querySelector('button')!.click();
        stage.key('ArrowUp');
        vi.advanceTimersByTime(120);
        expect(stage.active()).toBe(13);
        expect(stage.back.hidden).toBe(false);
        stage.row(13).querySelector('button')!.click();
        stage.cleanup();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('moves the cue and visible upcoming lead in the same animation frame', () => {
        const stage = mountStage({ paused: false, initialTime: 16.03 });
        const previousRow = stage.row(15).style.transform;
        const previousLead = stage.lead.style.transform;
        expect(stage.lead.hidden).toBe(false);
        stage.time(16.12);
        expect(stage.active()).toBe(16);
        expect(stage.row(15).style.transform).toBe(previousRow);
        expect(stage.lead.hidden).toBe(false);
        expect(stage.lead.style.transform).toBe(previousLead);
        expect(frames.size).toBe(1);
        frame();
        frame(32);
        expect(stage.row(15).style.transform).not.toBe(previousRow);
        expect(stage.lead.style.transform).not.toBe(previousLead);
        expect(animate.mock.contexts.some(node => (node as HTMLElement).classList.contains('libretto-text'))).toBe(true);
    });

    it('keeps the progress rail under the incoming cue throughout its spring motion', () => {
        const stage = mountStage({ paused: false, initialTime: 16.03, canvasLead: true });
        stage.time(16.12);
        const readY = (node: HTMLElement) => Number.parseFloat(node.style.transform.slice('translateY('.length));
        expect(stage.lead.hasAttribute('data-libretto-lead-canvas')).toBe(true);
        expect(readY(stage.lead) - readY(stage.row(16))).toBe(104);
        frame();
        frame(32);
        expect(readY(stage.lead) - readY(stage.row(16))).toBeCloseTo(104);
    });

    it('reserves the canvas height and gap even when the incoming cue needs to scroll', () => {
        const stage = mountStage({ paused: false, initialTime: 16.03, canvasLead: true, overflowingCue: true });
        stage.time(16.12);
        expect(stage.row(16).style.blockSize).toBe('520px');
        expect(stage.row(16).querySelector('.libretto-text')?.hasAttribute('data-libretto-overflow')).toBe(true);
        expect(stage.row(16).style.transform).toBe('translateY(0px)');
        expect(stage.lead.style.transform).toBe('translateY(544px)');
    });

    it('immediately restores the progress rail when following an overflowing cue again', () => {
        const stage = mountStage({ paused: false, initialTime: 16.2, canvasLead: true, overflowingCue: true });
        stage.key('ArrowUp');
        for (let i = 0; frames.size && i < 120; i++) frame();
        expect(stage.lead.hidden).toBe(true);
        stage.key('End');
        expect(stage.active()).toBe(16);
        expect(stage.row(16).style.transform).toBe('translateY(0px)');
        expect(stage.lead.style.transform).toBe('translateY(544px)');
    });

    it('leaves room for the reduced-motion hairline below an overflowing cue', () => {
        const stage = mountStage({ reduced: true, initialTime: 16.2, canvasLead: true, overflowingCue: true });
        expect(stage.lead.hasAttribute('data-libretto-lead-canvas')).toBe(false);
        expect(stage.lead.style.transform).toBe('translateY(599px)');
        expect(stage.row(16).style.blockSize).toBe('575px');
    });

    it('snaps reduced-motion browsing and following with no pending frame', () => {
        const stage = mountStage({ reduced: true });
        const initial = stage.row(14).style.transform;
        stage.key('ArrowUp');
        expect(stage.active()).toBe(14);
        expect(stage.row(14).style.transform).not.toBe(initial);
        expect(stage.stack.hasAttribute('data-libretto-cue-motion')).toBe(false);
        stage.key('End');
        expect(stage.active()).toBe(15);
        expect(stage.row(14).style.transform).toBe(initial);
        expect(frames.size).toBe(0);
    });

    it.each(['hide', 'cleanup'] as const)('cancels the frame and idle return on %s', stop => {
        const stage = mountStage();
        stage.key('Home');
        expect(stage.active()).toBe(0);
        expect(frames.size).toBe(1);
        stage[stop]();
        expect(frames.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('applies both layer transitions under the motion preference', () => {
        const rule = `@media (prefers-reduced-motion: no-preference) {
        .libretto-stage .libretto-stack[data-libretto-cue-motion] .libretto-cue .libretto-text {
            transition-property: opacity, filter, transform;
            transition-duration: .28s, .32s, ${MONET_SCALE_MS}ms;
            transition-timing-function: cubic-bezier(.32,.72,0,1), cubic-bezier(.32,.72,0,1), ${MONET_SCALE_EASE};`;
        expect(scriptStyles).toContain(rule);
    });
});
