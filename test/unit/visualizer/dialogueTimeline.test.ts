import { describe, expect, it } from 'vitest';
import { after, buildTimeline, focalCueGlow, visibleCues, visibleFocalCues } from '../../../dev/folium/dialogue/dialogueTimeline.mjs';
import { buildDecorParticles, resolveLucideKebabCandidates } from '../../../dev/folium/dialogue/monetDecor.mjs';
import {
    LEAD_APPROACH_WINDOW,
    resolveLeadApproach,
    selectNextLeadTarget,
} from '../../../dev/folium/dialogue/monetLead.mjs';
import { isInnerVoiceSpeaker, isSameSpeaker, parseScriptLine, plainScriptLine, shouldCollapseSpeaker } from '../../../dev/folium/dialogue/dialogueScript.mjs';
import { monetCueDuration, monetGlowEndTime, monetHistory, MONET_SCALE_EASE, MONET_SCALE_MS, monetSentenceGlow, monetType } from '../../../dev/folium/dialogue/monetType.mjs';
import { computeScriptTrackLayout, resolveEnterStartY, resolveScriptGap, resolveScriptTrackMeta } from '../../../dev/folium/dialogue/scriptTrackLayout.mjs';
import {
    SPOTLIGHT_LIGHT,
    createSpotlightSampler,
    deriveCoverAtmosphere,
    extractCoverToneFromPixels,
    resolveRoomPalette,
    sampleSpotlight2D,
    windowHistory,
} from '../../../dev/folium/dialogue/windowLighting.mjs';

// 对白重叠与回看不能依赖当前那一条歌词，尤其是长 cue 跨过渲染窗口时。
const cue = (fullText: string, startTime: number, endTime: number, renderEndTime?: number) => ({
    fullText,
    startTime,
    endTime,
    ...(renderEndTime !== undefined ? { renderHints: { renderEndTime } } : {}),
});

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

    it('extends glow retention to renderHints.renderEndTime when longer than default tail', () => {
        const timeline = buildTimeline([cue('A', 0, 10), cue('B', 1, 3, 4.5), cue('C', 2, 8)]);
        expect(visibleCues(timeline, 4.0, null, 0.6)).toMatchObject({ indices: [0, 1, 2], active: [0, 2] });
        expect(visibleCues(timeline, 4.5, null, 0.6).indices).toEqual([0, 2]);
        expect(timeline.boundaries).toContain(4.5);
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
        expect(monetGlowEndTime(4.4, 6.0)).toBe(6.0);
        expect(monetSentenceGlow(5.2, 4, 4.4, 6.0)).toBeCloseTo(0.5);
        expect(monetSentenceGlow(6.0, 4, 4.4, 6.0)).toBe(0);
    });

    it('finishes a short dialogue entrance by the end of the cue', () => {
        expect(monetCueDuration(5, 5.16)).toBeCloseTo(.16);
        expect(monetCueDuration(5, 9)).toBe(.28);
        expect(monetCueDuration(5, 5)).toBe(0);
    });
});

describe('Monet floating decor helpers', () => {
    it('converts theme lyricsIcons names into lucide kebab-case candidates', () => {
        expect(resolveLucideKebabCandidates('Sparkles')).toContain('sparkles');
        expect(resolveLucideKebabCandidates('Music2')).toContain('music-2');
        expect(resolveLucideKebabCandidates('ArrowDown01')).toContain('arrow-down-0-1');
        expect(resolveLucideKebabCandidates('Rotate3d')).toContain('rotate-3d');
        expect(resolveLucideKebabCandidates('Grid2x2')).toContain('grid-2x2');
        expect(resolveLucideKebabCandidates('Grid2x2Check')).toContain('grid-2x2-check');
        expect(resolveLucideKebabCandidates('ArrowDownAZ')).toContain('arrow-down-a-z');
        expect(resolveLucideKebabCandidates('LucideSparkles')).toContain('sparkles');
        expect(resolveLucideKebabCandidates('Music2Icon')).toContain('music-2');
        expect(resolveLucideKebabCandidates('cloud-moon')).toContain('cloud-moon');
        expect(resolveLucideKebabCandidates('')).toEqual([]);
    });

    it('generates Monet-matched deterministic floating particles', () => {
        expect(buildDecorParticles([])).toEqual([]);
        const particles = buildDecorParticles(['Sparkles', 'Music2']);
        expect(particles.length).toBe(8);
        expect(particles[0]).toMatchObject({
            id: 1,
            x: 20,
            y: 73,
            size: 59,
            rotation: 97,
            duration: 31,
            delay: 4.1,
            opacity: 0.13,
            iconName: 'Music2',
            reverse: false,
        });
    });
});

describe('Upcoming dialogue lead hairline', () => {
    it('selects the next upcoming cue only during active playback without review', () => {
        const timeline = buildTimeline([cue('一', 2, 5), cue('二', 6, 9), cue('三', 10, 13)]);
        expect(selectNextLeadTarget(timeline.cues, 0, null)).toBeNull();
        expect(selectNextLeadTarget(timeline.cues, 1, null)).toEqual({ index: 1, startTime: 6 });
        expect(selectNextLeadTarget(timeline.cues, 2, null)).toEqual({ index: 2, startTime: 10 });
        expect(selectNextLeadTarget(timeline.cues, 3, null)).toBeNull();
        expect(selectNextLeadTarget(timeline.cues, 1, 0)).toBeNull();
    });

    it('computes smooth approach intensity in the window before the next cue starts', () => {
        expect(resolveLeadApproach(5, 10)).toBe(0);
        expect(resolveLeadApproach(10 - LEAD_APPROACH_WINDOW, 10)).toBeCloseTo(0);
        expect(resolveLeadApproach(10 - LEAD_APPROACH_WINDOW / 2, 10)).toBeCloseTo(0.5);
        expect(resolveLeadApproach(9.99, 10)).toBeGreaterThan(0.95);
        expect(resolveLeadApproach(10, 10)).toBe(0);
        expect(resolveLeadApproach(10.5, 10)).toBe(0);
    });
});

describe('Drama script semantic parser', () => {
    it('parses speaker prefixes, speaker notes, and inline stage directions', () => {
        expect(parseScriptLine('陆沉（轻笑）：你终于来了（推门声）')).toEqual({
            kind: 'speech',
            speaker: '陆沉',
            speakerNote: '轻笑',
            speakerAnnotations: [{ kind: 'paren', text: '轻笑' }],
            body: '你终于来了（推门声）',
            segments: [
                { type: 'speech', text: '你终于来了', start: 0, end: 5 },
                { type: 'aside', text: '（推门声）', start: 5, end: 10 },
            ],
        });
        expect(parseScriptLine('【旁白】夜色慢慢沉了下来。')).toEqual({
            kind: 'speech',
            speaker: '旁白',
            speakerNote: null,
            speakerAnnotations: [],
            body: '夜色慢慢沉了下来。',
            segments: [{ type: 'speech', text: '夜色慢慢沉了下来。', start: 0, end: 9 }],
        });
        expect(parseScriptLine('Alice: Wait (softly) please')).toEqual({
            kind: 'speech',
            speaker: 'Alice',
            speakerNote: null,
            speakerAnnotations: [],
            body: 'Wait (softly) please',
            segments: [
                { type: 'speech', text: 'Wait ', start: 0, end: 5 },
                { type: 'aside', text: '(softly)', start: 5, end: 13 },
                { type: 'speech', text: ' please', start: 13, end: 20 },
            ],
        });
    });

    it('detects standalone stage directions and avoids false positives on urls or timestamps', () => {
        expect(parseScriptLine('（远处的雨声渐密）')).toEqual({
            kind: 'stage',
            speaker: null,
            speakerNote: null,
            speakerAnnotations: [],
            body: '（远处的雨声渐密）',
            segments: [{ type: 'aside', text: '（远处的雨声渐密）', start: 0, end: 9 }],
        });
        expect(parseScriptLine('Alice (note:1): Hello')).toEqual({
            kind: 'speech',
            speaker: 'Alice',
            speakerNote: 'note:1',
            speakerAnnotations: [{ kind: 'paren', text: 'note:1' }],
            body: 'Hello',
            segments: [{ type: 'speech', text: 'Hello', start: 0, end: 5 }],
        });
        expect(parseScriptLine('https://example.com/drama')).toMatchObject({ kind: 'speech', speaker: null });
        expect(parseScriptLine('12:30 准时见面')).toMatchObject({ kind: 'speech', speaker: null });
        expect(parseScriptLine('foo:bar')).toMatchObject({ kind: 'speech', speaker: null });
    });

    it('matches consecutive lines from the same speaker and supports plain fallback', () => {
        const a = parseScriptLine('沈清：第一句');
        const b = parseScriptLine('沈清（低声）：第二句');
        const c = parseScriptLine('（脚步声）');
        expect(isSameSpeaker(a, b)).toBe(true);
        expect(isSameSpeaker(b, c)).toBe(false);
        expect(plainScriptLine('沈清：第一句')).toEqual({
            kind: 'speech',
            speaker: null,
            speakerNote: null,
            speakerAnnotations: [],
            body: '沈清：第一句',
            segments: [{ type: 'speech', text: '沈清：第一句', start: 0, end: 6 }],
        });
    });

    it('extracts square, ascii, and tortoise-shell speaker notes and stacked notes before colons', () => {
        expect(parseScriptLine('范评（张萍儿）：我……')).toEqual({
            kind: 'speech',
            speaker: '范评',
            speakerNote: '张萍儿',
            speakerAnnotations: [{ kind: 'paren', text: '张萍儿' }],
            body: '我……',
            segments: [{ type: 'speech', text: '我……', start: 0, end: 3 }],
        });
        expect(parseScriptLine('范评 【独白】：那约莫是清明')).toEqual({
            kind: 'speech',
            speaker: '范评',
            speakerNote: '独白',
            speakerAnnotations: [{ kind: 'tag', text: '独白' }],
            body: '那约莫是清明',
            segments: [{ type: 'speech', text: '那约莫是清明', start: 0, end: 6 }],
        });
        expect(parseScriptLine('范评（张萍儿）【独白】：照顾我的年轻女子')).toEqual({
            kind: 'speech',
            speaker: '范评',
            speakerNote: '张萍儿 · 独白',
            speakerAnnotations: [
                { kind: 'paren', text: '张萍儿' },
                { kind: 'tag', text: '独白' },
            ],
            body: '照顾我的年轻女子',
            segments: [{ type: 'speech', text: '照顾我的年轻女子', start: 0, end: 8 }],
        });
        expect(parseScriptLine('范评【独白】：那约莫是清明')).toMatchObject({
            speaker: '范评',
            speakerNote: '独白',
            speakerAnnotations: [{ kind: 'tag', text: '独白' }],
            body: '那约莫是清明',
        });
        expect(parseScriptLine('范评[电话音]：喂？')).toMatchObject({
            speaker: '范评',
            speakerNote: '电话音',
            speakerAnnotations: [{ kind: 'tag', text: '电话音' }],
            body: '喂？',
        });
        expect(parseScriptLine('范评〔OS〕：他在想什么')).toMatchObject({
            speaker: '范评',
            speakerNote: 'OS',
            speakerAnnotations: [{ kind: 'tag', text: 'OS' }],
            body: '他在想什么',
        });
        expect(parseScriptLine('范评【独白】（轻声）：那约莫是清明')).toMatchObject({
            speaker: '范评',
            speakerNote: '独白 · 轻声',
            speakerAnnotations: [
                { kind: 'tag', text: '独白' },
                { kind: 'paren', text: '轻声' },
            ],
            body: '那约莫是清明',
        });
    });

    it('handles bracketed speakers with pre-colon notes while keeping post-colon brackets inline', () => {
        expect(parseScriptLine('【范评】（独白）：那约莫是清明')).toEqual({
            kind: 'speech',
            speaker: '范评',
            speakerNote: '独白',
            speakerAnnotations: [{ kind: 'paren', text: '独白' }],
            body: '那约莫是清明',
            segments: [{ type: 'speech', text: '那约莫是清明', start: 0, end: 6 }],
        });
        expect(parseScriptLine('【旁白】（推门声）他走了进来。')).toEqual({
            kind: 'speech',
            speaker: '旁白',
            speakerNote: null,
            speakerAnnotations: [],
            body: '（推门声）他走了进来。',
            segments: [
                { type: 'aside', text: '（推门声）', start: 0, end: 5 },
                { type: 'speech', text: '他走了进来。', start: 5, end: 11 },
            ],
        });
        expect(parseScriptLine('范评：【独白】那约莫是清明〔叹气〕')).toEqual({
            kind: 'speech',
            speaker: '范评',
            speakerNote: null,
            speakerAnnotations: [],
            body: '【独白】那约莫是清明〔叹气〕',
            segments: [
                { type: 'aside', text: '【独白】', start: 0, end: 4 },
                { type: 'speech', text: '那约莫是清明', start: 4, end: 10 },
                { type: 'aside', text: '〔叹气〕', start: 10, end: 14 },
            ],
        });
    });

    it('collapses consecutive speaker eyebrows only when both speaker and annotations match', () => {
        const plainA = parseScriptLine('范评：第一句');
        const plainB = parseScriptLine('范评：第二句');
        const monoA = parseScriptLine('范评【独白】：第一句');
        const monoB = parseScriptLine('范评【独白】：第二句');
        const parenMono = parseScriptLine('范评（独白）：第二句');
        const otherSpeaker = parseScriptLine('陆沉【独白】：第三句');
        const stage = parseScriptLine('（脚步声）');

        expect(shouldCollapseSpeaker(plainA, plainB)).toBe(true);
        expect(shouldCollapseSpeaker(monoA, monoB)).toBe(true);
        expect(shouldCollapseSpeaker(monoA, parenMono)).toBe(false);
        expect(shouldCollapseSpeaker(plainA, monoA)).toBe(false);
        expect(shouldCollapseSpeaker(monoA, plainA)).toBe(false);
        expect(shouldCollapseSpeaker(monoA, otherSpeaker)).toBe(false);
        expect(shouldCollapseSpeaker(monoA, stage)).toBe(false);
    });

    it('parses unbracketed channel suffixes like OS/VO/混响 without misfiring on Latin names', () => {
        expect(parseScriptLine('范评 (张萍儿) OS：我的确已经死了')).toEqual({
            kind: 'speech',
            speaker: '范评',
            speakerNote: '张萍儿 · OS',
            speakerAnnotations: [
                { kind: 'paren', text: '张萍儿' },
                { kind: 'tag', text: 'OS' },
            ],
            body: '我的确已经死了',
            segments: [{ type: 'speech', text: '我的确已经死了', start: 0, end: 7 }],
        });
        expect(parseScriptLine('范评(张萍儿)os：我的确已经死了')).toMatchObject({
            speaker: '范评',
            speakerNote: '张萍儿 · OS',
            speakerAnnotations: [
                { kind: 'paren', text: '张萍儿' },
                { kind: 'tag', text: 'OS' },
            ],
            body: '我的确已经死了',
        });
        expect(parseScriptLine('范评 OS：我的确已经死了')).toMatchObject({
            speaker: '范评',
            speakerAnnotations: [{ kind: 'tag', text: 'OS' }],
            body: '我的确已经死了',
        });
        expect(parseScriptLine('范评OS：我的确已经死了')).toMatchObject({
            speaker: '范评',
            speakerAnnotations: [{ kind: 'tag', text: 'OS' }],
            body: '我的确已经死了',
        });
        expect(parseScriptLine('范评 混响：喂？')).toMatchObject({
            speaker: '范评',
            speakerAnnotations: [{ kind: 'tag', text: '混响' }],
            body: '喂？',
        });
        expect(parseScriptLine('范评 (张萍儿) 独白：那约莫是清明')).toMatchObject({
            speaker: '范评',
            speakerAnnotations: [
                { kind: 'paren', text: '张萍儿' },
                { kind: 'tag', text: '独白' },
            ],
            body: '那约莫是清明',
        });
        expect(parseScriptLine('范评 OS（低声）：我的确已经死了')).toMatchObject({
            speaker: '范评',
            speakerAnnotations: [
                { kind: 'tag', text: 'OS' },
                { kind: 'paren', text: '低声' },
            ],
            body: '我的确已经死了',
        });
        expect(parseScriptLine('【范评】OS：我的确已经死了')).toMatchObject({
            speaker: '范评',
            speakerAnnotations: [{ kind: 'tag', text: 'OS' }],
            body: '我的确已经死了',
        });
        expect(parseScriptLine('【范评】（张萍儿）OS：我的确已经死了')).toMatchObject({
            speaker: '范评',
            speakerAnnotations: [
                { kind: 'paren', text: '张萍儿' },
                { kind: 'tag', text: 'OS' },
            ],
            body: '我的确已经死了',
        });
        expect(parseScriptLine('Alice OS: Hello')).toMatchObject({
            speaker: 'Alice',
            speakerAnnotations: [{ kind: 'tag', text: 'OS' }],
            body: 'Hello',
        });

        expect(parseScriptLine('Carlos: Hello')).toMatchObject({ speaker: 'Carlos', speakerAnnotations: [], body: 'Hello' });
        expect(parseScriptLine('Bravo: Hello')).toMatchObject({ speaker: 'Bravo', speakerAnnotations: [], body: 'Hello' });
        expect(parseScriptLine('iOS: Hello')).toMatchObject({ speaker: 'iOS', speakerAnnotations: [], body: 'Hello' });
        expect(parseScriptLine('OS：我的确已经死了')).toMatchObject({ speaker: 'OS', speakerAnnotations: [], body: '我的确已经死了' });
        expect(parseScriptLine('独白：那约莫是清明')).toMatchObject({ speaker: '独白', speakerAnnotations: [], body: '那约莫是清明' });
    });

    it('classifies inner voice / monologue / OS cues distinctly from spoken dialogue', () => {
        expect(isInnerVoiceSpeaker(parseScriptLine('范评 (张萍儿) OS：我的确已经死了'))).toBe(true);
        expect(isInnerVoiceSpeaker(parseScriptLine('范评 【独白】：那约莫是清明'))).toBe(true);
        expect(isInnerVoiceSpeaker(parseScriptLine('范评（内心）：别回头'))).toBe(true);
        expect(isInnerVoiceSpeaker(parseScriptLine('范评 回忆：那年冬天'))).toBe(true);
        expect(isInnerVoiceSpeaker(parseScriptLine('独白：夜色深了'))).toBe(true);
        expect(isInnerVoiceSpeaker(parseScriptLine('Alice VO: Keep quiet'))).toBe(true);

        expect(isInnerVoiceSpeaker(parseScriptLine('范评（张萍儿）：我……'))).toBe(false);
        expect(isInnerVoiceSpeaker(parseScriptLine('陆沉（轻笑）：你终于来了'))).toBe(false);
        expect(isInnerVoiceSpeaker(parseScriptLine('范评[电话音]：喂？'))).toBe(false);
        expect(isInnerVoiceSpeaker(parseScriptLine('旁白：夜风拂过'))).toBe(false);
        expect(isInnerVoiceSpeaker(parseScriptLine('（脚步声）'))).toBe(false);
    });
});

describe('Script layout history & window size', () => {
    it('supports extended history windows for review mode', () => {
        const lines = Array.from({ length: 15 }, (_, index) => cue(`句${index}`, index, index + 0.5));
        const timeline = buildTimeline(lines);
        expect(visibleCues(timeline, 14.2, null, 0, 11).indices).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
        expect(visibleCues(timeline, 14.2, null, 0, 2).indices).toEqual([12, 13, 14]);
    });
});

describe('Nocturnal window lighting & palette helpers', () => {
    it('resolves curated night and daylight palettes and integrates cover atmosphere only in daylight', () => {
        const night = resolveRoomPalette(false);
        expect(night.isDaylight).toBe(false);
        expect(night.beamWarm[0]).toBeGreaterThan(night.beamWarm[2]);

        const day = resolveRoomPalette(true);
        expect(day.isDaylight).toBe(true);
        expect(day.wallMid[0]).toBeGreaterThan(0.85);
        expect(day.wallShadow[0]).toBeGreaterThan(0.80);
        expect(day.waveGlowCss).toBe('transparent');
        expect(day.haloInnerCss.endsWith('/ 0)')).toBe(true);
        expect(day.haloOuterCss.endsWith('/ 0)')).toBe(true);

        const whiteAtmos = deriveCoverAtmosphere([1, 1, 1], [0.95, 0.96, 0.98]);
        expect(Math.min(...whiteAtmos.mistA, ...whiteAtmos.mistB, ...whiteAtmos.mistC)).toBeGreaterThan(0.72);
        const whiteInkLuma = 0.2126 * whiteAtmos.inkAccent[0] + 0.7152 * whiteAtmos.inkAccent[1] + 0.0722 * whiteAtmos.inkAccent[2];
        expect(whiteInkLuma).toBeLessThanOrEqual(0.43);

        const dualPixels = new Uint8Array(16 * 16 * 4);
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                const i = (y * 16 + x) * 4;
                if (x < 8) {
                    dualPixels[i] = 48;
                    dualPixels[i + 1] = 112;
                    dualPixels[i + 2] = 196;
                } else {
                    dualPixels[i] = 218;
                    dualPixels[i + 1] = 126;
                    dualPixels[i + 2] = 74;
                }
                dualPixels[i + 3] = 255;
            }
        }
        const extracted = extractCoverToneFromPixels(dualPixels, 16, 16);
        expect(extracted).not.toBeNull();
        expect(extracted!.mistA[2]).toBeGreaterThan(extracted!.mistA[0]);
        expect(extracted!.mistB[0]).toBeGreaterThan(extracted!.mistB[2]);
        expect(extractCoverToneFromPixels(new Uint8Array(16 * 16 * 4), 16, 16)).toBeNull();

        const dayWithCover = resolveRoomPalette(true, extracted);
        expect(dayWithCover.mistA).toEqual(extracted!.mistA);
        expect(dayWithCover.mistB).toEqual(extracted!.mistB);
        expect(dayWithCover.mistC).toEqual(extracted!.mistC);
        expect(dayWithCover.speakerCss).not.toBe(day.speakerCss);
        expect(dayWithCover.coverShadowCss).not.toBe(day.coverShadowCss);

        const nightWithCover = resolveRoomPalette(false, extracted);
        expect(nightWithCover.speakerCss).toBe(night.speakerCss);
    });

    it('mirrors spotlight symmetrically, preserves dark corners, drifts over time, and breathes with audio', () => {
        expect(SPOTLIGHT_LIGHT.originX).toBeGreaterThan(1);
        const normal = sampleSpotlight2D(0.76, 0.24, 2.5, false, 0.2);
        const mirrored = sampleSpotlight2D(0.24, 0.24, 2.5, true, 0.2);
        expect(mirrored).toBeCloseTo(normal, 5);
        expect(createSpotlightSampler(2.5, false, 0.2)(0.76, 0.24)).toBeCloseTo(normal, 6);

        // 灯口高光 vs 左上/左下/右下暗角 vs 左中台词区柔光
        expect(sampleSpotlight2D(0.94, 0.06, 4.2, false, 0.2)).toBeGreaterThan(0.45);
        expect(sampleSpotlight2D(0.04, 0.04, 4.2, false, 0.2)).toBeLessThan(0.08);
        expect(sampleSpotlight2D(0.04, 0.96, 4.2, false, 0.2)).toBeLessThan(0.08);
        expect(sampleSpotlight2D(0.96, 0.96, 4.2, false, 0.2)).toBeLessThan(0.08);
        const lyricZone = sampleSpotlight2D(0.38, 0.51, 4.2, false, 0.2);
        expect(lyricZone).toBeGreaterThan(0.25);
        expect(lyricZone).toBeLessThan(0.75);

        // 不同时间戳下光束射线与慢摆产生动态漂移，而暗角保持稳定暗场
        const t0 = sampleSpotlight2D(0.80, 0.18, 0, false, 0.2);
        const t35 = sampleSpotlight2D(0.80, 0.18, 3.5, false, 0.2);
        const t70 = sampleSpotlight2D(0.80, 0.18, 7.0, false, 0.2);
        expect(Math.max(Math.abs(t0 - t35), Math.abs(t35 - t70))).toBeGreaterThan(0.02);
        expect(sampleSpotlight2D(0.04, 0.96, 7.0, false, 0.2)).toBeLessThan(0.08);

        // 人声呼吸强度在非饱和区单调增益
        const b0 = sampleSpotlight2D(0.58, 0.36, 4.2, false, 0);
        const b5 = sampleSpotlight2D(0.58, 0.36, 4.2, false, 0.5);
        const b10 = sampleSpotlight2D(0.58, 0.36, 4.2, false, 1.0);
        expect(b5).toBeGreaterThan(b0);
        expect(b10).toBeGreaterThan(b5);

        expect(windowHistory(0, 0.72)).toEqual({ scale: 1, opacity: 1, blur: 0 });
        expect(windowHistory(1, 0.72)).toEqual({ scale: 0.78, opacity: 0.46, blur: 0.35 });
        expect(windowHistory(2, 0.72)).toMatchObject({ opacity: 0.31, blur: 0.87 });
    });
});

describe('Focal cue window', () => {
    it('holds the focal cue through gaps and never reverts on overlapping cues', () => {
        const timeline = buildTimeline([cue('A', 0, 4), cue('B', 3, 5), cue('C', 8, 9)]);
        expect(visibleFocalCues(timeline, -1, null)).toEqual({ started: 0, anchor: -1, indices: [] });
        expect(visibleFocalCues(timeline, 2, null)).toEqual({ started: 1, anchor: 0, indices: [0] });
        expect(visibleFocalCues(timeline, 3, null)).toEqual({ started: 2, anchor: 1, indices: [0, 1] });
        expect(visibleFocalCues(timeline, 4.5, null).anchor).toBe(1);
        expect(visibleFocalCues(timeline, 6.5, null)).toEqual({ started: 2, anchor: 1, indices: [0, 1] });
        expect(visibleFocalCues(timeline, 8, null)).toEqual({ started: 3, anchor: 2, indices: [0, 1, 2] });
    });

    it('keeps the later cue focal after an earlier overlapping cue ends', () => {
        const timeline = buildTimeline([cue('长', 0, 10), cue('短', 2, 4)]);
        expect(visibleFocalCues(timeline, 3, null).anchor).toBe(1);
        expect(visibleFocalCues(timeline, 5, null).anchor).toBe(1);
        expect(visibleFocalCues(timeline, 11, null).anchor).toBe(1);
    });

    it('limits history and clamps the review anchor', () => {
        const timeline = buildTimeline(Array.from({ length: 10 }, (_, index) => cue(`句${index}`, index, index + 0.5)));
        expect(visibleFocalCues(timeline, 9.2, null, 2).indices).toEqual([7, 8, 9]);
        expect(visibleFocalCues(timeline, 9.2, 3, 2)).toMatchObject({ anchor: 3, indices: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
        expect(visibleFocalCues(timeline, 9.2, 99, 2).anchor).toBe(9);
        expect(visibleFocalCues(timeline, 9.2, -2, 2).anchor).toBe(0);
    });

    it('handles empty timelines, pre-start review indices, and simultaneous cues', () => {
        expect(visibleFocalCues(buildTimeline([]), 5, null)).toEqual({ started: 0, anchor: -1, indices: [] });
        const timeline = buildTimeline([cue('甲', 2, 5), cue('乙', 2, 6), cue('丙', 6, 8)]);
        expect(visibleFocalCues(timeline, 1, 2)).toEqual({ started: 0, anchor: -1, indices: [] });
        expect(visibleFocalCues(timeline, 2, null)).toEqual({ started: 2, anchor: 1, indices: [0, 1] });
    });
});

describe('Focal cue glow', () => {
    it('lights the active cue from its first frame and holds it through gaps', () => {
        expect(focalCueGlow(3, 4, 8, true)).toBe(0);
        expect(focalCueGlow(4, 4, 8, true)).toBeCloseTo(0.58);
        expect(focalCueGlow(4.14, 4, 8, true)).toBeCloseTo(0.79);
        expect(focalCueGlow(4.28, 4, 8, true)).toBeCloseTo(1);
        expect(focalCueGlow(6, 4, 8, true)).toBe(1);
    });

    it('fades the previous cue after handoff on the glow tail', () => {
        expect(focalCueGlow(7.9, 4, 8, false)).toBe(0);
        expect(focalCueGlow(8, 4, 8, false)).toBeCloseTo(1);
        expect(focalCueGlow(8.3, 4, 8, false)).toBeCloseTo(0.5);
        expect(focalCueGlow(8.6, 4, 8, false)).toBeCloseTo(0, 6);
        expect(focalCueGlow(8.7, 4, 8, false)).toBe(0);
        expect(focalCueGlow(5, 4, 4, false)).toBe(0);
        expect(focalCueGlow(9, 4, Infinity, false)).toBe(0);
        expect(focalCueGlow(8.1, 4, 8, false, false, 0)).toBe(0);
    });

    it('is binary in static mode', () => {
        expect(focalCueGlow(0, 4, 8, true, true)).toBe(1);
        expect(focalCueGlow(0, 4, 8, false, true)).toBe(0);
    });
});

describe('Script per-line track layout & scale spring', () => {
    it('exports an overdamped Monet scale spring easing curve', () => {
        expect(MONET_SCALE_MS).toBe(720);
        expect(MONET_SCALE_EASE.startsWith('linear(')).toBe(true);
        const stops = MONET_SCALE_EASE.slice(7, -1).split(',').map(v => Number(v.trim()));
        expect(stops).toHaveLength(33);
        expect(stops[0]).toBe(0);
        expect(stops.at(-1)).toBe(1);
        for (let i = 1; i < stops.length; i++) expect(stops[i]).toBeGreaterThanOrEqual(stops[i - 1]);
    });

    it('handles empty or invalid track layout inputs safely', () => {
        expect(computeScriptTrackLayout({ items: [], anchorPos: 0, viewportHeight: 800, fontPx: 36, compact: false, isReview: false })).toEqual({
            positions: [],
            waveformY: null,
            fitsMask: true,
        });
        expect(computeScriptTrackLayout({ items: [{ isActive: true, sameSpeaker: false, height: 60, lineCenterOffset: 30 }], anchorPos: 0, viewportHeight: 0, fontPx: 36, compact: false, isReview: false }).positions).toEqual([]);
    });

    it('keeps monolingual and bilingual focal lyric baseline aligned while shifting only the waveform', () => {
        const prev = { isActive: false, sameSpeaker: false, height: 48, lineCenterOffset: 24 };
        const mono = { isActive: true, sameSpeaker: false, height: 60, lineCenterOffset: 30 };
        const bi = { isActive: true, sameSpeaker: false, height: 100, lineCenterOffset: 30 };

        const monoLayout = computeScriptTrackLayout({
            items: [prev, mono],
            anchorPos: 1,
            viewportHeight: 800,
            fontPx: 40,
            compact: false,
            isReview: false,
            waveHeight: 56,
            waveGap: 29,
        });
        const biLayout = computeScriptTrackLayout({
            items: [prev, bi],
            anchorPos: 1,
            viewportHeight: 800,
            fontPx: 40,
            compact: false,
            isReview: false,
            waveHeight: 56,
            waveGap: 29,
        });

        expect(monoLayout.fitsMask).toBe(true);
        expect(biLayout.fitsMask).toBe(true);
        expect(monoLayout.positions[1]).toBe(biLayout.positions[1]);
        expect(monoLayout.positions[0]).toBe(biLayout.positions[0]);
        expect(biLayout.waveformY! - monoLayout.waveformY!).toBe(40);
        expect(resolveScriptGap(prev, mono, 40)).toBeCloseTo(24.8);
        expect(resolveScriptGap(prev, { ...mono, sameSpeaker: true }, 40)).toBeCloseTo(15.2);
    });

    it('lays out review rows above and below anchor without waveform and clamps tight viewports safely', () => {
        const items = [
            { isActive: false, sameSpeaker: false, height: 40, lineCenterOffset: 20 },
            { isActive: true, sameSpeaker: false, height: 80, lineCenterOffset: 40 },
            { isActive: false, sameSpeaker: true, height: 40, lineCenterOffset: 20 },
        ];
        const reviewLayout = computeScriptTrackLayout({
            items,
            anchorPos: 1,
            viewportHeight: 600,
            fontPx: 30,
            compact: false,
            isReview: true,
            waveHeight: 56,
            waveGap: 24,
        });
        expect(reviewLayout.waveformY).toBeNull();
        expect(reviewLayout.positions).toEqual([198, 260, 358]);

        const tightWave = computeScriptTrackLayout({
            items: [{ isActive: true, sameSpeaker: false, height: 220, lineCenterOffset: 110 }],
            anchorPos: 0,
            viewportHeight: 300,
            fontPx: 28,
            compact: true,
            isReview: false,
            waveHeight: 28,
            waveGap: 14,
        });
        expect(tightWave.fitsMask).toBe(false);
        expect(tightWave.positions[0]).toBe(38);
        expect(tightWave.waveformY).toBe(272);
    });

    it('clears the outgoing cue bottom + gap when resolving incoming cue start Y', () => {
        expect(resolveEnterStartY({ targetY: 420, fontPx: 36, viewportHeight: 900, direction: 1 })).toBe(446);
        expect(resolveEnterStartY({ targetY: 180, fontPx: 36, viewportHeight: 900, direction: -1 })).toBe(154);
        expect(resolveEnterStartY({
            targetY: 420,
            fontPx: 36,
            viewportHeight: 900,
            direction: 1,
            prevTop: 420,
            prevHeight: 96,
            gap: 22,
        })).toBe(538);
        expect(resolveEnterStartY({
            targetY: 420,
            fontPx: 36,
            viewportHeight: 900,
            direction: 1,
            prevTop: 420,
            prevHeight: 320,
            gap: 22,
        })).toBe(636);
    });

    it('resolves audio-drama episodes, regular songs, deduplication, and empty fallback safely', () => {
        expect(resolveScriptTrackMeta({ title: '01.买两条鱼', album: '蝴蝶光晕', artist: '原创', kind: 'episode' })).toEqual({
            isEpisode: true,
            work: '蝴蝶光晕',
            author: '原创',
            episode: '01.买两条鱼',
            episodeIndex: '01',
            episodeTitle: '买两条鱼',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '情感预告', album: '蝴蝶光晕', artist: '原创', kind: 'episode' })).toEqual({
            isEpisode: true,
            work: '蝴蝶光晕',
            author: '原创',
            episode: '情感预告',
            episodeIndex: '',
            episodeTitle: '情感预告',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '第一集', album: '蛊不知', artist: '可以ke1' })).toEqual({
            isEpisode: true,
            work: '蛊不知',
            author: '可以ke1',
            episode: '第一集',
            episodeIndex: '',
            episodeTitle: '第一集',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '第一集：端午桥边', album: '蛊不知', artist: '可以ke1' })).toEqual({
            isEpisode: true,
            work: '蛊不知',
            author: '可以ke1',
            episode: '第一集：端午桥边',
            episodeIndex: '第一集',
            episodeTitle: '端午桥边',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '预告', album: '白昼流星', artist: '夏慕青 / 苏俏' })).toEqual({
            isEpisode: true,
            work: '白昼流星',
            author: '夏慕青 / 苏俏',
            episode: '预告',
            episodeIndex: '',
            episodeTitle: '预告',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: 'EP01 雨夜', album: 'Starlight', artist: 'Cast' })).toEqual({
            isEpisode: true,
            work: 'Starlight',
            author: 'Cast',
            episode: 'EP01 雨夜',
            episodeIndex: 'EP01',
            episodeTitle: '雨夜',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '晚安语音', album: '蝴蝶光晕', artist: '原创', kind: 'episode' })).toEqual({
            isEpisode: true,
            work: '蝴蝶光晕',
            author: '原创',
            episode: '晚安语音',
            episodeIndex: '',
            episodeTitle: '晚安语音',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '情感预告', album: '情感预告', artist: '原创', kind: 'episode' })).toEqual({
            isEpisode: false,
            work: '情感预告',
            author: '原创',
            episode: '',
            episodeIndex: '',
            episodeTitle: '',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '第一集', album: '某作品', artist: '作者', kind: 'video' })).toEqual({
            isEpisode: false,
            work: '第一集',
            author: '作者',
            episode: '《某作品》',
            episodeIndex: '',
            episodeTitle: '《某作品》',
            isFallback: false,
        });

        expect(resolveScriptTrackMeta({ title: '疑心病', album: '从小到大', artist: '任然' })).toEqual({
            isEpisode: false,
            work: '疑心病',
            author: '任然',
            episode: '《从小到大》',
            episodeIndex: '',
            episodeTitle: '《从小到大》',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '疑心病', album: '《从小到大》', artist: '任然' })).toEqual({
            isEpisode: false,
            work: '疑心病',
            author: '任然',
            episode: '《从小到大》',
            episodeIndex: '',
            episodeTitle: '《从小到大》',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '疑心病', album: '疑心病', artist: '任然' })).toEqual({
            isEpisode: false,
            work: '疑心病',
            author: '任然',
            episode: '',
            episodeIndex: '',
            episodeTitle: '',
            isFallback: false,
        });
        expect(resolveScriptTrackMeta({ title: '第一集', album: '蛊不知', artist: '蛊不知' })).toEqual({
            isEpisode: true,
            work: '蛊不知',
            author: '',
            episode: '第一集',
            episodeIndex: '',
            episodeTitle: '第一集',
            isFallback: false,
        });

        expect(resolveScriptTrackMeta({ title: '情感预告', album: '蝴蝶光晕', artist: '原创' }).isEpisode).toBe(true);
        expect(resolveScriptTrackMeta({ title: '杀青花絮', album: '蝴蝶光晕', artist: '原创' }).isEpisode).toBe(true);
        expect(resolveScriptTrackMeta({ title: '七夕小剧场', album: '蝴蝶光晕', artist: '原创' }).isEpisode).toBe(true);
        expect(resolveScriptTrackMeta({ title: '角色PV', album: '蝴蝶光晕', artist: '原创' }).isEpisode).toBe(true);
        expect(resolveScriptTrackMeta({ title: '完结FT', album: '蝴蝶光晕', artist: '原创' }).isEpisode).toBe(true);
        expect(resolveScriptTrackMeta({ title: '爱的预告', album: '某专辑', artist: '歌手' }).isEpisode).toBe(false);
        expect(resolveScriptTrackMeta({ title: '第一天', album: '完美的一天', artist: '孙燕姿' }).isEpisode).toBe(false);
        expect(resolveScriptTrackMeta({ title: 'GIFT', album: 'Album', artist: 'Artist' }).isEpisode).toBe(false);
        expect(resolveScriptTrackMeta({ title: 'DRIFT', album: 'Album', artist: 'Artist' }).isEpisode).toBe(false);
        expect(resolveScriptTrackMeta({ title: 'ft. Jay', album: 'Album', artist: 'Artist' }).isEpisode).toBe(false);

        expect(resolveScriptTrackMeta({}, '等待对白开始')).toEqual({
            isEpisode: false,
            work: '等待对白开始',
            author: '',
            episode: '',
            episodeIndex: '',
            episodeTitle: '',
            isFallback: true,
        });
    });
});
