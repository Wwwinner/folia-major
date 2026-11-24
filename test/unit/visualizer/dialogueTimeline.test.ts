import { describe, expect, it } from 'vitest';
import { after, buildTimeline, visibleCues } from '../../../dev/folium/dialogue/dialogueTimeline.mjs';
import { monetCueDuration, monetHistory, monetSentenceGlow, monetType } from '../../../dev/folium/dialogue/monetType.mjs';

// 对白重叠与回看不能依赖当前那一条歌词，尤其是长 cue 跨过渲染窗口时。
const cue = (fullText: string, startTime: number, endTime: number) => ({ fullText, startTime, endTime });

describe('Dialogue cue window', () => {
    it('respects exact start and end boundaries on both sides of a backwards seek', () => {
        const timeline = buildTimeline([cue('第二句', 12, 16), cue('第一句', 10, 14), cue('　', 11, 20)]);
        const { cues, boundaries } = timeline;
        const active = (time: number) => {
            return visibleCues(timeline, time, null).active.map(index => cues[index].line.fullText);
        };
        expect(active(9.99)).toEqual([]);
        expect(active(12)).toEqual(['第一句', '第二句']);
        expect(active(14)).toEqual(['第二句']);
        expect(active(11)).toEqual(['第一句']);
        expect(after(boundaries, 12)).toBe(2);
    });

    it('keeps an older cue that is still active without retaining the entire intervening history', () => {
        const timeline = buildTimeline([cue('长句', 0, 50),
            ...Array.from({ length: 60 }, (_, index) => cue(String(index + 1), index + 1, index + 1.3))]);
        const follow = visibleCues(timeline, 24, null);
        expect(follow.active.map(index => follow.indices.indexOf(index))).toEqual([0, 1]);
        expect(follow.indices).toEqual([0, 24]);
        expect(visibleCues(timeline, 24, 2).indices).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
        expect(visibleCues(timeline, 24, 22).indices.at(-1)).toBe(24);
    });

    it('keeps a finished middle cue for its glow tail without marking it active', () => {
        const timeline = buildTimeline([cue('A', 0, 10), cue('B', 1, 3), cue('C', 2, 8)]);
        expect(visibleCues(timeline, 3.25, null, 0.6)).toMatchObject({ indices: [0, 1, 2], active: [0, 2] });
        expect(visibleCues(timeline, 3.6, null, 0.6).indices).toEqual([0, 2]);
        expect(timeline.boundaries).toContain(3.6);
    });
});

describe('Monet dialogue typography', () => {
    it('keeps the native desktop font and separates adjacent and distant history', () => {
        const { font, inactiveScale, subtitle } = monetType(1240, 1240, 1.2, 1);
        expect(font).toBeCloseTo(40.92);
        expect(subtitle).toBeCloseTo(19.0464);
        expect(monetHistory(1, inactiveScale)).toEqual({ scale: 0.72, opacity: 0.52, blur: 1.1 });
        const distant = monetHistory(4, inactiveScale);
        expect(distant).toMatchObject({ scale: 0.68, opacity: 0.28 });
        expect(distant.blur).toBeCloseTo(3.2);
        expect(monetType(530, 530, 1.25, 1).font).toBeCloseTo(26.8);
    });

    it('brightens a short cue before it ends, then fades on the lyric clock', () => {
        expect(monetSentenceGlow(4, 4, 4.4)).toBe(0);
        expect(monetSentenceGlow(4.05, 4, 4.4)).toBeCloseTo(0.5);
        expect(monetSentenceGlow(4.39, 4, 4.4)).toBe(1);
        expect(monetSentenceGlow(4.7, 4, 4.4)).toBeCloseTo(0.5);
        expect(monetSentenceGlow(5.1, 4, 4.4)).toBe(0);
    });

    it('finishes a short dialogue entrance by the end of the cue', () => {
        expect(monetCueDuration(5, 5.16)).toBeCloseTo(.16);
        expect(monetCueDuration(5, 9)).toBe(.28);
        expect(monetCueDuration(5, 5)).toBe(0);
    });
});

