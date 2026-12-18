import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    DESKTOP_LYRIC_DEFAULTS,
    computeLyricOffsetSample,
    normalizeDesktopLyricConfig,
    prepareDesktopLyricTrack,
    resolveDesktopLyricDisplay,
    resolveDesktopPalette,
} from '../../../dev/folium/libretto/desktopLyricModel.mjs';

const line = (fullText: string, startTime: number, endTime: number, translation?: string) => ({
    fullText,
    startTime,
    endTime,
    ...(translation ? { translation } : {}),
});

describe('desktopLyricModel', () => {
    it('normalizes and clamps desktop lyric config with transparent 2-line defaults', () => {
        expect(normalizeDesktopLyricConfig(null)).toEqual(DESKTOP_LYRIC_DEFAULTS);
        expect(normalizeDesktopLyricConfig({
            visible: true,
            locked: true,
            surface: 'transparent',
            lines: 1,
            fontSize: 99,
            width: 120,
            opacity: 0.1,
            themeMode: 'daylight',
            showTranslation: false,
            alwaysOnTop: false,
        })).toEqual({
            visible: true,
            locked: true,
            surface: 'transparent',
            lines: 1,
            fontSize: 40,
            width: 360,
            opacity: 0.45,
            themeMode: 'daylight',
            showTranslation: false,
            alwaysOnTop: false,
        });
    });

    it('defaults to a transparent surface and preserves explicit card settings', () => {
        expect(DESKTOP_LYRIC_DEFAULTS.surface).toBe('transparent');
        for (const config of [null, undefined, { surface: 'invalid' }]) {
            expect(normalizeDesktopLyricConfig(config).surface).toBe('transparent');
        }
        expect(normalizeDesktopLyricConfig({ surface: 'card' }).surface).toBe('card');
        expect(resolveDesktopPalette(false).surface).toBe('transparent');
    });

    it('renders non-spoiler 2-line broadcast-drama rows and collapses repeated speaker only on bottom row', () => {
        const track = prepareDesktopLyricTrack([
            line('沈清秋（轻笑）：好久不见。', 2, 6, 'Long time no see.'),
            line('沈清秋（轻笑）：你还好吗？', 6, 10),
            line('【洛冰河】OS：师尊……', 10, 14),
            line('（门扉轻响）', 14, 17),
        ]);

        expect(resolveDesktopLyricDisplay(track, 1, { lineCount: 2 })).toEqual({
            status: 'waiting',
            activeIndex: -1,
            nextStartTime: 2,
            rows: [],
        });

        const first = resolveDesktopLyricDisplay(track, 3, { lineCount: 2 });
        expect(first.status).toBe('ready');
        expect(first.nextStartTime).toBe(6);
        expect(first.rows.map(r => r.state)).toEqual(['active']);
        expect(first.rows[0].collapseSpeaker).toBe(false);
        expect(first.rows[0].cue.parsed.speaker).toBe('沈清秋');
        expect(first.rows[0].cue.parsed.speakerAnnotations).toEqual([{ kind: 'paren', text: '轻笑' }]);

        const second = resolveDesktopLyricDisplay(track, 7, { lineCount: 2 });
        expect(second.nextStartTime).toBe(10);
        expect(second.rows.map(r => r.state)).toEqual(['past', 'active']);
        expect(second.rows[0].collapseSpeaker).toBe(false);
        expect(second.rows[1].collapseSpeaker).toBe(true);

        const third = resolveDesktopLyricDisplay(track, 11, { lineCount: 2 });
        expect(third.rows[0].cue.parsed.speaker).toBe('沈清秋');
        expect(third.rows[1].collapseSpeaker).toBe(false);
        expect(third.rows[1].cue.parsed.speaker).toBe('洛冰河');
        expect(third.rows[1].cue.innerVoice).toBe(true);

        const stageCue = resolveDesktopLyricDisplay(track, 15, { lineCount: 2 });
        expect(stageCue.nextStartTime).toBeNull();
        expect(stageCue.rows[1].cue.parsed.kind).toBe('stage');

        const singleLine = resolveDesktopLyricDisplay(track, 7, { lineCount: 1 });
        expect(singleLine.rows.map(r => r.state)).toEqual(['active']);
        expect(singleLine.rows[0].collapseSpeaker).toBe(false);
    });

    it('derives night/daylight card and transparent palettes consistently', () => {
        const nightCard = resolveDesktopPalette(false, 'follow', 'card', 0.9);
        expect(nightCard.isDaylight).toBe(false);
        expect(nightCard.surface).toBe('card');
        expect(nightCard.cardBg).toBe('rgb(14 16 21 / 0.9)');

        const daylightOverride = resolveDesktopPalette(false, 'daylight', 'card', 0.85);
        expect(daylightOverride.isDaylight).toBe(true);
        expect(daylightOverride.cardBg).toBe('rgb(242 237 229 / 0.85)');

        const transparentNight = resolveDesktopPalette(true, 'night', 'transparent', 0.9);
        expect(transparentNight.isDaylight).toBe(false);
        expect(transparentNight.surface).toBe('transparent');
        expect(transparentNight.cardBg).toBe('transparent');
    });

    it('validates lyric offset samples', () => {
        expect(computeLyricOffsetSample(12.3456, 12.1)).toBe(0.246);
        expect(computeLyricOffsetSample(NaN, 12)).toBeNull();
        expect(computeLyricOffsetSample(120, 10)).toBeNull();
    });

    it('uses valid Folium RPC names in main.cjs and desktopLyricClient.mjs', () => {
        const rpcPattern = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
        const modDir = path.resolve(__dirname, '../../../dev/folium/libretto');
        const names = [];
        for (const file of ['main.cjs', 'desktopLyricClient.mjs']) {
            const text = fs.readFileSync(path.join(modDir, file), 'utf8');
            for (const match of text.matchAll(/\brpc\.(?:handle|send|call|on)\(\s*['"]([^'"]+)['"]/g)) {
                names.push(match[1]);
            }
        }
        expect(names.length).toBeGreaterThanOrEqual(20);
        for (const name of names) {
            expect(name, `invalid RPC name: ${name}`).toMatch(rpcPattern);
        }
    });
});
