// 「深夜窗影光室」样式表：对标概念图 1 的 52% 黄金焦点排版、逐行独立轨道定位、方向性物理封面投影与无串扰作用域隔离。
import { MONET_SCALE_EASE, MONET_SCALE_MS } from './monetType.mjs';

export const scriptStyles = `
    .dialogue-script {
        position: absolute;
        inset: 0;
        overflow: clip;
        pointer-events: none;
        container-type: size;
        color: var(--window-ink);
        background: var(--window-bg);
        --dialogue-gutter: clamp(24px, 4.4vw, 68px);
    }
    .dialogue-script[data-window-transparent] {
        background: transparent;
    }
    .dialogue-script .dialogue-window-backdrop {
        position: absolute;
        inset: 0;
        z-index: 0;
        width: 100%;
        height: 100%;
        display: block;
        pointer-events: none;
    }
    .dialogue-script .dialogue-poster {
        position: absolute;
        inset: 0;
        z-index: 1;
        box-sizing: border-box;
        inline-size: min(100%, var(--dialogue-composition));
        margin-inline: auto;
        display: flex;
        align-items: center;
        --dialogue-gutter: clamp(24px, 4.4vw, 68px);
        --dialogue-side: 1;
    }
    .dialogue-script .dialogue-poster[data-dialogue-mirror] {
        --dialogue-side: -1;
        flex-direction: row-reverse;
        text-align: right;
    }
    .dialogue-script [hidden] { display: none !important; }
    /* 顶边垂落光丝吊坠报头（完全保留主题字体；第一行：作品名 · 作者；第二行：阶梯错落丝线 + 集数），高权重防 dialogueStyles.mjs 覆盖 */
    .dialogue-script .dialogue-poster .dialogue-meta,
    .dialogue-script .dialogue-poster[data-dialogue-cover] .dialogue-meta {
        position: absolute;
        z-index: 3;
        top: 0;
        left: var(--dialogue-gutter);
        right: auto;
        margin: 0;
        --dialogue-meta-drop: clamp(22px, 3.6vh, 34px);
        padding: var(--dialogue-meta-drop) 0 0;
        border: 0;
        overflow: visible;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0;
        max-inline-size: min(56vw, 660px);
        color: var(--window-meta);
        font-size: clamp(1.16rem, 1.5vw, 1.38rem);
        font-weight: var(--dialogue-base-weight);
        line-height: 1.25;
        text-shadow: 0 2px 12px var(--window-shadow);
    }
    .dialogue-script .dialogue-meta::after { content: none; }
    .dialogue-script .dialogue-poster[data-dialogue-mirror] .dialogue-meta {
        left: auto;
        right: var(--dialogue-gutter);
        margin: 0;
        align-items: flex-end;
    }
    .dialogue-script .dialogue-meta-pendant {
        position: absolute;
        top: 0;
        left: 0;
        width: 12px;
        height: 100%;
        pointer-events: none;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-meta-pendant {
        left: auto;
        right: 0;
    }
    .dialogue-script .dialogue-meta-pendant-thread {
        position: absolute;
        top: -12px;
        left: 5px;
        width: 1px;
        height: calc(var(--dialogue-meta-drop) + .44em + 12px);
        background: linear-gradient(
            180deg,
            color-mix(in srgb, var(--window-speaker) 4%, transparent) 0%,
            color-mix(in srgb, var(--window-speaker) 42%, transparent) 55%,
            color-mix(in srgb, var(--window-ink) 86%, var(--window-speaker)) 100%
        );
    }
    .dialogue-script .dialogue-meta-pendant-pearl {
        position: absolute;
        top: calc(var(--dialogue-meta-drop) + .44em);
        left: 1.5px;
        width: 8px;
        height: 8px;
        border-radius: 9999px;
        background: radial-gradient(
            circle at 35% 35%,
            var(--window-ink) 0%,
            var(--window-speaker) 68%,
            color-mix(in srgb, var(--window-accent) 40%, transparent) 100%
        );
        box-shadow: 0 0 10px 2px var(--window-halo-inner), 0 0 24px 6px var(--window-halo-outer);
    }
    .dialogue-script .dialogue-meta-pendant-tassel {
        position: absolute;
        top: calc(var(--dialogue-meta-drop) + .44em + 8px);
        left: 5px;
        width: 1px;
        height: 22px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--window-speaker) 48%, transparent) 0%, transparent 100%);
    }
    .dialogue-script .dialogue-meta-pendant-bead {
        position: absolute;
        top: calc(var(--dialogue-meta-drop) + .44em + 21px);
        left: 3.75px;
        width: 3.5px;
        height: 3.5px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-ink) 74%, var(--window-speaker));
        box-shadow: 0 0 6px var(--window-halo-inner);
    }
    .dialogue-script[data-window-daylight] .dialogue-poster .dialogue-meta,
    .dialogue-script[data-window-daylight] .dialogue-poster[data-dialogue-cover] .dialogue-meta {
        text-shadow: none;
    }
    .dialogue-script[data-window-daylight] .dialogue-meta-pendant-thread,
    .dialogue-script[data-window-daylight] .dialogue-prelude-pendant-thread {
        background: linear-gradient(
            180deg,
            transparent 0%,
            color-mix(in srgb, var(--window-speaker) 34%, transparent) 55%,
            color-mix(in srgb, var(--window-speaker) 64%, transparent) 100%
        );
    }
    .dialogue-script[data-window-daylight] .dialogue-meta-pendant-pearl {
        box-sizing: border-box;
        width: 7px;
        height: 7px;
        left: 2px;
        background: var(--window-bg);
        border: 1.25px solid color-mix(in srgb, var(--window-speaker) 78%, var(--window-ink));
        box-shadow: none;
    }
    .dialogue-script[data-window-daylight] .dialogue-prelude-pendant-pearl {
        box-sizing: border-box;
        width: 9px;
        height: 9px;
        left: 2px;
        background: var(--window-bg);
        border: 1.5px solid color-mix(in srgb, var(--window-speaker) 78%, var(--window-ink));
        box-shadow: none;
    }
    .dialogue-script[data-window-daylight] .dialogue-meta-pendant-tassel,
    .dialogue-script[data-window-daylight] .dialogue-prelude-pendant-tassel {
        background: linear-gradient(180deg, color-mix(in srgb, var(--window-speaker) 38%, transparent) 0%, transparent 100%);
    }
    .dialogue-script[data-window-daylight] .dialogue-meta-pendant-bead {
        width: 2.5px;
        height: 2.5px;
        left: 4.25px;
        background: color-mix(in srgb, var(--window-speaker) 58%, transparent);
        box-shadow: none;
    }
    .dialogue-script[data-window-daylight] .dialogue-prelude-pendant-bead {
        width: 3px;
        height: 3px;
        left: 5px;
        background: color-mix(in srgb, var(--window-speaker) 58%, transparent);
        box-shadow: none;
    }
    .dialogue-script .dialogue-meta-work-row {
        box-sizing: border-box;
        display: inline-flex;
        align-items: baseline;
        max-inline-size: 100%;
        min-inline-size: 0;
        padding-inline-start: 24px;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-meta-work-row {
        flex-direction: row-reverse;
        padding-inline-start: 0;
        padding-inline-end: 24px;
    }
    .dialogue-script .dialogue-title {
        display: block;
        flex: 0 1 auto;
        -webkit-line-clamp: unset;
        margin: 0;
        padding: 0;
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: inherit;
        font-size: inherit;
        font-weight: var(--dialogue-lyric-weight);
        line-height: inherit;
        letter-spacing: .13em;
        background: linear-gradient(180deg, var(--window-ink) 16%, color-mix(in srgb, var(--window-speaker) 46%, var(--window-ink)) 100%);
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        text-shadow: none;
        filter: drop-shadow(0 2px 10px var(--window-shadow)) drop-shadow(0 0 12px var(--window-halo-outer));
    }
    .dialogue-script[data-window-daylight] .dialogue-title {
        background: none;
        color: var(--window-ink);
        filter: none;
        text-shadow: none;
    }
    .dialogue-script .dialogue-artist,
    .dialogue-script .dialogue-album {
        display: none;
        margin: 0;
        font-size: inherit;
        line-height: inherit;
    }
    .dialogue-script .dialogue-meta-work-sep {
        flex: none;
        font-family: inherit;
        font-size: .82em;
        margin-inline: 5px;
        color: var(--window-ink);
        opacity: .30;
    }
    .dialogue-script .dialogue-meta-author {
        display: block;
        flex: 0 10 auto;
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: inherit;
        font-size: .82em;
        font-weight: var(--dialogue-base-weight);
        line-height: inherit;
        letter-spacing: .11em;
        color: var(--window-ink);
        opacity: .43;
        text-shadow: 0 2px 10px var(--window-shadow);
    }
    .dialogue-script[data-window-daylight] .dialogue-meta-author,
    .dialogue-script[data-window-daylight] .dialogue-prelude-author {
        opacity: .44;
        text-shadow: none;
    }
    .dialogue-script .dialogue-meta-episode {
        box-sizing: border-box;
        margin-block-start: 9px;
        padding-inline-start: 38px;
        display: inline-flex;
        align-items: center;
        gap: 9px;
        max-inline-size: 100%;
        min-inline-size: 0;
        font-family: inherit;
        font-size: .66em;
        font-weight: var(--dialogue-base-weight);
        line-height: 1.24;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-meta-episode {
        flex-direction: row-reverse;
        padding-inline-start: 0;
        padding-inline-end: 38px;
        justify-content: flex-start;
    }
    .dialogue-script .dialogue-ep-thread {
        flex: none;
        width: 24px;
        height: 1px;
        background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--window-speaker) 76%, transparent));
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-ep-thread {
        background: linear-gradient(270deg, transparent, color-mix(in srgb, var(--window-speaker) 76%, transparent));
    }
    .dialogue-script[data-window-daylight] .dialogue-ep-thread {
        background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--window-speaker) 52%, transparent));
    }
    .dialogue-script[data-window-daylight] [data-dialogue-mirror] .dialogue-ep-thread {
        background: linear-gradient(270deg, transparent, color-mix(in srgb, var(--window-speaker) 52%, transparent));
    }
    .dialogue-script .dialogue-meta-ep-index,
    .dialogue-script .dialogue-prelude-ep-index {
        flex: 0 0 auto;
        white-space: nowrap;
        font-family: inherit;
        font-variant-numeric: tabular-nums;
        font-weight: var(--dialogue-medium-weight);
        letter-spacing: .10em;
        color: var(--window-speaker);
        text-shadow: 0 0 10px var(--window-halo-inner), 0 1px 6px var(--window-shadow);
    }
    .dialogue-script[data-window-daylight] .dialogue-meta-ep-index,
    .dialogue-script[data-window-daylight] .dialogue-prelude-ep-index {
        text-shadow: none;
    }
    .dialogue-script .dialogue-meta-ep-sep,
    .dialogue-script .dialogue-prelude-ep-sep {
        flex: none;
        color: var(--window-speaker);
        opacity: .48;
    }
    .dialogue-script .dialogue-meta-ep-title,
    .dialogue-script .dialogue-prelude-ep-title {
        display: block;
        flex: 0 1 auto;
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        letter-spacing: .15em;
        color: color-mix(in srgb, var(--window-ink) 92%, var(--window-speaker));
        text-shadow: 0 0 16px var(--window-halo-outer), 0 2px 8px var(--window-shadow);
    }
    .dialogue-script[data-window-daylight] .dialogue-meta-ep-title,
    .dialogue-script[data-window-daylight] .dialogue-prelude-ep-title {
        color: color-mix(in srgb, var(--window-speaker) 82%, var(--window-ink));
        text-shadow: none;
    }
    .dialogue-script .dialogue-column {
        position: relative;
        box-sizing: border-box;
        flex: 1;
        height: 100%;
        padding: 0 var(--dialogue-gutter);
        min-inline-size: 0;
        display: flex;
        flex-direction: column;
        align-items: stretch;
        justify-content: center;
    }
    .dialogue-script .dialogue-window {
        position: relative;
        flex: 1 1 0;
        min-block-size: 0;
        max-inline-size: calc(960px * var(--dialogue-screen-scale));
        margin-inline: calc(-1 * var(--dialogue-rail-inset));
        overflow: clip;
        touch-action: pan-x pinch-zoom;
        mask-image: linear-gradient(to bottom, transparent 0%, transparent 12%, black 24%, black 86%, transparent 100%);
        outline: none;
    }
    .dialogue-script .dialogue-window[data-dialogue-tight] { mask-image: none; }
    .dialogue-script [data-dialogue-mirror] .dialogue-window {
        width: calc(100% + 2 * var(--dialogue-rail-inset));
        align-self: flex-end;
        justify-self: end;
        margin-left: 0;
    }
    .dialogue-script .dialogue-window:has([data-dialogue-overflow]) { touch-action: pan-y pinch-zoom; }
    .dialogue-script[data-dialogue-interactive] .dialogue-window,
    .dialogue-script[data-dialogue-interactive] .dialogue-back { pointer-events: auto; }
    .dialogue-script .dialogue-stack {
        position: absolute;
        inset-block: 0;
        inset-inline: var(--dialogue-rail-inset);
        font-weight: var(--dialogue-lyric-weight);
        font-size: var(--dialogue-font);
        line-height: 1.24;
        letter-spacing: 0;
        will-change: auto;
    }
    .dialogue-script .dialogue-stack .dialogue-cue,
    .dialogue-script .dialogue-stack .dialogue-cue + .dialogue-cue,
    .dialogue-script .dialogue-stack .dialogue-cue + [data-dialogue-state="active"],
    .dialogue-script .dialogue-stack [data-dialogue-state="active"] + .dialogue-cue {
        position: absolute;
        inset-block-start: 0;
        inset-inline: 0;
        margin: 0;
        min-inline-size: 0;
        will-change: transform;
    }
    .dialogue-script .dialogue-stack .dialogue-cue[data-dialogue-exiting] {
        pointer-events: none;
        z-index: 1;
    }
    .dialogue-script .dialogue-chorus-glow {
        position: absolute;
        inset: -52px -12px;
        z-index: 0;
        pointer-events: none;
        opacity: 0;
        transform: scale(.96);
        background: radial-gradient(
            closest-side,
            color-mix(in srgb, var(--window-accent) 16%, transparent) 0%,
            color-mix(in srgb, var(--window-accent) 9%, transparent) 38%,
            color-mix(in srgb, var(--window-accent) 3%, transparent) 72%,
            transparent 100%
        );
    }
    .dialogue-script .dialogue-cue[data-dialogue-state="active"] .dialogue-chorus-glow {
        opacity: 1;
        transform: scale(1.02);
    }
    .dialogue-script .dialogue-text {
        position: relative;
        z-index: 1;
        display: block;
        inline-size: 100%;
        padding: 0 8px 0 0;
        border: 0;
        background: none;
        --dialogue-cue-ink: var(--window-ink);
        color: var(--dialogue-cue-ink);
        opacity: var(--dialogue-cue-opacity, 1);
        transform-origin: left top;
        transform: scale(var(--dialogue-cue-scale, 1));
        filter: blur(var(--dialogue-cue-blur, 0px));
        font: inherit;
        white-space: pre-wrap;
        text-wrap: pretty;
        overflow-wrap: break-word;
        text-align: left;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-text,
    .dialogue-script .dialogue-text:has(.dialogue-line:dir(rtl)) { text-align: right; transform-origin: right top; }
    .dialogue-script [data-dialogue-mirror] .dialogue-text { padding: 0 0 0 8px; }
    /* 说话人眉标：剧场微光提示点（对白实心 / 心声空心） + 角色名（括号备注） + 声道微标签 */
    .dialogue-script .dialogue-speaker {
        display: flex;
        align-items: center;
        gap: 7px;
        margin-block-end: max(8px, .26em);
        font-size: max(13px, .39em);
        font-weight: var(--dialogue-base-weight);
        line-height: 1.25;
        letter-spacing: .06em;
        color: var(--window-speaker);
        text-shadow: 0 0 14px var(--window-halo-outer), 0 2px 8px var(--window-shadow);
    }
    .dialogue-script .dialogue-speaker-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        width: 10px;
        height: 10px;
        color: var(--window-speaker);
    }
    .dialogue-script .dialogue-speaker-icon::before {
        content: '';
        box-sizing: border-box;
        width: 6px;
        height: 6px;
        border-radius: 9999px;
        background: currentColor;
        box-shadow: 0 0 8px var(--window-halo-inner), 0 0 14px var(--window-halo-outer);
    }
    .dialogue-script .dialogue-speaker-icon[data-voice="inner"]::before {
        width: 7px;
        height: 7px;
        background: transparent;
        border: 1.5px solid currentColor;
        box-shadow: 0 0 7px var(--window-halo-inner);
    }
    .dialogue-script [data-dialogue-state="past"] .dialogue-speaker-icon::before {
        opacity: .34;
        transform: scale(.82);
        box-shadow: none;
    }
    .dialogue-script .dialogue-speaker-identity {
        display: inline-flex;
        align-items: baseline;
        min-inline-size: 0;
    }
    .dialogue-script .dialogue-speaker-parens {
        display: inline-flex;
        align-items: baseline;
    }
    .dialogue-script .dialogue-speaker-paren {
        font-weight: var(--dialogue-base-weight);
        letter-spacing: .02em;
        opacity: .76;
    }
    .dialogue-script .dialogue-speaker-paren[data-ascii] {
        margin-inline-start: .25em;
    }
    .dialogue-script .dialogue-speaker-tags {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex: none;
    }
    .dialogue-script .dialogue-speaker-tag {
        display: inline-flex;
        align-items: center;
        padding: 0 6px;
        border-radius: 3px;
        border: 1px solid color-mix(in srgb, var(--window-speaker) 38%, transparent);
        background: color-mix(in srgb, var(--window-speaker) 11%, transparent);
        font-size: .82em;
        font-weight: var(--dialogue-base-weight);
        line-height: 1.35;
        letter-spacing: .08em;
        color: var(--window-speaker);
        opacity: .92;
        text-shadow: none;
    }
    .dialogue-script [data-dialogue-state="past"] .dialogue-speaker {
        opacity: .76;
        text-shadow: none;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-speaker,
    .dialogue-script .dialogue-text:has(.dialogue-line:dir(rtl)) .dialogue-speaker {
        justify-content: flex-end;
    }
    .dialogue-script .dialogue-cue[data-same-speaker] .dialogue-speaker { display: none; }
    .dialogue-script .dialogue-line {
        position: relative;
        display: block;
        padding-block: max(4px, .08em) max(8px, .18em);
    }
    .dialogue-script .dialogue-cue[data-dialogue-kind="stage"] .dialogue-line {
        padding-inline-start: 14px;
        border-inline-start: 1.5px solid color-mix(in srgb, var(--window-accent) 52%, transparent);
        font-size: .84em;
        font-style: italic;
        font-weight: var(--dialogue-base-weight);
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-cue[data-dialogue-kind="stage"] .dialogue-line {
        padding-inline-start: 0;
        border-inline-start: 0;
        padding-inline-end: 14px;
        border-inline-end: 1.5px solid color-mix(in srgb, var(--window-accent) 52%, transparent);
    }
    .dialogue-script .dialogue-cue[data-dialogue-kind="stage"] .dialogue-line-content {
        opacity: .88;
    }
    .dialogue-script .dialogue-aside {
        font-size: .82em;
        font-style: italic;
        font-weight: var(--dialogue-base-weight);
        opacity: .72;
    }
    .dialogue-script .dialogue-cue[data-dialogue-kind="stage"] .dialogue-aside {
        font-size: 1em;
        opacity: 1;
    }
    .dialogue-script .dialogue-cue[data-dialogue-kind="speech"] .dialogue-halo .dialogue-aside {
        text-shadow: none;
    }
    .dialogue-script .dialogue-line[data-edge-fade="ltr"] {
        mask-image: linear-gradient(90deg, black 0%, black calc(100% - max(24px, .9em)), transparent 100%);
        mask-clip: no-clip;
    }
    .dialogue-script .dialogue-line[data-edge-fade="rtl"] {
        mask-image: linear-gradient(270deg, black 0%, black calc(100% - max(24px, .9em)), transparent 100%);
        mask-clip: no-clip;
    }
    .dialogue-script .dialogue-line-content {
        display: block;
        position: relative;
        text-shadow: none;
    }
    .dialogue-script .dialogue-cue[data-dialogue-state="active"] .dialogue-line-content {
        text-shadow: 0 0 8px var(--window-halo-inner), 0 2px 14px var(--window-shadow), 0 0 22px var(--window-halo-outer);
    }
    /* 焦点句全程保持同一合成层与无滤镜状态，入场、滚动停稳前后字形质感一致，不出现清晰度跳变 */
    .dialogue-script .dialogue-cue[data-dialogue-state="active"] .dialogue-text {
        filter: none;
        will-change: transform, opacity;
    }
    .dialogue-script .dialogue-halo {
        position: absolute;
        inset: 0;
        padding: inherit;
        color: transparent;
        pointer-events: none;
        user-select: none;
        opacity: 0;
        text-shadow: 0 0 .32em var(--window-halo-inner), 0 0 .78em var(--window-halo-outer);
    }
    .dialogue-script .dialogue-halo[data-lit] { will-change: opacity; }
    .dialogue-script .dialogue-text[data-dialogue-overflow] {
        max-block-size: calc(var(--dialogue-rail-height) / var(--dialogue-cue-scale, 1));
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent;
        touch-action: pan-y pinch-zoom;
    }
    .dialogue-script .dialogue-text[data-dialogue-chorus] {
        --dialogue-cue-ink: color-mix(in srgb, var(--window-ink) 74%, var(--window-accent));
    }
    .dialogue-script .dialogue-text[data-dialogue-chorus] .dialogue-halo {
        text-shadow: 0 0 .42em var(--window-halo-inner), 0 0 .95em var(--window-halo-outer);
    }
    /* 日间纸页剧本：彻底关闭字体光晕、橘色底块与呼吸阴影，保持印刷级清晰墨色 */
    .dialogue-script[data-window-daylight] .dialogue-chorus-glow,
    .dialogue-script[data-window-daylight] .dialogue-halo {
        display: none;
    }
    .dialogue-script[data-window-daylight] .dialogue-cue[data-dialogue-state="active"] .dialogue-line-content,
    .dialogue-script[data-window-daylight] .dialogue-speaker,
    .dialogue-script[data-window-daylight] .dialogue-back,
    .dialogue-script[data-window-daylight] .dialogue-prelude-title,
    .dialogue-script[data-window-daylight] .dialogue-prelude[data-prelude-fallback] .dialogue-prelude-title {
        text-shadow: none;
    }
    .dialogue-script[data-window-daylight] .dialogue-text[data-dialogue-chorus] {
        --dialogue-cue-ink: var(--window-ink);
    }
    .dialogue-script[data-window-daylight] .dialogue-speaker-icon::before,
    .dialogue-script[data-window-daylight] .dialogue-speaker-icon[data-voice="inner"]::before {
        box-shadow: none;
    }
    .dialogue-script[data-window-daylight] .dialogue-speaker-tag {
        border-color: color-mix(in srgb, var(--window-speaker) 34%, transparent);
        background: color-mix(in srgb, var(--window-speaker) 8%, transparent);
    }
    .dialogue-script[data-window-daylight] .dialogue-cue[data-dialogue-kind="stage"] .dialogue-line {
        border-inline-start-color: color-mix(in srgb, var(--window-speaker) 42%, transparent);
    }
    .dialogue-script[data-window-daylight] [data-dialogue-mirror] .dialogue-cue[data-dialogue-kind="stage"] .dialogue-line {
        border-inline-end-color: color-mix(in srgb, var(--window-speaker) 42%, transparent);
    }
    .dialogue-script .dialogue-subtitle {
        display: block;
        max-block-size: calc(2 * 1.32em);
        overflow: hidden;
        white-space: pre-wrap;
        overflow-wrap: break-word;
        color: var(--window-secondary);
        font-family: var(--dialogue-subtitle-font);
        font-weight: var(--dialogue-subtitle-weight);
        font-size: var(--dialogue-subtitle-size);
        line-height: 1.32;
        letter-spacing: 0;
        margin-block: max(8px, .35em) max(4px, .12em);
    }
    .dialogue-script .dialogue-subtitle[data-clipped] {
        mask-image: linear-gradient(180deg, black 0%, black calc(100% - max(10px, .65em)), transparent 100%);
    }
    .dialogue-script .dialogue-subtitle-exit {
        position: absolute;
        inset-inline: 0;
        margin-block: 0;
        padding: 0 8px 0 0;
        pointer-events: none;
        user-select: none;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-subtitle-exit {
        padding: 0 0 0 8px;
        text-align: right;
    }
    /* 当前句正下方的对称微光人声声波容器（独立绝对定位，切句时不随台词流甩动） */
    .dialogue-script .dialogue-waveform-wrap {
        position: absolute;
        inset-block-start: 0;
        inset-inline-start: var(--dialogue-rail-inset);
        z-index: 2;
        display: block;
        margin: 0;
        inline-size: min(calc(100% - 2 * var(--dialogue-rail-inset)), clamp(200px, 86%, 640px));
        block-size: 56px;
        pointer-events: none;
        user-select: none;
        will-change: transform;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-waveform-wrap {
        inset-inline-start: auto;
        inset-inline-end: var(--dialogue-rail-inset);
        margin: 0;
    }
    .dialogue-script .dialogue-waveform {
        display: block;
        width: 100%;
        height: 100%;
    }
    .dialogue-script .dialogue-waveform-hairline {
        display: block;
        position: relative;
        top: 50%;
        height: 1px;
        background: linear-gradient(90deg, transparent, var(--window-wave-rail) 22%, var(--window-wave-core) 50%, var(--window-wave-rail) 78%, transparent);
        opacity: .68;
    }
    /* 底部浮动交互栏（仅在回看按钮或常显描述时显现，远离宿主底边进度胶囊） */
    .dialogue-script .dialogue-footer {
        position: absolute;
        z-index: 3;
        bottom: clamp(22px, 3.4vh, 34px);
        left: var(--dialogue-gutter);
        display: flex;
        align-items: center;
        gap: 12px;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-footer {
        left: auto;
        right: var(--dialogue-gutter);
        flex-direction: row-reverse;
    }
    .dialogue-script .dialogue-description {
        position: relative;
        margin: 0;
        padding: 0;
        align-self: start;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-description { align-self: end; }
    .dialogue-script[data-dialogue-interactive] .dialogue-description { pointer-events: auto; }
    .dialogue-script[data-dialogue-interactive] .dialogue-description[data-visibility="auto"]::before {
        content: '';
        position: absolute;
        inset: -10px -20px -18px;
    }
    .dialogue-script .dialogue-description > span {
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 6px 13px;
        border: 1px solid color-mix(in srgb, var(--window-ink) 16%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-bg) 52%, transparent);
        backdrop-filter: blur(12px);
        color: var(--window-meta);
        font-size: .74rem;
        line-height: 1rem;
        letter-spacing: .02em;
        text-transform: uppercase;
        opacity: 0;
    }
    .dialogue-script .dialogue-description > span::before {
        content: '';
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--window-accent);
    }
    .dialogue-script .dialogue-description[data-visibility="always"] > span,
    .dialogue-script .dialogue-description:hover > span,
    .dialogue-script .dialogue-description > span:focus-visible { opacity: 1; }
    @media (hover: none) { .dialogue-script .dialogue-description > span { opacity: 1; } }
    @media (prefers-reduced-motion: no-preference) {
        .dialogue-script .dialogue-description > span { transition: opacity .2s; }
    }
    /* 右侧精装画幅封面：锐利 3px 建筑倒角 + 朝向左下的物理方向投影 + 世界坐标同源受光层 */
    .dialogue-script .dialogue-cover-column { display: none; }
    .dialogue-script .dialogue-cover-slot {
        position: relative;
        inline-size: 100%;
        max-inline-size: var(--dialogue-cover-inner);
        transform: translateY(-4%);
    }
    .dialogue-script .dialogue-cover-box { position: relative; inline-size: 100%; }
    .dialogue-script .dialogue-cover-box:has(.dialogue-cover-hanger:is(:hover, :focus-visible)) { z-index: 5; }
    /* 提高权重严格胜过 dialogueStyles.mjs 的 [data-dialogue-cover] .dialogue-cover-frame，避免切模式过渡圆角/阴影跳变 */
    .dialogue-script .dialogue-poster .dialogue-cover-frame,
    .dialogue-script .dialogue-poster[data-dialogue-cover="square"] .dialogue-cover-frame,
    .dialogue-script .dialogue-poster[data-dialogue-cover="rectangular"] .dialogue-cover-frame {
        position: relative;
        box-sizing: border-box;
        overflow: hidden;
        padding: 0;
        border: 0;
        border-radius: 3px;
        background: color-mix(in srgb, var(--window-bg) 82%, black);
        backdrop-filter: none;
        box-shadow:
            -18px 22px 46px rgb(0 0 0 / .68),
            -4px 6px 14px rgb(0 0 0 / .48),
            0 0 0 1px color-mix(in srgb, var(--window-ink) 8%, transparent);
    }
    .dialogue-script .dialogue-poster[data-dialogue-mirror] .dialogue-cover-frame,
    .dialogue-script .dialogue-poster[data-dialogue-cover="square"][data-dialogue-mirror] .dialogue-cover-frame,
    .dialogue-script .dialogue-poster[data-dialogue-cover="rectangular"][data-dialogue-mirror] .dialogue-cover-frame {
        box-shadow:
            18px 22px 46px rgb(0 0 0 / .68),
            4px 6px 14px rgb(0 0 0 / .48),
            0 0 0 1px color-mix(in srgb, var(--window-ink) 8%, transparent);
    }
    .dialogue-script .dialogue-cover-frame::after {
        content: '';
        position: absolute;
        inset: 0;
        z-index: 3;
        pointer-events: none;
        border-radius: inherit;
        box-shadow: inset -1px 1px 0 var(--window-cover-rim);
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-cover-frame::after {
        box-shadow: inset 1px 1px 0 var(--window-cover-rim);
    }
    .dialogue-script[data-window-daylight] .dialogue-poster .dialogue-cover-frame,
    .dialogue-script[data-window-daylight] .dialogue-poster[data-dialogue-cover="square"] .dialogue-cover-frame,
    .dialogue-script[data-window-daylight] .dialogue-poster[data-dialogue-cover="rectangular"] .dialogue-cover-frame {
        background: color-mix(in srgb, var(--window-bg) 92%, white);
        box-shadow:
            -14px 18px 38px var(--window-cover-shadow, rgb(52 44 36 / .18)),
            -3px 6px 14px rgb(34 30 34 / .10),
            0 0 0 1px rgb(40 36 42 / .07);
    }
    .dialogue-script[data-window-daylight] .dialogue-poster[data-dialogue-mirror] .dialogue-cover-frame,
    .dialogue-script[data-window-daylight] .dialogue-poster[data-dialogue-cover="square"][data-dialogue-mirror] .dialogue-cover-frame,
    .dialogue-script[data-window-daylight] .dialogue-poster[data-dialogue-cover="rectangular"][data-dialogue-mirror] .dialogue-cover-frame {
        box-shadow:
            14px 18px 38px var(--window-cover-shadow, rgb(52 44 36 / .18)),
            3px 6px 14px rgb(34 30 34 / .10),
            0 0 0 1px rgb(40 36 42 / .07);
    }
    .dialogue-script[data-window-daylight] .dialogue-cover-frame::after {
        box-shadow: inset -1px 1px 0 rgb(255 255 255 / .58);
    }
    .dialogue-script[data-window-daylight] [data-dialogue-mirror] .dialogue-cover-frame::after {
        box-shadow: inset 1px 1px 0 rgb(255 255 255 / .58);
    }
    .dialogue-script .dialogue-poster[data-dialogue-cover="square"] .dialogue-cover-frame {
        inline-size: 100%;
        margin-left: 0;
        aspect-ratio: 1;
    }
    .dialogue-script .dialogue-poster[data-dialogue-cover="rectangular"] .dialogue-cover-frame {
        inline-size: 86%;
        margin-inline: auto;
        aspect-ratio: .74;
    }
    .dialogue-script .dialogue-cover-layers {
        position: absolute;
        inset: 0;
        overflow: hidden;
        border-radius: inherit;
        isolation: isolate;
    }
    .dialogue-script [data-dialogue-cover="rectangular"] .dialogue-cover-layers {
        inset: 0;
        border-radius: inherit;
    }
    .dialogue-script .dialogue-cover {
        position: absolute;
        inset: 0;
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
        mix-blend-mode: normal;
    }
    .dialogue-script .dialogue-cover-light {
        position: absolute;
        inset: 0;
        z-index: 2;
        width: 100%;
        height: 100%;
        display: block;
        pointer-events: none;
        border-radius: inherit;
    }
    .dialogue-script .dialogue-poster .dialogue-cover-travel,
    .dialogue-script .dialogue-poster[data-dialogue-cover="square"] .dialogue-cover-travel {
        position: absolute;
        z-index: 4;
        inset: -12px 0 -12px -150px;
        border: 1.5px dashed color-mix(in srgb, var(--window-ink) 28%, transparent);
        border-radius: 6px;
        pointer-events: none;
    }
    .dialogue-script .dialogue-poster[data-dialogue-mirror] .dialogue-cover-travel,
    .dialogue-script .dialogue-poster[data-dialogue-cover="square"][data-dialogue-mirror] .dialogue-cover-travel {
        left: 0;
        right: -150px;
    }
    .dialogue-script .dialogue-cover-reset {
        position: absolute;
        inset: -40px 0 auto auto;
        display: grid;
        place-items: center;
        min-width: 2rem;
        min-height: 2rem;
        padding: 8px;
        border: 1px solid color-mix(in srgb, var(--window-ink) 18%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-bg) 88%, transparent);
        backdrop-filter: blur(12px);
        box-shadow: 0 4px 12px rgb(0 0 0 / .24);
        color: var(--window-ink);
        pointer-events: auto;
        cursor: pointer;
        transition: transform .15s ease-out;
    }
    .dialogue-script .dialogue-cover-reset:active { transform: scale(.95); }
    .dialogue-script [data-dialogue-mirror] .dialogue-cover-reset { left: 0; right: auto; }
    .dialogue-script .dialogue-cover-reset:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
    .dialogue-script[data-dialogue-interactive] .dialogue-cover-box:has(.dialogue-cover-hanger:not([hidden])) .dialogue-cover-frame { pointer-events: auto; }
    .dialogue-script .dialogue-cover-hanger {
        position: absolute; z-index: 4; top: -12px; right: 16px;
        width: 12px; height: 50px; padding: 0; border-radius: 999px;
        border: 1.5px solid transparent;
        background: color-mix(in srgb, var(--window-bg) 88%, transparent);
        box-shadow: 0 8px 18px rgb(0 0 0 / .32); pointer-events: auto; touch-action: none;
        cursor: pointer; opacity: 0; transition: opacity .2s, transform .2s, border-color .2s;
    }
    .dialogue-script .dialogue-cover-hanger:hover {
        border-color: color-mix(in srgb, var(--window-ink) 36%, transparent);
        transform: scaleY(1.05);
    }
    .dialogue-script .dialogue-cover-hanger:active { transform: scaleY(.95); }
    .dialogue-script [data-dialogue-mirror] .dialogue-cover-hanger { left: 16px; right: auto; }
    .dialogue-script [data-hanger="always"] .dialogue-cover-hanger,
    .dialogue-script [data-hanger]:hover .dialogue-cover-hanger,
    .dialogue-script .dialogue-cover-hanger:focus-visible,
    .dialogue-script .dialogue-cover-hanger[aria-pressed="true"] { opacity: 1; }
    .dialogue-script .dialogue-cover-hanger[aria-pressed="true"] {
        border-color: var(--window-accent);
        box-shadow: 0 0 8px var(--window-halo-inner), 0 8px 18px rgb(0 0 0 / .32);
        cursor: grab;
    }
    .dialogue-script .dialogue-cover-hanger[aria-pressed="true"]:active { cursor: grabbing; }
    .dialogue-script .dialogue-cover-tip {
        position: absolute;
        z-index: 5;
        bottom: calc(100% + 18px);
        right: 0;
        max-inline-size: 240px;
        padding: 6px 10px;
        border: 1px solid color-mix(in srgb, var(--window-ink) 16%, transparent);
        border-radius: 8px;
        background: color-mix(in srgb, var(--window-bg) 90%, transparent);
        backdrop-filter: blur(12px);
        box-shadow: 0 6px 18px rgb(0 0 0 / .28);
        color: var(--window-ink);
        font-size: 12px;
        line-height: 1.35;
        letter-spacing: 0;
        text-align: left;
        pointer-events: none;
        opacity: 0;
        transform: translateY(4px);
        transition: opacity .16s ease-out, transform .16s ease-out;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-cover-tip { left: 0; right: auto; }
    .dialogue-script .dialogue-cover-hanger:is(:hover, :focus-visible) + .dialogue-cover-tip { opacity: 1; transform: translateY(0); }
    .dialogue-script .dialogue-cover-hanger[aria-pressed="true"] + .dialogue-cover-tip { bottom: calc(100% + 60px); }
    @media (hover: none) { .dialogue-script .dialogue-cover-hanger { opacity: 1; } }
    .dialogue-script .dialogue-stack[data-dialogue-cue-motion] [data-dialogue-state="past"] .dialogue-text { transition: opacity .28s cubic-bezier(.32,.72,0,1); }
    @media (prefers-reduced-motion: no-preference) {
        .dialogue-script .dialogue-stack[data-dialogue-cue-motion] [data-dialogue-state="past"] .dialogue-text {
            transition-property: opacity, filter, transform;
            transition-duration: .28s, .32s, ${MONET_SCALE_MS}ms;
            transition-timing-function: cubic-bezier(.32,.72,0,1), cubic-bezier(.32,.72,0,1), ${MONET_SCALE_EASE};
        }
        .dialogue-script .dialogue-stack[data-dialogue-cue-motion] .dialogue-chorus-glow {
            transition: opacity .45s ease-out, transform .45s ease-out;
        }
        .dialogue-script .dialogue-stack[data-dialogue-cue-motion] .dialogue-speaker-icon::before {
            transition: opacity .28s ease-out, transform .28s ease-out;
        }
        .dialogue-script .dialogue-stack[data-dialogue-cue-motion] .dialogue-cue[data-dialogue-state="active"] .dialogue-chorus-glow {
            @starting-style { opacity: 0; transform: scale(.96); }
        }
        .dialogue-script[data-dialogue-motion] .dialogue-prelude:not([data-prelude-exiting]) .dialogue-prelude-pendant-pearl {
            animation: dialogue-script-prelude-dot 3.2s ease-in-out infinite;
        }
        .dialogue-script .dialogue-cover-frame { transition: box-shadow .8s, background-color .8s; }
        .dialogue-script .dialogue-cover-hanger[aria-pressed="true"] { animation: dialogue-script-hanger-pulse 1.5s ease-in-out infinite; }
        .dialogue-script[data-dialogue-poster-motion] .dialogue-meta:not([data-meta-handoff]) { animation: dialogue-script-meta-in .95s cubic-bezier(.25,1,.5,1) .1s both; }
        .dialogue-script[data-dialogue-poster-motion] .dialogue-window:is(:not([data-dialogue-started]), [data-dialogue-rail-replay]) {
            animation: dialogue-script-rail-in 1s cubic-bezier(.25,1,.5,1) .28s both;
        }
        .dialogue-script[data-dialogue-cover-intro] .dialogue-cover-column { animation: dialogue-script-cover-in 1.2s cubic-bezier(.25,1,.5,1) .16s both; }
    }
    @keyframes dialogue-script-hanger-pulse {
        0%, 100% {
            border-color: color-mix(in srgb, var(--window-accent) 34%, transparent);
            box-shadow: 0 0 2px color-mix(in srgb, var(--window-accent) 20%, transparent), 0 8px 18px rgb(0 0 0 / .32);
        }
        50% {
            border-color: var(--window-accent);
            box-shadow: 0 0 10px var(--window-halo-inner), 0 8px 18px rgb(0 0 0 / .32);
        }
    }
    @keyframes dialogue-script-meta-in { from { opacity: 0; transform: translateY(-6px); } }
    @keyframes dialogue-script-rail-in { from { opacity: 0; transform: translateY(14px); } }
    @keyframes dialogue-script-cover-in {
        from { opacity: 0; transform: translateX(calc(24px * var(--dialogue-side))) scale(.97); }
    }
    @keyframes dialogue-script-prelude-dot {
        0%, 100% { opacity: .52; transform: scale(.92); }
        50% { opacity: 1; transform: scale(1.06); }
    }
    .dialogue-script button.dialogue-text:focus-visible { filter: none; }
    .dialogue-script button.dialogue-text { cursor: pointer; }
    .dialogue-script button.dialogue-text:hover { opacity: 1; }
    .dialogue-script .dialogue-text:focus-visible,
    .dialogue-script .dialogue-back:focus-visible {
        outline: 1px solid currentColor;
        outline-offset: .15em;
        border-radius: 2px;
        opacity: 1;
    }
    .dialogue-script .dialogue-prelude {
        position: absolute;
        inset-block-start: 0;
        inset-inline: var(--dialogue-rail-inset);
        z-index: 3;
        pointer-events: none;
        user-select: none;
        text-align: left;
        font-size: var(--dialogue-font);
        padding: 0 0 0 30px;
        border: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 12px;
        will-change: transform, opacity;
    }
    .dialogue-script .dialogue-prelude[data-prelude-fallback] {
        padding: 0;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-prelude {
        text-align: right;
        align-items: flex-end;
        padding: 0 30px 0 0;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-prelude[data-prelude-fallback] {
        padding: 0;
    }
    .dialogue-script .dialogue-prelude-pendant {
        position: absolute;
        top: -16px;
        left: 0;
        width: 14px;
        height: 100px;
        pointer-events: none;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-prelude-pendant {
        left: auto;
        right: 0;
    }
    .dialogue-script .dialogue-prelude-pendant-thread {
        position: absolute;
        top: 0;
        left: 6px;
        width: 1px;
        height: calc(.62em + 16px);
        background: linear-gradient(
            180deg,
            transparent 0%,
            color-mix(in srgb, var(--window-speaker) 44%, transparent) 52%,
            color-mix(in srgb, var(--window-ink) 88%, var(--window-speaker)) 100%
        );
    }
    .dialogue-script .dialogue-prelude-pendant-pearl {
        position: absolute;
        top: calc(.62em + 14px);
        left: 1.5px;
        width: 10px;
        height: 10px;
        border-radius: 9999px;
        background: radial-gradient(
            circle at 35% 35%,
            var(--window-ink) 0%,
            var(--window-speaker) 68%,
            color-mix(in srgb, var(--window-accent) 40%, transparent) 100%
        );
        box-shadow: 0 0 12px 2px var(--window-halo-inner), 0 0 28px 6px var(--window-halo-outer);
    }
    .dialogue-script .dialogue-prelude-pendant-tassel {
        position: absolute;
        top: calc(.62em + 24px);
        left: 6px;
        width: 1px;
        height: 32px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--window-speaker) 48%, transparent) 0%, transparent 100%);
    }
    .dialogue-script .dialogue-prelude-pendant-bead {
        position: absolute;
        top: calc(.62em + 42px);
        left: 4.5px;
        width: 4px;
        height: 4px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-ink) 74%, var(--window-speaker));
        box-shadow: 0 0 7px var(--window-halo-inner);
    }
    .dialogue-script .dialogue-prelude-head {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 4px 0;
        max-inline-size: 100%;
        min-inline-size: 0;
        font-family: inherit;
        letter-spacing: .12em;
    }
    .dialogue-script .dialogue-prelude[data-prelude-fallback] .dialogue-prelude-head {
        font-family: inherit;
        letter-spacing: .04em;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-prelude-head {
        flex-direction: row-reverse;
        justify-content: flex-start;
    }
    .dialogue-script .dialogue-prelude-title {
        margin: 0;
        min-inline-size: 0;
        max-inline-size: 100%;
        padding: 2px 0;
        font-family: inherit;
        font-size: 1em;
        font-weight: var(--dialogue-lyric-weight);
        line-height: 1.24;
        letter-spacing: inherit;
        text-wrap: pretty;
        overflow-wrap: break-word;
        background: linear-gradient(180deg, var(--window-ink) 16%, color-mix(in srgb, var(--window-speaker) 48%, var(--window-ink)) 100%);
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        text-shadow: none;
        filter: drop-shadow(0 2px 14px var(--window-shadow)) drop-shadow(0 0 18px var(--window-halo-outer));
    }
    .dialogue-script[data-window-daylight] .dialogue-prelude-title {
        background: none;
        color: var(--window-ink);
        filter: none;
        text-shadow: none;
    }
    .dialogue-script .dialogue-prelude-work-sep {
        flex: none;
        font-family: inherit;
        font-size: max(14px, .46em);
        margin-inline: 10px;
        color: var(--window-ink);
        opacity: .30;
    }
    .dialogue-script .dialogue-prelude-author {
        min-inline-size: 0;
        max-inline-size: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: inherit;
        font-size: max(14px, .45em);
        font-weight: var(--dialogue-base-weight);
        line-height: 1.3;
        letter-spacing: .10em;
        color: var(--window-ink);
        opacity: .43;
        text-shadow: 0 2px 10px var(--window-shadow);
    }
    .dialogue-script .dialogue-prelude-episode {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        gap: 11px;
        padding-inline-start: 18px;
        max-inline-size: 100%;
        min-inline-size: 0;
        font-family: inherit;
        font-size: max(15px, .44em);
        font-weight: var(--dialogue-base-weight);
        line-height: 1.28;
    }
    .dialogue-script [data-dialogue-mirror] .dialogue-prelude-episode {
        flex-direction: row-reverse;
        padding-inline-start: 0;
        padding-inline-end: 18px;
        justify-content: flex-start;
    }
    .dialogue-script .dialogue-prelude .dialogue-ep-thread {
        width: 34px;
    }
    .dialogue-script .dialogue-prelude[data-prelude-fallback] .dialogue-prelude-title {
        background: none;
        filter: none;
        font-size: max(15px, .46em);
        font-weight: var(--dialogue-base-weight);
        color: var(--window-meta);
        opacity: .76;
        text-shadow: 0 2px 10px var(--window-shadow);
    }
    .dialogue-script .dialogue-back {
        font: inherit;
        color: inherit;
        text-shadow: 0 2px 10px var(--window-shadow);
    }
    .dialogue-script .dialogue-back {
        padding: 6px 14px;
        border: 1px solid color-mix(in srgb, var(--window-ink) 20%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-bg) 52%, transparent);
        backdrop-filter: blur(12px);
        font-size: .8rem;
        line-height: 1.1;
        cursor: pointer;
    }
    .dialogue-script .dialogue-back:hover {
        text-decoration: none;
        border-color: color-mix(in srgb, var(--window-accent) 68%, transparent);
    }
    @container (width >= 768px) {
        .dialogue-script .dialogue-poster { --dialogue-cover-inner: clamp(230px, 26vw, calc(430px * var(--dialogue-screen-scale))); }
        .dialogue-script .dialogue-cover-column:not([hidden]) {
            display: flex;
            box-sizing: border-box;
            flex: 0 0 clamp(250px, 29vw, calc(470px * var(--dialogue-screen-scale)));
            min-inline-size: 0;
            padding: 0 var(--dialogue-gutter) 0 18px;
            justify-content: flex-end;
        }
        .dialogue-script [data-dialogue-mirror] .dialogue-cover-column:not([hidden]) {
            padding: 0 18px 0 var(--dialogue-gutter);
            justify-content: flex-start;
        }
    }
    @container (width >= 1280px) {
        .dialogue-script .dialogue-poster { --dialogue-cover-inner: clamp(280px, 26.5vw, calc(448px * var(--dialogue-screen-scale))); }
    }
    @container (height <= 390px) {
        .dialogue-script .dialogue-poster .dialogue-meta,
        .dialogue-script .dialogue-poster[data-dialogue-cover] .dialogue-meta {
            top: 0;
            left: 16px;
            right: auto;
            --dialogue-meta-drop: 10px;
            padding: var(--dialogue-meta-drop) 0 0;
            gap: 0;
            max-inline-size: min(64vw, 440px);
            font-size: .92rem;
            grid-area: auto;
        }
        .dialogue-script .dialogue-poster[data-dialogue-mirror] .dialogue-meta {
            left: auto;
            right: 16px;
        }
        .dialogue-script .dialogue-meta-work-row {
            padding-inline-start: 18px;
        }
        .dialogue-script [data-dialogue-mirror] .dialogue-meta-work-row {
            padding-inline-start: 0;
            padding-inline-end: 18px;
        }
        .dialogue-script .dialogue-meta-pendant-tassel {
            height: 14px;
        }
        .dialogue-script .dialogue-meta-pendant-bead {
            display: none;
        }
        .dialogue-script .dialogue-meta-episode {
            margin-block-start: 4px;
            padding-inline-start: 24px;
            gap: 6px;
        }
        .dialogue-script [data-dialogue-mirror] .dialogue-meta-episode {
            padding-inline-start: 0;
            padding-inline-end: 24px;
        }
        .dialogue-script .dialogue-ep-thread {
            width: 16px;
        }
        .dialogue-script .dialogue-prelude {
            padding: 0 0 0 22px;
            gap: 6px;
        }
        .dialogue-script [data-dialogue-mirror] .dialogue-prelude {
            padding: 0 22px 0 0;
        }
        .dialogue-script .dialogue-prelude-episode {
            padding-inline-start: 12px;
        }
        .dialogue-script [data-dialogue-mirror] .dialogue-prelude-episode {
            padding-inline-start: 0;
            padding-inline-end: 12px;
        }
        .dialogue-script .dialogue-poster .dialogue-column {
            --dialogue-rail-inset: 12px;
            display: flex;
            flex-direction: column;
            align-items: stretch;
            padding: 0 16px;
        }
        .dialogue-script .dialogue-poster .dialogue-window {
            grid-area: auto;
            block-size: auto;
            inline-size: calc(100% + 2 * var(--dialogue-rail-inset));
            margin-inline: calc(-1 * var(--dialogue-rail-inset));
            mask-image: linear-gradient(to bottom, transparent 0%, black 12%, black 90%, transparent 100%);
        }
        .dialogue-script .dialogue-poster[data-dialogue-mirror] .dialogue-window {
            inline-size: calc(100% + 2 * var(--dialogue-rail-inset));
            align-self: flex-end;
            margin-left: 0;
        }
        .dialogue-script .dialogue-poster .dialogue-window[data-dialogue-tight] { mask-image: none; }
        .dialogue-script .dialogue-waveform-wrap {
            block-size: 28px;
        }
        .dialogue-script .dialogue-footer {
            bottom: 8px;
            left: 16px;
            right: auto;
        }
        .dialogue-script .dialogue-poster[data-dialogue-mirror] .dialogue-footer {
            left: auto;
            right: 16px;
        }
        .dialogue-script .dialogue-poster .dialogue-description:not([hidden]) {
            display: block;
        }
        .dialogue-script .dialogue-poster .dialogue-description > span {
            display: inline-flex;
        }
        .dialogue-script .dialogue-poster .dialogue-description > span::before {
            display: block;
        }
        .dialogue-script .dialogue-cover-column:not([hidden]) {
            flex: 0 0 clamp(110px, 24vw, 180px);
            padding: 0 16px 0 10px;
        }
        .dialogue-script .dialogue-poster[data-dialogue-mirror] .dialogue-cover-column:not([hidden]) {
            padding: 0 10px 0 16px;
        }
        .dialogue-script .dialogue-poster { --dialogue-cover-inner: clamp(96px, 22vw, 160px); }
    }
`;
