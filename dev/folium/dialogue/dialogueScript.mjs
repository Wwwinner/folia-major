// 广播剧台词语义解析：识别角色名、括号神态、整行舞台提示与行内动作提示。
const STAGE_PAIRS = [
    ['（', '）'],
    ['(', ')'],
    ['【', '】'],
    ['[', ']'],
    ['〔', '〕'],
];

const HAS_LETTER_OR_HAN = /[\p{L}\p{Script=Han}]/u;
const HAS_NON_ASCII = /[^\x00-\x7F]/;
const SENTENCE_PUNCTUATION = /[。！？!?，,；;]/;
const URL_SCHEME = /^(?:https?|ftp|mailto|file)$/i;

const NOTE_UNIT_SRC = '(?:（[^（）]{1,16}）|\\([^()]{1,16}\\)|【[^【】]{1,16}】|\\[[^[\\]]{1,16}\\]|〔[^〔〕]{1,16}〕)';
const NOTE_UNIT_RE = new RegExp(NOTE_UNIT_SRC, 'g');
const BARE_TAG_EN_SRC = '(?:[Oo][Ss]|[Oo]\\.[Ss]\\.?|[Vv][Oo]|[Vv]\\.[Oo]\\.?)';
const BARE_TAG_ZH_SRC = '(?:内心独白|独白|内心|混响|电话音|画外音|回忆)';
const BARE_TAG_SRC = `(?:${BARE_TAG_EN_SRC}|${BARE_TAG_ZH_SRC})`;
const TRAILING_SPACED_BARE_TAG_RE = new RegExp(`^(.+?)\\s+(${BARE_TAG_SRC})$`);
const TRAILING_CJK_EN_TAG_RE = new RegExp(`^(.+?\\p{Script=Han})(${BARE_TAG_EN_SRC})$`, 'u');

const BRACKET_NOTE_SPEAKER_RE = new RegExp(
    `^(?:【([^【】]{1,14})】|\\[([^\\[\\]]{1,14})\\]|〔([^〔〕]{1,14})〕)(?:((?:\\s*${NOTE_UNIT_SRC}){1,2})(?:\\s*(${BARE_TAG_SRC}))?|\\s*(${BARE_TAG_SRC}))\\s*[:：]\\s*(.+)$`,
    's',
);
const BRACKET_SPEAKER_RE = /^(?:【([^【】]{1,14})】|\[([^[\]]{1,14})\]|〔([^〔〕]{1,14})〕)\s*(?:[:：]\s*)?(.+)$/s;
const COLON_SPEAKER_RE = new RegExp(
    `^([^\\s:：()（）【】[\\]〔〕][^:：()（）【】[\\]〔〕]{0,13}?)(?:((?:\\s*${NOTE_UNIT_SRC}){1,2})(?:\\s*(${BARE_TAG_SRC}))?)?\\s*([:：])(\\s*)(.+)$`,
    's',
);
const INLINE_ASIDE_RE = /（[^（）]{1,40}）|\([^()]{1,40}\)|【[^【】]{1,24}】|\[[^[\]]{1,24}\]|〔[^〔〕]{1,24}〕/g;

function normalizeBareTag(rawTag) {
    const trimmed = rawTag ? rawTag.trim() : '';
    if (!trimmed) return null;
    return /^[a-z.]+$/i.test(trimmed) ? trimmed.toUpperCase() : trimmed;
}

function splitTrailingBareTag(rawSpeaker) {
    const spaced = rawSpeaker.match(TRAILING_SPACED_BARE_TAG_RE);
    if (spaced) {
        return { speaker: spaced[1].trim(), tag: normalizeBareTag(spaced[2]) };
    }
    const cjkAttached = rawSpeaker.match(TRAILING_CJK_EN_TAG_RE);
    if (cjkAttached) {
        return { speaker: cjkAttached[1].trim(), tag: normalizeBareTag(cjkAttached[2]) };
    }
    return { speaker: rawSpeaker.trim(), tag: null };
}

function parseSpeakerAnnotations(rawNotes) {
    if (!rawNotes) return [];
    const items = [];
    NOTE_UNIT_RE.lastIndex = 0;
    for (const match of rawNotes.matchAll(NOTE_UNIT_RE)) {
        const token = match[0];
        const open = token[0];
        const inner = token.slice(1, -1).trim();
        if (!inner) continue;
        const kind = open === '（' || open === '(' ? 'paren' : 'tag';
        items.push({ kind, text: inner });
    }
    return items;
}

function joinSpeakerNote(annotations) {
    return annotations.length ? annotations.map(item => item.text).join(' · ') : null;
}

function annotationKey(parsed) {
    const list = parsed?.speakerAnnotations;
    if (Array.isArray(list)) return list.map(item => `${item.kind}:${item.text}`).join('|');
    return parsed?.speakerNote ?? '';
}

function isStageOnly(trimmed) {
    for (const [open, close] of STAGE_PAIRS) {
        if (!trimmed.startsWith(open) || !trimmed.endsWith(close)) continue;
        const inner = trimmed.slice(open.length, trimmed.length - close.length);
        if (!inner.trim() || inner.includes(open) || inner.includes(close)) continue;
        return true;
    }
    return false;
}

export function splitAsideSegments(body) {
    if (!body) return [];
    const segments = [];
    let cursor = 0;
    INLINE_ASIDE_RE.lastIndex = 0;
    for (const match of body.matchAll(INLINE_ASIDE_RE)) {
        const start = match.index;
        const text = match[0];
        if (start > cursor) {
            segments.push({ type: 'speech', text: body.slice(cursor, start), start: cursor, end: start });
        }
        const inner = text.slice(1, -1).trim();
        segments.push({
            type: inner ? 'aside' : 'speech',
            text,
            start,
            end: start + text.length,
        });
        cursor = start + text.length;
    }
    if (cursor < body.length) {
        segments.push({ type: 'speech', text: body.slice(cursor), start: cursor, end: body.length });
    }
    return segments;
}

export function plainScriptLine(rawText) {
    const text = typeof rawText === 'string' ? rawText : '';
    return {
        kind: 'speech',
        speaker: null,
        speakerNote: null,
        speakerAnnotations: [],
        body: text,
        segments: text ? [{ type: 'speech', text, start: 0, end: text.length }] : [],
    };
}

export function parseScriptLine(rawText) {
    const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
    if (!trimmed) return plainScriptLine('');

    if (isStageOnly(trimmed)) {
        return {
            kind: 'stage',
            speaker: null,
            speakerNote: null,
            speakerAnnotations: [],
            body: trimmed,
            segments: [{ type: 'aside', text: trimmed, start: 0, end: trimmed.length }],
        };
    }

    const bracketNoteMatch = trimmed.match(BRACKET_NOTE_SPEAKER_RE);
    if (bracketNoteMatch) {
        const speaker = (bracketNoteMatch[1] ?? bracketNoteMatch[2] ?? bracketNoteMatch[3] ?? '').trim();
        const speakerAnnotations = parseSpeakerAnnotations(bracketNoteMatch[4]);
        const bareTag = normalizeBareTag(bracketNoteMatch[5] ?? bracketNoteMatch[6]);
        if (bareTag) speakerAnnotations.push({ kind: 'tag', text: bareTag });
        const speakerNote = joinSpeakerNote(speakerAnnotations);
        const body = (bracketNoteMatch[7] ?? '').trim();
        if (speaker && body && HAS_LETTER_OR_HAN.test(speaker) && !SENTENCE_PUNCTUATION.test(speaker)) {
            return {
                kind: 'speech',
                speaker,
                speakerNote,
                speakerAnnotations,
                body,
                segments: splitAsideSegments(body),
            };
        }
    }

    const bracketMatch = trimmed.match(BRACKET_SPEAKER_RE);
    if (bracketMatch) {
        const speaker = (bracketMatch[1] ?? bracketMatch[2] ?? bracketMatch[3] ?? '').trim();
        const body = (bracketMatch[4] ?? '').trim();
        if (speaker && body && HAS_LETTER_OR_HAN.test(speaker) && !SENTENCE_PUNCTUATION.test(speaker)) {
            return {
                kind: 'speech',
                speaker,
                speakerNote: null,
                speakerAnnotations: [],
                body,
                segments: splitAsideSegments(body),
            };
        }
    }

    const colonMatch = trimmed.match(COLON_SPEAKER_RE);
    if (colonMatch) {
        const { speaker, tag: leadingTag } = splitTrailingBareTag(colonMatch[1].trim());
        const speakerAnnotations = [];
        if (leadingTag) speakerAnnotations.push({ kind: 'tag', text: leadingTag });
        speakerAnnotations.push(...parseSpeakerAnnotations(colonMatch[2]));
        const trailingTag = normalizeBareTag(colonMatch[3]);
        if (trailingTag) speakerAnnotations.push({ kind: 'tag', text: trailingTag });
        const speakerNote = joinSpeakerNote(speakerAnnotations);
        const separator = colonMatch[4];
        const postSpace = colonMatch[5];
        const body = (colonMatch[6] ?? '').trim();
        const validAsciiColon = separator !== ':' || Boolean(postSpace) || HAS_NON_ASCII.test(speaker);
        if (
            speaker
            && body
            && HAS_LETTER_OR_HAN.test(speaker)
            && !URL_SCHEME.test(speaker)
            && !SENTENCE_PUNCTUATION.test(speaker)
            && validAsciiColon
        ) {
            return {
                kind: 'speech',
                speaker,
                speakerNote,
                speakerAnnotations,
                body,
                segments: splitAsideSegments(body),
            };
        }
    }

    return {
        kind: 'speech',
        speaker: null,
        speakerNote: null,
        speakerAnnotations: [],
        body: trimmed,
        segments: splitAsideSegments(trimmed),
    };
}

const INNER_VOICE_RE = /^(?:O\.?S\.?|V\.?O\.?|独白|内心独白|内心|心声|潜台词|画外音|画外|回忆)$/i;

export function isInnerVoiceSpeaker(parsed) {
    if (!parsed || parsed.kind !== 'speech') return false;
    if (parsed.speaker && INNER_VOICE_RE.test(parsed.speaker)) return true;
    const list = parsed.speakerAnnotations;
    if (Array.isArray(list) && list.some(item => INNER_VOICE_RE.test(item.text))) return true;
    return false;
}

export function isSameSpeaker(prevParsed, nextParsed) {
    if (!prevParsed || !nextParsed) return false;
    if (prevParsed.kind !== 'speech' || nextParsed.kind !== 'speech') return false;
    return Boolean(prevParsed.speaker && nextParsed.speaker && prevParsed.speaker === nextParsed.speaker);
}

export function shouldCollapseSpeaker(prevParsed, nextParsed) {
    return isSameSpeaker(prevParsed, nextParsed)
        && annotationKey(prevParsed) === annotationKey(nextParsed);
}
