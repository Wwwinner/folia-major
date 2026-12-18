// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { resolveRoomPalette } from '../../../dev/folium/libretto/windowLighting.mjs';
import { computeCueLineProgress, drawProgressRail, mountWindowProgressRail } from '../../../dev/folium/libretto/windowProgressRail.mjs';

// 用绘图调用验证光轨几何、颜色和帧生命周期。
describe('computeCueLineProgress', () => {
    it('advances linearly through the explicit cue interval', () => {
        const line = { startTime: 4, endTime: 8 };
        expect(computeCueLineProgress(4, line, 10, 20)).toBe(0);
        expect(computeCueLineProgress(5, line, 10, 20)).toBe(0.25);
        expect(computeCueLineProgress(7, line, 10, 20)).toBe(0.75);
        expect(computeCueLineProgress(8, line, 10, 20)).toBe(1);
    });

    it('falls back to the next cue or the track duration', () => {
        expect(computeCueLineProgress(6, { startTime: 4 }, 8, 20)).toBe(0.5);
        expect(computeCueLineProgress(6, { startTime: 4, endTime: 4 }, 8, 20)).toBe(0.5);
        expect(computeCueLineProgress(12, { startTime: 4 }, undefined, 20)).toBe(0.5);
        expect(computeCueLineProgress(12, { startTime: 4 }, 4, 20)).toBe(0.5);
    });

    it('returns no progress outside the cue or without a valid interval', () => {
        const line = { startTime: 4, endTime: 8 };
        expect(computeCueLineProgress(3, line, 10, 20)).toBeNull();
        expect(computeCueLineProgress(9, line, 10, 20)).toBeNull();
        expect(computeCueLineProgress(5, null, 10, 20)).toBeNull();
        expect(computeCueLineProgress(5, { startTime: 4 }, undefined, 0)).toBeNull();
    });
});

function createProgressInk() {
    const createGradient = (...coordinates: number[]) => {
        expect(coordinates.every(Number.isFinite)).toBe(true);
        return {
            addColorStop: vi.fn((offset: number, color: string) => {
                expect(offset).toBeGreaterThanOrEqual(0);
                expect(offset).toBeLessThanOrEqual(1);
                expect(color).not.toContain('NaN');
            }),
        };
    };
    return {
        setTransform: vi.fn(),
        createLinearGradient: vi.fn(createGradient),
        createRadialGradient: vi.fn(createGradient),
        clearRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn<(x: number, y: number) => void>(),
        lineTo: vi.fn(),
        quadraticCurveTo: vi.fn<(x: number, y: number, nextX: number, nextY: number) => void>(),
        stroke: vi.fn(),
        translate: vi.fn(),
        scale: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        closePath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
    };
}

describe('drawProgressRail', () => {
    it.each([
        { daylight: false, glow: 'rgba(232,167,96,0.2400)' },
        { daylight: true, glow: 'rgba(158,120,69,0.1650)' },
    ])('uses the room palette for the elliptical halo in daylight=$daylight', ({ daylight, glow }) => {
        const ink = createProgressInk();
        drawProgressRail(ink, { width: 400, height: 56, progress: 0.5, palette: resolveRoomPalette(daylight) });

        expect(ink.createRadialGradient.mock.results[0].value?.addColorStop).toHaveBeenNthCalledWith(1, 0, glow);
    });

    it('keeps the pre-cue glint at the start of the track and moves the active focus linearly', () => {
        const ink = createProgressInk();
        const bounds = { width: 400, height: 56, trackLength: 200, trackOffset: 16, now: 1300 };
        drawProgressRail(ink, { ...bounds, progress: null, approach: 0.75 });

        expect(ink.moveTo).toHaveBeenNthCalledWith(1, 16, 28.5);
        expect(ink.lineTo.mock.calls[0][0]).toBeGreaterThan(16);
        expect(ink.lineTo.mock.calls[0][0]).toBeLessThan(64);
        expect(ink.createRadialGradient).toHaveBeenCalled();
        const [cueGradient] = ink.createLinearGradient.mock.calls;

        for (const progress of [0.25, 0.5, 0.75]) {
            ink.createLinearGradient.mockClear();
            drawProgressRail(ink, { ...bounds, progress, approach: 0.75 });
            expect(ink.createLinearGradient).not.toHaveBeenCalledWith(...cueGradient);
            expect(ink.arc).toHaveBeenLastCalledWith(16 + progress * 200, 28.5, 1.15, 0, Math.PI * 2);
        }
    });

    it.each([false, true])('clamps an overlong track to the canvas edge with alignRight=$alignRight', alignRight => {
        const ink = createProgressInk();
        const trackOffset = 32;
        const width = 100;
        drawProgressRail(ink, { width, height: 28, progress: 0.9, trackLength: 160, trackOffset, alignRight });
        const headX = (alignRight ? 0 : trackOffset) + 0.9 * (width - trackOffset);
        expect(ink.arc).toHaveBeenLastCalledWith(headX, 14.5, 1.15, 0, Math.PI * 2);
        for (const [x, , nextX] of ink.quadraticCurveTo.mock.calls) {
            expect(Math.min(x, nextX)).toBeGreaterThanOrEqual(0);
            expect(Math.max(x, nextX)).toBeLessThanOrEqual(width);
        }
    });

    it.each([
        { alignRight: false, isDaylight: false, startX: 16, midAlpha: '0.4800', peakAlpha: '0.9000' },
        { alignRight: true, isDaylight: true, startX: 424, midAlpha: '0.4200', peakAlpha: '0.8500' },
    ])('draws the straight filament near the focus when alignRight is $alignRight', ({ alignRight, isDaylight, startX, midAlpha, peakAlpha }) => {
        const ink = createProgressInk();
        const headX = startX + 100;
        const localStart = headX - 200 * 0.28;

        drawProgressRail(ink, { width: 640, height: 56, progress: 0.5, trackLength: 200, trackOffset: 16, alignRight, palette: { isDaylight } });

        expect(ink.moveTo).toHaveBeenNthCalledWith(1, localStart, 28.5);
        expect(ink.lineTo).toHaveBeenNthCalledWith(1, headX, 28.5);
        expect(ink.moveTo).not.toHaveBeenCalledWith(startX, 28.5);
        expect(ink.moveTo).not.toHaveBeenCalledWith(0, 28.5);
        expect(ink.lineTo).not.toHaveBeenCalledWith(640, 28.5);
        if (isDaylight) {
            expect(ink.moveTo).toHaveBeenNthCalledWith(2, localStart, 29.5);
            expect(ink.lineTo).toHaveBeenNthCalledWith(2, headX, 29.5);
        }
        // 光刃和菱形焦核是填充路径，只有此前的线段属于金丝描边。
        const firstBladeCurve = ink.quadraticCurveTo.mock.invocationCallOrder[0];
        const filamentEnds = ink.lineTo.mock.calls.filter((_, index) => ink.lineTo.mock.invocationCallOrder[index] < firstBladeCurve);
        expect(filamentEnds.every(([x]) => x <= headX)).toBe(true);
        const gradient = ink.createLinearGradient.mock.results[0];
        if (gradient.type !== 'return') throw new Error('Expected a linear gradient');
        expect(gradient.value.addColorStop).toHaveBeenNthCalledWith(1, 0, expect.stringMatching(/,0\.0000\)$/));
        expect(gradient.value.addColorStop).toHaveBeenNthCalledWith(2, 0.55, expect.stringContaining(`,${midAlpha})`));
        expect(gradient.value.addColorStop).toHaveBeenNthCalledWith(3, 1, expect.stringContaining(`,${peakAlpha})`));
        expect(ink.arc).toHaveBeenLastCalledWith(headX, 28.5, isDaylight ? 1.05 : 1.15, 0, Math.PI * 2);
    });

    it('draws finite, narrower light blades on a short cue', () => {
        const ink = createProgressInk();

        drawProgressRail(ink, { width: 640, height: 56, progress: 0.5, now: 4200, trackLength: 80, trackOffset: Infinity });

        const headX = 40;
        expect(ink.moveTo).toHaveBeenNthCalledWith(1, headX - 80 * 0.28, 28.5);
        expect(ink.lineTo).toHaveBeenNthCalledWith(1, headX, 28.5);
        expect(ink.arc).toHaveBeenLastCalledWith(headX, 28.5, 1.15, 0, Math.PI * 2);
        const rightTip = ink.quadraticCurveTo.mock.calls[1][2];
        const leftTip = ink.quadraticCurveTo.mock.calls[3][2];
        expect(headX - leftTip).toBeCloseTo(32 * 80 / 300);
        expect(rightTip - headX).toBeCloseTo(5.5 * 80 / 300);
        const bladeGradient = ink.createLinearGradient.mock.results.at(-2);
        if (bladeGradient?.type !== 'return') throw new Error('Expected a blade gradient');
        const stops = bladeGradient.value.addColorStop.mock.calls.map(([offset]) => offset);
        expect(stops[2]).toBeCloseTo((headX - leftTip) / (rightTip - leftTip));
        expect(stops.every((offset, index) => index === 0 || offset > stops[index - 1])).toBe(true);
        for (const method of [ink.moveTo, ink.lineTo, ink.quadraticCurveTo, ink.arc, ink.translate, ink.scale]) {
            expect(method.mock.calls.flat().every(Number.isFinite)).toBe(true);
        }
        expect(ink.clip).not.toHaveBeenCalled();
        expect(ink.restore).toHaveBeenCalledTimes(ink.save.mock.calls.length);
    });

    it.each([
        { trackLength: 16, alignRight: false, startX: 31.5 },
        { trackLength: 36, alignRight: true, startX: 572.5 },
    ])('keeps the exact $trackLength px span for a single-character cue', ({ trackLength, alignRight, startX }) => {
        const ink = createProgressInk();
        const headX = startX + trackLength * 0.75;

        drawProgressRail(ink, { width: 640, height: 56, progress: 0.75, trackLength, trackOffset: 31.5, alignRight });

        expect(ink.moveTo).toHaveBeenNthCalledWith(1, headX - trackLength * 0.28, 28.5);
        expect(ink.lineTo).toHaveBeenNthCalledWith(1, headX, 28.5);
        expect(ink.arc).toHaveBeenLastCalledWith(headX, 28.5, 1.15 * (trackLength / 48), 0, Math.PI * 2);
        expect(ink.restore).toHaveBeenCalledTimes(ink.save.mock.calls.length);
    });

    it('skips drawing for an empty cue', () => {
        const ink = createProgressInk();

        drawProgressRail(ink, { width: 640, height: 56, progress: 0.5, approach: 0.8, trackLength: 0 });

        expect(ink.createLinearGradient).not.toHaveBeenCalled();
        expect(ink.stroke).not.toHaveBeenCalled();
        expect(ink.fill).not.toHaveBeenCalled();
        expect(ink.save).not.toHaveBeenCalled();
        expect(ink.restore).not.toHaveBeenCalled();
    });

    it.each([undefined, null, NaN, Infinity, -20])('uses the default focus range for trackLength %s', trackLength => {
        const ink = createProgressInk();
        const inset = 640 * 0.028;
        const headX = inset + 0.6 * (640 - inset - inset);

        drawProgressRail(ink, { width: 640, height: 56, progress: 0.6, trackLength, trackOffset: 16, alignRight: true });

        expect(ink.moveTo).toHaveBeenNthCalledWith(1, headX - 125, 28.5);
        expect(ink.lineTo).toHaveBeenNthCalledWith(1, headX, 28.5);
        expect(ink.arc).toHaveBeenLastCalledWith(headX, 28.5, 1.15, 0, Math.PI * 2);
    });

    it.each([
        { name: 'NaN progress', state: { progress: NaN, approach: 0.8 }, glow: true },
        { name: 'infinite progress', state: { progress: Infinity, approach: 0.8 }, glow: true },
        { name: 'missing progress', state: { progress: undefined, approach: 0.8 }, glow: true },
        { name: 'NaN time before a cue', state: { progress: null, approach: 0.8, now: NaN }, glow: true },
        { name: 'NaN time during a cue', state: { progress: 0.5, now: NaN }, glow: true },
        { name: 'NaN approach', state: { progress: null, approach: NaN }, glow: false },
        { name: 'idle at the approach threshold', state: { progress: null, approach: 0.01 }, glow: false },
        { name: 'negative progress', state: { progress: -1 }, glow: false },
        { name: '10 × 10 canvas', state: { width: 10, height: 10 }, glow: true },
        { name: 'empty palette', state: { palette: {} }, glow: true },
        { name: 'missing palette', state: { palette: undefined }, glow: true },
        { name: 'shorthand hex color', state: { palette: { waveCoreCss: '#c9a' } }, glow: true, filamentColor: 'rgba(216,172,174,0.0000)' },
        { name: 'space-separated RGB color', state: { palette: { waveCoreCss: 'rgb(144 116 82 / .25)' } }, glow: true, filamentColor: 'rgba(171,144,108,0.0000)' },
    ])('uses finite drawing parameters for $name', ({ state, glow, filamentColor }) => {
        const ink = createProgressInk();

        drawProgressRail(ink, { width: 400, height: 20, progress: 0.5, now: 4200, approach: 0, ...state });

        expect(ink.createLinearGradient.mock.calls.length > 0).toBe(glow);
        expect(ink.createRadialGradient.mock.calls.length > 0).toBe(glow);
        if (filamentColor) {
            const gradient = ink.createLinearGradient.mock.results[0];
            if (gradient.type !== 'return') throw new Error('Expected a linear gradient');
            expect(gradient.value.addColorStop).toHaveBeenNthCalledWith(1, 0, filamentColor);
        }
        expect(ink.save).toHaveBeenCalled();
        expect(ink.restore).toHaveBeenCalledTimes(ink.save.mock.calls.length);
    });

    it('skips invalid canvas dimensions before saving or drawing', () => {
        const ink = createProgressInk();
        for (const [width, height] of [[NaN, 20], [400, Infinity], [4, 20], [400, 4]]) {
            drawProgressRail(ink, { width, height });
        }

        expect(ink.createLinearGradient).not.toHaveBeenCalled();
        expect(ink.createRadialGradient).not.toHaveBeenCalled();
        expect(ink.save).not.toHaveBeenCalled();
        expect(ink.restore).not.toHaveBeenCalled();
    });

    it('restores both canvas states when drawing an elliptical glow throws', () => {
        const ink = createProgressInk();
        ink.createRadialGradient.mockImplementationOnce(() => {
            throw new Error('Gradient failed');
        });

        expect(() => drawProgressRail(ink, {
            width: 400, height: 20, progress: 0.5, now: 4200, approach: 0, palette: {},
        })).toThrow('Gradient failed');
        expect(ink.save).toHaveBeenCalledTimes(2);
        expect(ink.restore).toHaveBeenCalledTimes(2);
    });
});

function mountRail(still = {}) {
    const ink = createProgressInk();
    const canvas = document.createElement('canvas');
    const size = { width: 300, height: 56 };
    Object.defineProperties(canvas, {
        clientWidth: { get: () => size.width },
        clientHeight: { get: () => size.height },
        getContext: { value: () => ink },
    });
    let frame: ((now: number) => void) | undefined;
    const stopFrame = vi.fn(() => { frame = undefined; });
    const onFrame = vi.fn((callback: (now: number) => void) => {
        frame = callback;
        return stopFrame;
    });
    const rail = mountWindowProgressRail(canvas, { ...still, onFrame })!;
    const palette = resolveRoomPalette(false);
    return { canvas, ink, onFrame, palette, rail, size, stopFrame, tick: () => frame?.(1500) };
}

describe('mountWindowProgressRail', () => {
    it('subscribes only while visible and playing, and clears on hide and destroy', () => {
        const { ink, onFrame, palette, rail, stopFrame, tick } = mountRail();
        rail.setTrackBounds({ length: 200, offset: 16, alignRight: false });
        rail.setProgress(0.5);
        expect(onFrame).not.toHaveBeenCalled();
        rail.sync(true, palette, true, 1);
        tick();
        expect(ink.arc).toHaveBeenLastCalledWith(116, 28.5, 1.15, 0, Math.PI * 2);
        rail.setProgress(0.75);
        tick();
        expect(ink.arc).toHaveBeenLastCalledWith(166, 28.5, 1.15, 0, Math.PI * 2);
        expect(onFrame).toHaveBeenCalledTimes(1);

        rail.sync(true, palette, true, 1, false, true);
        expect(stopFrame).toHaveBeenCalledTimes(1);
        const fillsWhilePaused = ink.fill.mock.calls.length;
        tick();
        expect(ink.fill).toHaveBeenCalledTimes(fillsWhilePaused);

        rail.sync(true, palette, true, 1);
        tick();
        ink.clearRect.mockClear();
        rail.sync(false, palette, true, 1);
        expect(stopFrame).toHaveBeenCalledTimes(2);
        expect(ink.clearRect).toHaveBeenCalledExactlyOnceWith(0, 0, 300, 56);
        const fillsWhileHidden = ink.fill.mock.calls.length;
        rail.setProgress(0.5);
        rail.setApproach(0.5);
        rail.resize();
        tick();
        expect(ink.fill).toHaveBeenCalledTimes(fillsWhileHidden);

        rail.sync(true, palette, true, 1);
        tick();
        rail.destroy();
        expect(onFrame).toHaveBeenCalledTimes(3);
        expect(stopFrame).toHaveBeenCalledTimes(3);
        expect(ink.clearRect).toHaveBeenCalledTimes(2);
    });

    it('stays idle in a silent gap and uses the updated bounds for the next glint', () => {
        const { ink, onFrame, palette, rail, stopFrame, tick } = mountRail();
        rail.sync(true, palette, true, 1);
        expect(onFrame).not.toHaveBeenCalled();
        rail.setTrackBounds({ length: 120, offset: 16, alignRight: true });
        rail.setApproach(0.5);
        tick();
        expect(ink.moveTo).toHaveBeenNthCalledWith(1, 164, 28.5);
        rail.setApproach(0);
        expect(stopFrame).toHaveBeenCalledTimes(1);
        expect(ink.clearRect).toHaveBeenCalledExactlyOnceWith(0, 0, 300, 56);
    });

    it.each([
        { still: { staticMode: true }, animate: true },
        { still: { isPreview: true }, animate: true },
        { still: {}, animate: false },
    ])('paints a still frame without subscribing for $still and animate=$animate', ({ still, animate }) => {
        const { ink, onFrame, palette, rail } = mountRail(still);
        rail.setProgress(0.5);
        rail.sync(true, palette, animate, 1);
        expect(ink.fill).toHaveBeenCalled();
        expect(onFrame).not.toHaveBeenCalled();
    });

    it('waits for drawable dimensions and updates the backing resolution on resize', () => {
        const { canvas, ink, onFrame, palette, rail, size, stopFrame } = mountRail();
        size.width = 0;
        rail.setProgress(0.5);
        rail.sync(true, palette, true, 5);
        expect(onFrame).not.toHaveBeenCalled();
        size.width = 270;
        rail.resize();
        expect(ink.setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 0, 0);
        expect([canvas.width, canvas.height]).toEqual([540, 112]);
        expect(onFrame).toHaveBeenCalledTimes(1);
        rail.sync(true, palette, true, 0.1);
        expect(ink.setTransform).toHaveBeenLastCalledWith(0.5, 0, 0, 0.5, 0, 0);
        expect([canvas.width, canvas.height]).toEqual([135, 28]);
        expect(onFrame).toHaveBeenCalledTimes(1);
        rail.destroy();
        expect(stopFrame).toHaveBeenCalledTimes(1);
    });
});
