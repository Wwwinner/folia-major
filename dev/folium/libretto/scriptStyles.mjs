// 「深夜窗影光室」样式表：对标概念图 1 的 52% 黄金焦点排版、逐行独立轨道定位、方向性物理封面投影与无串扰作用域隔离。
import { MONET_SCALE_EASE, MONET_SCALE_MS } from './monetType.mjs';

export const scriptStyles = `
    .libretto-stage {
        position: absolute;
        inset: 0;
        overflow: clip;
        pointer-events: none;
        container-type: size;
        color: var(--window-ink);
        background: var(--window-bg);
        --libretto-gutter: clamp(24px, 4.4vw, 68px);
    }
    .libretto-stage[data-window-transparent] {
        background: transparent;
    }
    .libretto-stage .libretto-window-backdrop {
        position: absolute;
        inset: 0;
        z-index: 0;
        width: 100%;
        height: 100%;
        display: block;
        pointer-events: none;
    }
    .libretto-stage .libretto-poster {
        position: absolute;
        inset: 0;
        z-index: 1;
        box-sizing: border-box;
        inline-size: min(100%, var(--libretto-composition));
        margin-inline: auto;
        display: flex;
        align-items: center;
        --libretto-gutter: clamp(24px, 4.4vw, 68px);
        --libretto-side: 1;
    }
    .libretto-stage .libretto-poster[data-libretto-mirror] {
        --libretto-side: -1;
        flex-direction: row-reverse;
        text-align: right;
    }
    .libretto-stage [hidden] { display: none !important; }
    /* 顶边双珠垂链报头，作品名和集数两行对齐，选择器覆盖普通海报和带封面的海报。 */
    .libretto-stage .libretto-poster .libretto-meta,
    .libretto-stage .libretto-poster[data-libretto-cover] .libretto-meta {
        position: absolute;
        z-index: 3;
        top: 0;
        left: var(--libretto-gutter);
        right: auto;
        margin: 0;
        --libretto-meta-drop: clamp(22px, 3.6vh, 34px);
        --libretto-meta-indent: 36px;
        padding: var(--libretto-meta-drop) 0 0;
        border: 0;
        overflow: visible;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 0;
        max-inline-size: min(56vw, 660px);
        color: var(--window-meta);
        font-size: clamp(1.16rem, 1.5vw, 1.38rem);
        font-weight: var(--libretto-base-weight);
        line-height: 1.25;
        text-shadow: 0 2px 12px var(--window-shadow);
    }
    .libretto-stage .libretto-meta::after { content: none; }
    .libretto-stage .libretto-poster[data-libretto-mirror] .libretto-meta {
        left: auto;
        right: var(--libretto-gutter);
        margin: 0;
        align-items: flex-end;
    }
    .libretto-stage :is(.libretto-meta-pendant, .libretto-prelude-pendant) {
        position: absolute;
        top: 0;
        left: 0;
        width: 26px;
        height: 100%;
        overflow: visible;
        pointer-events: none;
    }
    .libretto-stage .libretto-prelude-pendant {
        width: 34px;
    }
    .libretto-stage [data-libretto-mirror] :is(.libretto-meta-pendant, .libretto-prelude-pendant) {
        left: auto;
        right: 0;
    }
    .libretto-stage .libretto-meta-pendant:not([data-pendant-art-ready]) > :is(.libretto-meta-pendant-art, .libretto-meta-pendant-halo),
    .libretto-stage .libretto-prelude-pendant:not([data-pendant-art-ready]) > :is(.libretto-prelude-pendant-art, .libretto-prelude-pendant-halo),
    .libretto-stage .libretto-meta-pendant[data-pendant-art-ready] > :is(.libretto-meta-pendant-thread, .libretto-meta-pendant-pearl, .libretto-meta-pendant-tassel, .libretto-meta-pendant-bead),
    .libretto-stage .libretto-prelude-pendant[data-pendant-art-ready] > :is(.libretto-prelude-pendant-thread, .libretto-prelude-pendant-pearl, .libretto-prelude-pendant-tassel, .libretto-prelude-pendant-bead) {
        display: none;
    }
    .libretto-stage :is(.libretto-meta-pendant-art, .libretto-prelude-pendant-art) {
        position: absolute;
        z-index: 1;
        left: 50%;
        transform: translateX(-50%);
        width: auto;
        max-width: none;
        max-height: none;
        pointer-events: none;
        filter: brightness(1.02) contrast(1.05);
    }
    .libretto-stage .libretto-prelude-pendant-art {
        -webkit-mask-image: linear-gradient(180deg, transparent 0%, transparent 34%, black 56%, black 100%);
        mask-image: linear-gradient(180deg, transparent 0%, transparent 34%, black 56%, black 100%);
    }
    .libretto-stage[data-window-daylight] :is(.libretto-meta-pendant-art, .libretto-prelude-pendant-art) {
        filter: contrast(1.06) drop-shadow(0 1px 2px rgb(82 62 36 / .22));
    }
    .libretto-stage :is(.libretto-meta-pendant-halo, .libretto-prelude-pendant-halo) {
        position: absolute;
        z-index: 0;
        left: 50%;
        border-radius: 9999px;
        transform: translate(-50%, -50%);
        pointer-events: none;
    }
    .libretto-stage :is(.libretto-meta-pendant-halo-primary, .libretto-prelude-pendant-halo-primary) {
        opacity: .78;
        --libretto-pendant-halo-peak: .90;
        background: radial-gradient(circle, rgb(255 240 206 / .46) 0%, rgb(242 204 142 / .24) 22%, rgb(226 181 118 / .10) 42%, rgb(226 181 118 / .03) 58%, transparent 72%);
    }
    .libretto-stage :is(.libretto-meta-pendant-halo-secondary, .libretto-prelude-pendant-halo-secondary) {
        opacity: .56;
        --libretto-pendant-halo-peak: .68;
        background: radial-gradient(circle, rgb(255 240 206 / .42) 0%, rgb(236 196 134 / .18) 26%, rgb(226 181 118 / .05) 50%, transparent 70%);
    }
    .libretto-stage .libretto-meta-pendant-halo-primary {
        width: 50px;
        height: 50px;
    }
    .libretto-stage .libretto-meta-pendant-halo-secondary {
        width: 26px;
        height: 26px;
    }
    .libretto-stage .libretto-prelude-pendant-halo-primary {
        width: 72px;
        height: 72px;
    }
    .libretto-stage .libretto-prelude-pendant-halo-secondary {
        width: 36px;
        height: 36px;
    }
    .libretto-stage[data-window-daylight] :is(.libretto-meta-pendant-halo, .libretto-prelude-pendant-halo) {
        opacity: 0;
    }
    @media (prefers-reduced-motion: no-preference) {
        .libretto-stage[data-libretto-motion]:not([data-window-daylight]) .libretto-meta-pendant-halo,
        .libretto-stage[data-libretto-motion]:not([data-window-daylight]) .libretto-prelude:not([data-prelude-exiting]) .libretto-prelude-pendant-halo {
            animation: libretto-pendant-halo-breathe 6.4s ease-in-out infinite;
        }
    }
    @keyframes libretto-pendant-halo-breathe {
        50% {
            opacity: var(--libretto-pendant-halo-peak);
            transform: translate(-50%, -50%) scale(1.06);
        }
    }
    .libretto-stage .libretto-meta-pendant-thread {
        position: absolute;
        top: -12px;
        left: 50%;
        transform: translateX(-50%);
        width: 1px;
        height: calc(var(--libretto-meta-drop) + .44em + 12px);
        background: linear-gradient(
            180deg,
            color-mix(in srgb, var(--window-speaker) 4%, transparent) 0%,
            color-mix(in srgb, var(--window-speaker) 42%, transparent) 55%,
            color-mix(in srgb, var(--window-ink) 86%, var(--window-speaker)) 100%
        );
    }
    .libretto-stage .libretto-meta-pendant-pearl {
        position: absolute;
        top: calc(var(--libretto-meta-drop) + .44em);
        left: 50%;
        transform: translateX(-50%);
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
    .libretto-stage .libretto-meta-pendant-tassel {
        position: absolute;
        top: calc(var(--libretto-meta-drop) + .44em + 8px);
        left: 50%;
        transform: translateX(-50%);
        width: 1px;
        height: 22px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--window-speaker) 48%, transparent) 0%, transparent 100%);
    }
    .libretto-stage .libretto-meta-pendant-bead {
        position: absolute;
        top: calc(var(--libretto-meta-drop) + .44em + 21px);
        left: 50%;
        transform: translateX(-50%);
        width: 3.5px;
        height: 3.5px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-ink) 74%, var(--window-speaker));
        box-shadow: 0 0 6px var(--window-halo-inner);
    }
    .libretto-stage[data-window-daylight] .libretto-poster .libretto-meta,
    .libretto-stage[data-window-daylight] .libretto-poster[data-libretto-cover] .libretto-meta {
        text-shadow: none;
    }
    .libretto-stage[data-window-daylight] .libretto-meta-pendant-thread,
    .libretto-stage[data-window-daylight] .libretto-prelude-pendant-thread {
        background: linear-gradient(
            180deg,
            transparent 0%,
            color-mix(in srgb, var(--window-speaker) 34%, transparent) 55%,
            color-mix(in srgb, var(--window-speaker) 64%, transparent) 100%
        );
    }
    .libretto-stage[data-window-daylight] .libretto-meta-pendant-pearl {
        box-sizing: border-box;
        width: 7px;
        height: 7px;
        background: var(--window-bg);
        border: 1.25px solid color-mix(in srgb, var(--window-speaker) 78%, var(--window-ink));
        box-shadow: none;
    }
    .libretto-stage[data-window-daylight] .libretto-prelude-pendant-pearl {
        box-sizing: border-box;
        width: 9px;
        height: 9px;
        background: var(--window-bg);
        border: 1.5px solid color-mix(in srgb, var(--window-speaker) 78%, var(--window-ink));
        box-shadow: none;
    }
    .libretto-stage[data-window-daylight] .libretto-meta-pendant-tassel,
    .libretto-stage[data-window-daylight] .libretto-prelude-pendant-tassel {
        background: linear-gradient(180deg, color-mix(in srgb, var(--window-speaker) 38%, transparent) 0%, transparent 100%);
    }
    .libretto-stage[data-window-daylight] .libretto-meta-pendant-bead {
        width: 2.5px;
        height: 2.5px;
        background: color-mix(in srgb, var(--window-speaker) 58%, transparent);
        box-shadow: none;
    }
    .libretto-stage[data-window-daylight] .libretto-prelude-pendant-bead {
        width: 3px;
        height: 3px;
        background: color-mix(in srgb, var(--window-speaker) 58%, transparent);
        box-shadow: none;
    }
    .libretto-stage :is(.libretto-meta-work-row, .libretto-meta-episode) {
        box-sizing: border-box;
        display: inline-flex;
        max-inline-size: 100%;
        min-inline-size: 0;
        padding-inline-start: var(--libretto-meta-indent);
    }
    .libretto-stage [data-libretto-mirror] :is(.libretto-meta-work-row, .libretto-meta-episode) {
        flex-direction: row-reverse;
        padding-inline-start: 0;
        padding-inline-end: var(--libretto-meta-indent);
    }
    .libretto-stage .libretto-meta-work-row {
        align-items: baseline;
    }
    .libretto-stage .libretto-title {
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
        font-weight: var(--libretto-lyric-weight);
        line-height: inherit;
        letter-spacing: .13em;
        background: linear-gradient(180deg, var(--window-ink) 16%, color-mix(in srgb, var(--window-speaker) 46%, var(--window-ink)) 100%);
        -webkit-background-clip: text;
        background-clip: text;
        color: transparent;
        text-shadow: none;
        filter: drop-shadow(0 2px 10px var(--window-shadow)) drop-shadow(0 0 12px var(--window-halo-outer));
    }
    .libretto-stage[data-window-daylight] .libretto-title {
        background: none;
        color: var(--window-ink);
        filter: none;
        text-shadow: none;
    }
    .libretto-stage .libretto-artist,
    .libretto-stage .libretto-album {
        display: none;
        margin: 0;
        font-size: inherit;
        line-height: inherit;
    }
    .libretto-stage .libretto-meta-episode {
        margin-block-start: 7px;
        align-items: center;
        gap: 7px;
        font-family: inherit;
        font-size: .60em;
        font-weight: var(--libretto-base-weight);
        line-height: 1.24;
    }
    .libretto-stage [data-libretto-mirror] .libretto-meta-episode {
        justify-content: flex-start;
    }
    .libretto-stage :is(.libretto-meta-episode, .libretto-prelude-episode) {
        font-style: normal;
    }
    .libretto-stage :is(.libretto-meta-ep-index, .libretto-prelude-ep-index) {
        flex: 0 0 auto;
        white-space: nowrap;
        font-family: inherit;
        font-variant-numeric: tabular-nums;
        font-weight: var(--libretto-base-weight);
        letter-spacing: .12em;
        color: color-mix(in srgb, var(--window-speaker) 82%, var(--window-ink));
        opacity: .76;
        text-shadow: 0 1px 6px var(--window-shadow);
    }
    .libretto-stage[data-window-daylight] :is(.libretto-meta-ep-index, .libretto-prelude-ep-index) {
        color: color-mix(in srgb, var(--window-speaker) 84%, var(--window-ink));
        opacity: .78;
        text-shadow: none;
    }
    .libretto-stage :is(.libretto-meta-ep-sep, .libretto-prelude-ep-sep) {
        flex: none;
        color: var(--window-speaker);
        opacity: .38;
        text-shadow: none;
    }
    .libretto-stage[data-window-daylight] :is(.libretto-meta-ep-sep, .libretto-prelude-ep-sep) {
        opacity: .40;
    }
    .libretto-stage :is(.libretto-meta-ep-title, .libretto-prelude-ep-title) {
        display: block;
        flex: 0 1 auto;
        min-inline-size: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: var(--libretto-base-weight);
        letter-spacing: .16em;
        color: color-mix(in srgb, var(--window-ink) 74%, var(--window-speaker));
        opacity: .72;
        text-shadow: 0 1px 6px var(--window-shadow);
    }
    .libretto-stage[data-window-daylight] :is(.libretto-meta-ep-title, .libretto-prelude-ep-title) {
        color: color-mix(in srgb, var(--window-ink) 68%, var(--window-speaker));
        opacity: .74;
        text-shadow: none;
    }
    .libretto-stage .libretto-column {
        position: relative;
        box-sizing: border-box;
        flex: 1;
        height: 100%;
        padding: 0 var(--libretto-gutter);
        min-inline-size: 0;
        display: flex;
        flex-direction: column;
        align-items: stretch;
        justify-content: center;
    }
    .libretto-stage .libretto-window {
        position: relative;
        flex: 1 1 0;
        min-block-size: 0;
        max-inline-size: calc(960px * var(--libretto-screen-scale));
        margin-inline: calc(-1 * var(--libretto-rail-inset));
        overflow: clip;
        touch-action: pan-x pinch-zoom;
        mask-image: linear-gradient(to bottom, transparent 0%, transparent 12%, black 24%, black 86%, transparent 100%);
        outline: none;
    }
    .libretto-stage .libretto-window[data-libretto-tight] { mask-image: none; }
    .libretto-stage [data-libretto-mirror] .libretto-window {
        width: calc(100% + 2 * var(--libretto-rail-inset));
        align-self: flex-end;
        justify-self: end;
        margin-left: 0;
    }
    .libretto-stage .libretto-window:has([data-libretto-overflow]) { touch-action: pan-y pinch-zoom; }
    .libretto-stage[data-libretto-interactive] .libretto-window,
    .libretto-stage[data-libretto-interactive] .libretto-back { pointer-events: auto; }
    .libretto-stage .libretto-stack {
        position: absolute;
        inset-block: 0;
        inset-inline: var(--libretto-rail-inset);
        font-weight: var(--libretto-lyric-weight);
        font-size: var(--libretto-font);
        line-height: 1.24;
        letter-spacing: 0;
        will-change: auto;
    }
    .libretto-stage .libretto-stack .libretto-cue,
    .libretto-stage .libretto-stack .libretto-cue + .libretto-cue,
    .libretto-stage .libretto-stack .libretto-cue + [data-libretto-state="active"],
    .libretto-stage .libretto-stack [data-libretto-state="active"] + .libretto-cue {
        position: absolute;
        inset-block-start: 0;
        inset-inline: 0;
        margin: 0;
        min-inline-size: 0;
        will-change: transform;
    }
    .libretto-stage .libretto-stack .libretto-cue[data-libretto-exiting] {
        pointer-events: none;
        z-index: 1;
    }
    .libretto-stage .libretto-text {
        position: relative;
        z-index: 1;
        display: block;
        inline-size: 100%;
        padding: 0 8px 0 0;
        border: 0;
        background: none;
        --libretto-cue-ink: var(--window-ink);
        color: var(--libretto-cue-ink);
        opacity: var(--libretto-cue-opacity, 1);
        transform-origin: left top;
        transform: scale(var(--libretto-cue-scale, 1));
        filter: blur(var(--libretto-cue-blur, 0px));
        font: inherit;
        white-space: pre-wrap;
        text-wrap: pretty;
        overflow-wrap: break-word;
        text-align: left;
    }
    .libretto-stage [data-libretto-mirror] .libretto-text,
    .libretto-stage .libretto-text:has(.libretto-line:dir(rtl)) { text-align: right; transform-origin: right top; }
    .libretto-stage [data-libretto-mirror] .libretto-text { padding: 0 0 0 8px; }
    /* 说话人眉标：剧场微光提示点（台词实心 / 心声空心） + 角色名（括号备注） + 声道微标签 */
    .libretto-stage .libretto-speaker {
        display: flex;
        align-items: center;
        gap: 7px;
        margin-block-end: max(8px, .26em);
        font-size: max(13px, .39em);
        font-weight: var(--libretto-base-weight);
        line-height: 1.25;
        letter-spacing: .06em;
        color: var(--window-speaker);
        text-shadow: 0 0 14px var(--window-halo-outer), 0 2px 8px var(--window-shadow);
    }
    .libretto-stage .libretto-speaker-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        width: 10px;
        height: 10px;
        color: var(--window-speaker);
    }
    .libretto-stage .libretto-speaker-icon::before {
        content: '';
        box-sizing: border-box;
        width: 6px;
        height: 6px;
        border-radius: 9999px;
        background: currentColor;
        box-shadow: 0 0 8px var(--window-halo-inner), 0 0 14px var(--window-halo-outer);
    }
    .libretto-stage .libretto-speaker-icon[data-voice="inner"]::before {
        width: 7px;
        height: 7px;
        background: transparent;
        border: 1.5px solid currentColor;
        box-shadow: 0 0 7px var(--window-halo-inner);
    }
    .libretto-stage [data-libretto-state="past"] .libretto-speaker-icon::before {
        opacity: .34;
        transform: scale(.82);
        box-shadow: none;
    }
    .libretto-stage .libretto-speaker-identity {
        display: inline-flex;
        align-items: baseline;
        min-inline-size: 0;
    }
    .libretto-stage .libretto-speaker-parens {
        display: inline-flex;
        align-items: baseline;
    }
    .libretto-stage .libretto-speaker-paren {
        font-weight: var(--libretto-base-weight);
        letter-spacing: .02em;
        opacity: .76;
    }
    .libretto-stage .libretto-speaker-paren[data-ascii] {
        margin-inline-start: .25em;
    }
    .libretto-stage .libretto-speaker-tags {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex: none;
    }
    .libretto-stage .libretto-speaker-tag {
        display: inline-flex;
        align-items: center;
        padding: 0 6px;
        border-radius: 3px;
        border: 1px solid color-mix(in srgb, var(--window-speaker) 38%, transparent);
        background: color-mix(in srgb, var(--window-speaker) 11%, transparent);
        font-size: .82em;
        font-weight: var(--libretto-base-weight);
        line-height: 1.35;
        letter-spacing: .08em;
        color: var(--window-speaker);
        opacity: .92;
        text-shadow: none;
    }
    .libretto-stage [data-libretto-state="past"] .libretto-speaker {
        opacity: .76;
        text-shadow: none;
    }
    .libretto-stage [data-libretto-mirror] .libretto-speaker,
    .libretto-stage .libretto-text:has(.libretto-line:dir(rtl)) .libretto-speaker {
        justify-content: flex-end;
    }
    .libretto-stage .libretto-cue[data-same-speaker] .libretto-speaker { display: none; }
    .libretto-stage .libretto-line {
        position: relative;
        display: block;
        padding-block: max(4px, .08em) max(8px, .18em);
    }
    .libretto-stage .libretto-cue[data-libretto-kind="stage"] .libretto-line {
        padding-inline-start: 14px;
        border-inline-start: 1.5px solid color-mix(in srgb, var(--window-accent) 52%, transparent);
        font-size: .84em;
        font-style: italic;
        font-weight: var(--libretto-base-weight);
    }
    .libretto-stage [data-libretto-mirror] .libretto-cue[data-libretto-kind="stage"] .libretto-line {
        padding-inline-start: 0;
        border-inline-start: 0;
        padding-inline-end: 14px;
        border-inline-end: 1.5px solid color-mix(in srgb, var(--window-accent) 52%, transparent);
    }
    .libretto-stage .libretto-cue[data-libretto-kind="stage"] .libretto-line-content {
        opacity: .88;
    }
    .libretto-stage .libretto-aside {
        font-size: .82em;
        font-style: italic;
        font-weight: var(--libretto-base-weight);
        opacity: .72;
    }
    .libretto-stage .libretto-cue[data-libretto-kind="stage"] .libretto-aside {
        font-size: 1em;
        opacity: 1;
    }
    .libretto-stage .libretto-cue[data-libretto-kind="speech"] .libretto-halo .libretto-aside {
        text-shadow: none;
    }
    .libretto-stage .libretto-line[data-edge-fade="ltr"] {
        mask-image: linear-gradient(90deg, black 0%, black calc(100% - max(24px, .9em)), transparent 100%);
        mask-clip: no-clip;
    }
    .libretto-stage .libretto-line[data-edge-fade="rtl"] {
        mask-image: linear-gradient(270deg, black 0%, black calc(100% - max(24px, .9em)), transparent 100%);
        mask-clip: no-clip;
    }
    .libretto-stage .libretto-line-content {
        display: block;
        position: relative;
        text-shadow: none;
    }
    .libretto-stage .libretto-cue[data-libretto-state="active"] .libretto-line-content {
        text-shadow: 0 0 8px var(--window-halo-inner), 0 2px 14px var(--window-shadow), 0 0 22px var(--window-halo-outer);
    }
    /* 焦点句全程保持同一合成层与无滤镜状态，入场、滚动停稳前后字形质感一致，不出现清晰度跳变 */
    .libretto-stage .libretto-cue[data-libretto-state="active"] .libretto-text {
        filter: none;
        will-change: transform, opacity;
    }
    .libretto-stage .libretto-halo {
        position: absolute;
        inset: 0;
        padding: inherit;
        color: transparent;
        pointer-events: none;
        user-select: none;
        opacity: 0;
        text-shadow: 0 0 .32em var(--window-halo-inner), 0 0 .78em var(--window-halo-outer);
    }
    .libretto-stage .libretto-halo[data-lit] { will-change: opacity; }
    .libretto-stage .libretto-text[data-libretto-overflow] {
        max-block-size: calc(var(--libretto-rail-height) / var(--libretto-cue-scale, 1));
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent;
        touch-action: pan-y pinch-zoom;
    }
    .libretto-stage .libretto-cue[data-libretto-state="active"] .libretto-text[data-libretto-overflow] {
        max-block-size: calc(var(--libretto-active-rail-height) / var(--libretto-cue-scale, 1));
    }
    .libretto-stage .libretto-text[data-libretto-chorus] {
        --libretto-cue-ink: color-mix(in srgb, var(--window-ink) 74%, var(--window-accent));
    }
    .libretto-stage .libretto-text[data-libretto-chorus] .libretto-halo {
        text-shadow: 0 0 .42em var(--window-halo-inner), 0 0 .95em var(--window-halo-outer);
    }
    /* 日间纸页剧本：彻底关闭字体光晕、橘色底块与呼吸阴影，保持印刷级清晰墨色 */
    .libretto-stage[data-window-daylight] .libretto-halo {
        display: none;
    }
    .libretto-stage[data-window-daylight] .libretto-cue[data-libretto-state="active"] .libretto-line-content,
    .libretto-stage[data-window-daylight] .libretto-speaker,
    .libretto-stage[data-window-daylight] .libretto-back,
    .libretto-stage[data-window-daylight] .libretto-prelude-title,
    .libretto-stage[data-window-daylight] .libretto-prelude[data-prelude-fallback] .libretto-prelude-title {
        text-shadow: none;
    }
    .libretto-stage[data-window-daylight] .libretto-text[data-libretto-chorus] {
        --libretto-cue-ink: var(--window-ink);
    }
    .libretto-stage[data-window-daylight] .libretto-speaker-icon::before,
    .libretto-stage[data-window-daylight] .libretto-speaker-icon[data-voice="inner"]::before {
        box-shadow: none;
    }
    .libretto-stage[data-window-daylight] .libretto-speaker-tag {
        border-color: color-mix(in srgb, var(--window-speaker) 34%, transparent);
        background: color-mix(in srgb, var(--window-speaker) 8%, transparent);
    }
    .libretto-stage[data-window-daylight] .libretto-cue[data-libretto-kind="stage"] .libretto-line {
        border-inline-start-color: color-mix(in srgb, var(--window-speaker) 42%, transparent);
    }
    .libretto-stage[data-window-daylight] [data-libretto-mirror] .libretto-cue[data-libretto-kind="stage"] .libretto-line {
        border-inline-end-color: color-mix(in srgb, var(--window-speaker) 42%, transparent);
    }
    .libretto-stage .libretto-subtitle {
        display: block;
        max-block-size: calc(2 * 1.32em);
        overflow: hidden;
        white-space: pre-wrap;
        overflow-wrap: break-word;
        color: var(--window-secondary);
        font-family: var(--libretto-subtitle-font);
        font-weight: var(--libretto-subtitle-weight);
        font-size: var(--libretto-subtitle-size);
        line-height: 1.32;
        letter-spacing: 0;
        margin-block: max(8px, .35em) max(4px, .12em);
    }
    .libretto-stage .libretto-subtitle[data-clipped] {
        mask-image: linear-gradient(180deg, black 0%, black calc(100% - max(10px, .65em)), transparent 100%);
    }
    .libretto-stage .libretto-subtitle-exit {
        position: absolute;
        inset-inline: 0;
        margin-block: 0;
        padding: 0 8px 0 0;
        pointer-events: none;
        user-select: none;
    }
    .libretto-stage [data-libretto-mirror] .libretto-subtitle-exit {
        padding: 0 0 0 8px;
        text-align: right;
    }
    /* 待续细光丝独立定位，沿台词轨道移动。 */
    .libretto-stage .libretto-lead-wrap {
        --libretto-lead-overhang: 0px;
        position: absolute;
        inset-block-start: 0;
        inset-inline-start: calc(var(--libretto-rail-inset) - var(--libretto-lead-overhang));
        z-index: 2;
        display: block;
        margin: 0;
        inline-size: min(calc(100% - 2 * var(--libretto-rail-inset)), clamp(200px, 86%, 640px));
        pointer-events: none;
        user-select: none;
        will-change: transform;
    }
    .libretto-stage [data-libretto-mirror] .libretto-lead-wrap {
        inset-inline-start: auto;
        inset-inline-end: calc(var(--libretto-rail-inset) - var(--libretto-lead-overhang));
        margin: 0;
    }
    .libretto-stage .libretto-lead-wrap[data-libretto-lead-canvas] {
        --libretto-lead-overhang: 16px;
        inline-size: calc(100% - 2 * var(--libretto-rail-inset) + 2 * var(--libretto-lead-overhang));
        block-size: 56px;
    }
    .libretto-stage .libretto-lead-canvas {
        display: block;
        inline-size: 100%;
        block-size: 100%;
        translate: 0 -0.5px;
    }
    .libretto-stage .libretto-lead-hairline {
        display: block;
        height: 1px;
        background: linear-gradient(90deg, transparent, var(--window-wave-rail) 22%, var(--window-wave-core) 50%, var(--window-wave-rail) 78%, transparent);
        opacity: .68;
    }
    /* 底部浮动交互栏（仅在回看按钮或常显描述时显现，远离宿主底边进度胶囊） */
    .libretto-stage .libretto-footer {
        position: absolute;
        z-index: 3;
        bottom: clamp(22px, 3.4vh, 34px);
        left: var(--libretto-gutter);
        display: flex;
        align-items: center;
        gap: 12px;
    }
    .libretto-stage [data-libretto-mirror] .libretto-footer {
        left: auto;
        right: var(--libretto-gutter);
        flex-direction: row-reverse;
    }
    .libretto-stage .libretto-description {
        position: relative;
        margin: 0;
        padding: 0;
        align-self: start;
    }
    .libretto-stage [data-libretto-mirror] .libretto-description { align-self: end; }
    .libretto-stage[data-libretto-interactive] .libretto-description { pointer-events: auto; }
    .libretto-stage[data-libretto-interactive] .libretto-description[data-visibility="auto"]::before {
        content: '';
        position: absolute;
        inset: -10px -20px -18px;
    }
    .libretto-stage .libretto-description > span {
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
    .libretto-stage .libretto-description > span::before {
        content: '';
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: var(--window-accent);
    }
    .libretto-stage .libretto-description[data-visibility="always"] > span,
    .libretto-stage .libretto-description:hover > span,
    .libretto-stage .libretto-description > span:focus-visible { opacity: 1; }
    @media (hover: none) { .libretto-stage .libretto-description > span { opacity: 1; } }
    @media (prefers-reduced-motion: no-preference) {
        .libretto-stage .libretto-description > span { transition: opacity .2s; }
    }
    /* 右侧精装画幅封面：锐利 3px 建筑倒角 + 朝向左下的物理方向投影 + 世界坐标同源受光层 */
    .libretto-stage .libretto-cover-column { display: none; }
    .libretto-stage .libretto-cover-slot {
        position: relative;
        inline-size: 100%;
        max-inline-size: var(--libretto-cover-inner);
        transform: translateY(-4%);
    }
    .libretto-stage .libretto-cover-box { position: relative; inline-size: 100%; }
    .libretto-stage .libretto-cover-box:has(.libretto-cover-hanger:is(:hover, :focus-visible)) { z-index: 5; }
    /* 普通、正方形和长方形封面共用这组边框样式，保持圆角与阴影一致。 */
    .libretto-stage .libretto-poster .libretto-cover-frame,
    .libretto-stage .libretto-poster[data-libretto-cover="square"] .libretto-cover-frame,
    .libretto-stage .libretto-poster[data-libretto-cover="rectangular"] .libretto-cover-frame {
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
    .libretto-stage .libretto-poster[data-libretto-mirror] .libretto-cover-frame,
    .libretto-stage .libretto-poster[data-libretto-cover="square"][data-libretto-mirror] .libretto-cover-frame,
    .libretto-stage .libretto-poster[data-libretto-cover="rectangular"][data-libretto-mirror] .libretto-cover-frame {
        box-shadow:
            18px 22px 46px rgb(0 0 0 / .68),
            4px 6px 14px rgb(0 0 0 / .48),
            0 0 0 1px color-mix(in srgb, var(--window-ink) 8%, transparent);
    }
    .libretto-stage .libretto-cover-frame::after {
        content: '';
        position: absolute;
        inset: 0;
        z-index: 3;
        pointer-events: none;
        border-radius: inherit;
        box-shadow: inset -1px 1px 0 var(--window-cover-rim);
    }
    .libretto-stage [data-libretto-mirror] .libretto-cover-frame::after {
        box-shadow: inset 1px 1px 0 var(--window-cover-rim);
    }
    .libretto-stage[data-window-daylight] .libretto-poster .libretto-cover-frame,
    .libretto-stage[data-window-daylight] .libretto-poster[data-libretto-cover="square"] .libretto-cover-frame,
    .libretto-stage[data-window-daylight] .libretto-poster[data-libretto-cover="rectangular"] .libretto-cover-frame {
        background: color-mix(in srgb, var(--window-bg) 92%, white);
        box-shadow:
            -14px 18px 38px var(--window-cover-shadow, rgb(52 44 36 / .18)),
            -3px 6px 14px rgb(34 30 34 / .10),
            0 0 0 1px rgb(40 36 42 / .07);
    }
    .libretto-stage[data-window-daylight] .libretto-poster[data-libretto-mirror] .libretto-cover-frame,
    .libretto-stage[data-window-daylight] .libretto-poster[data-libretto-cover="square"][data-libretto-mirror] .libretto-cover-frame,
    .libretto-stage[data-window-daylight] .libretto-poster[data-libretto-cover="rectangular"][data-libretto-mirror] .libretto-cover-frame {
        box-shadow:
            14px 18px 38px var(--window-cover-shadow, rgb(52 44 36 / .18)),
            3px 6px 14px rgb(34 30 34 / .10),
            0 0 0 1px rgb(40 36 42 / .07);
    }
    .libretto-stage[data-window-daylight] .libretto-cover-frame::after {
        box-shadow: inset -1px 1px 0 rgb(255 255 255 / .58);
    }
    .libretto-stage[data-window-daylight] [data-libretto-mirror] .libretto-cover-frame::after {
        box-shadow: inset 1px 1px 0 rgb(255 255 255 / .58);
    }
    .libretto-stage .libretto-poster[data-libretto-cover="square"] .libretto-cover-frame {
        inline-size: 100%;
        margin-left: 0;
        aspect-ratio: 1;
    }
    .libretto-stage .libretto-poster[data-libretto-cover="rectangular"] .libretto-cover-frame {
        inline-size: 86%;
        margin-inline: auto;
        aspect-ratio: .74;
    }
    .libretto-stage .libretto-cover-layers {
        position: absolute;
        inset: 0;
        overflow: hidden;
        border-radius: inherit;
        isolation: isolate;
    }
    .libretto-stage [data-libretto-cover="rectangular"] .libretto-cover-layers {
        inset: 0;
        border-radius: inherit;
    }
    .libretto-stage .libretto-cover {
        position: absolute;
        inset: 0;
        inline-size: 100%;
        block-size: 100%;
        object-fit: cover;
        mix-blend-mode: normal;
    }
    .libretto-stage .libretto-cover-light {
        position: absolute;
        inset: 0;
        z-index: 2;
        width: 100%;
        height: 100%;
        display: block;
        pointer-events: none;
        border-radius: inherit;
    }
    /* 外置左脊书封与 3D 翻开剧情简介：关闭时保持纯平面封面，开启后呈外置左脊 + 1.5px 单层封底露边 + 点击向左翻开 */
    .libretto-stage:not([data-book-cover]) .libretto-book-inside,
    .libretto-stage:not([data-book-cover]) .libretto-book-frame-art,
    .libretto-stage:not([data-book-cover]) .libretto-book-back {
        display: none;
    }
    .libretto-stage .libretto-book-art {
        position: absolute;
        inset: 0;
        border-radius: inherit;
        overflow: hidden;
    }
    .libretto-stage:not([data-book-cover]) .libretto-book-leaf,
    .libretto-stage:not([data-book-cover]) .libretto-book-front {
        position: absolute;
        inset: 0;
        border-radius: inherit;
    }
    .libretto-stage[data-book-cover] .libretto-poster .libretto-cover-frame,
    .libretto-stage[data-book-cover] .libretto-poster[data-libretto-cover="square"] .libretto-cover-frame,
    .libretto-stage[data-book-cover] .libretto-poster[data-libretto-cover="rectangular"] .libretto-cover-frame {
        overflow: visible;
        perspective: 1600px;
        border-radius: 3px;
        background: transparent;
        box-shadow: none;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-libretto-mirror] .libretto-cover-frame,
    .libretto-stage[data-book-cover] .libretto-poster[data-libretto-cover="square"][data-libretto-mirror] .libretto-cover-frame,
    .libretto-stage[data-book-cover] .libretto-poster[data-libretto-cover="rectangular"][data-libretto-mirror] .libretto-cover-frame {
        border-radius: 3px;
    }
    .libretto-stage[data-book-cover] .libretto-cover-frame::after {
        display: none;
    }
    .libretto-stage[data-book-cover] .libretto-book-inside {
        position: absolute;
        inset: 0;
        z-index: 1;
        border-radius: inherit;
        pointer-events: none;
        background: #141312;
        box-shadow:
            -18px 22px 46px rgb(0 0 0 / .68),
            -4px 6px 14px rgb(0 0 0 / .48);
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-inside {
        box-shadow:
            18px 22px 46px rgb(0 0 0 / .68),
            4px 6px 14px rgb(0 0 0 / .48);
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-inside {
        background: #eee7db;
        box-shadow:
            -14px 18px 38px var(--window-cover-shadow, rgb(52 44 36 / .18)),
            -3px 6px 14px rgb(34 30 34 / .10);
    }
    .libretto-stage[data-book-cover][data-window-daylight] [data-libretto-mirror] .libretto-book-inside {
        box-shadow:
            14px 18px 38px var(--window-cover-shadow, rgb(52 44 36 / .18)),
            3px 6px 14px rgb(34 30 34 / .10);
    }
    /* 外侧微露的 1.5px 单层封底边（薄双页对折册结构，翻开后淡隐） */
    .libretto-stage[data-book-cover] .libretto-book-fore-edge {
        position: absolute;
        inset: 1px -1.5px 1px 6px;
        z-index: 0;
        border-radius: 0 1px 1px 0;
        background: linear-gradient(180deg, #322d27 0%, #24201c 100%);
        border: 0;
        box-shadow: 1px 1px 4px rgb(0 0 0 / .42);
        transition: opacity .22s ease-out;
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-fore-edge {
        inset: 1px 6px 1px -1.5px;
        border-radius: 1px 0 0 1px;
        box-shadow: -1px 1px 4px rgb(0 0 0 / .42);
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-fore-edge {
        background: linear-gradient(180deg, #ddd4c6 0%, #cfc3b2 100%);
        border: 0;
        box-shadow: 1px 1px 3px rgb(48 38 28 / .12);
    }
    .libretto-stage[data-book-cover][data-window-daylight] [data-libretto-mirror] .libretto-book-fore-edge {
        border: 0;
        box-shadow: -1px 1px 3px rgb(48 38 28 / .12);
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-fore-edge {
        opacity: 0;
    }
    .libretto-stage[data-book-cover] .libretto-book-page {
        position: relative;
        z-index: 1;
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        padding: 18px 18px 16px 24px;
        border-radius: inherit;
        background:
            linear-gradient(90deg, rgb(0 0 0 / .44) 0%, rgb(0 0 0 / .16) 14px, transparent 30px),
            linear-gradient(155deg, #1d1a18 0%, #141312 100%);
        box-shadow: inset 0 0 0 1px rgb(255 245 230 / .10);
        color: #f3eadc;
        opacity: 0;
        transition: opacity .3s ease-out;
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-page {
        padding: 18px 24px 16px 18px;
        background:
            linear-gradient(270deg, rgb(0 0 0 / .44) 0%, rgb(0 0 0 / .16) 14px, transparent 30px),
            linear-gradient(205deg, #1d1a18 0%, #141312 100%);
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-page {
        background:
            linear-gradient(90deg, rgb(64 52 40 / .14) 0%, rgb(64 52 40 / .05) 12px, transparent 26px),
            linear-gradient(155deg, #f8f4ec 0%, #ede6da 100%);
        box-shadow: inset 0 0 0 1px rgb(45 38 32 / .12);
        color: #25211e;
    }
    .libretto-stage[data-book-cover][data-window-daylight] [data-libretto-mirror] .libretto-book-page {
        background:
            linear-gradient(270deg, rgb(64 52 40 / .14) 0%, rgb(64 52 40 / .05) 12px, transparent 26px),
            linear-gradient(205deg, #f8f4ec 0%, #ede6da 100%);
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-inside {
        pointer-events: auto;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-page {
        opacity: 1;
    }
    .libretto-stage[data-book-cover] .libretto-book-page-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
    }
    .libretto-stage[data-book-cover] .libretto-book-eyebrow {
        font-size: 11px;
        font-weight: var(--libretto-medium-weight, 500);
        letter-spacing: .16em;
        color: var(--window-speaker);
        opacity: .92;
    }
    .libretto-stage[data-book-cover] .libretto-book-close {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        padding: 0;
        border: 1px solid color-mix(in srgb, currentColor 18%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, currentColor 6%, transparent);
        color: inherit;
        font-size: 15px;
        line-height: 1;
        cursor: pointer;
        opacity: .72;
        transition: opacity .18s ease-out, background-color .18s ease-out;
    }
    .libretto-stage[data-book-cover] .libretto-book-close:hover {
        opacity: 1;
        background: color-mix(in srgb, currentColor 14%, transparent);
    }
    .libretto-stage[data-book-cover] .libretto-book-close:focus-visible {
        opacity: 1;
        outline: 1.5px solid var(--window-speaker);
        outline-offset: 2px;
    }
    .libretto-stage[data-book-cover] .libretto-book-rule {
        flex: none;
        height: 1px;
        margin: 0 0 14px;
        background: linear-gradient(90deg, color-mix(in srgb, var(--window-speaker) 48%, transparent) 0%, color-mix(in srgb, currentColor 14%, transparent) 55%, transparent 100%);
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-rule {
        background: linear-gradient(270deg, color-mix(in srgb, var(--window-speaker) 48%, transparent) 0%, color-mix(in srgb, currentColor 14%, transparent) 55%, transparent 100%);
    }
    .libretto-stage[data-book-cover] .libretto-book-body {
        flex: 1 1 0;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding-right: 10px;
        font-family: inherit;
        font-size: 13px;
        font-weight: var(--libretto-base-weight, 400);
        line-height: 1.72;
        letter-spacing: .01em;
        text-align: left;
        color: color-mix(in srgb, currentColor 88%, transparent);
        user-select: text;
        scrollbar-width: thin;
        scrollbar-color: rgb(224 196 154 / .24) transparent;
    }
    .libretto-stage[data-book-cover] .libretto-book-body::-webkit-scrollbar {
        width: 4px;
    }
    .libretto-stage[data-book-cover] .libretto-book-body::-webkit-scrollbar-track {
        background: transparent;
    }
    .libretto-stage[data-book-cover] .libretto-book-body::-webkit-scrollbar-thumb {
        background: rgb(224 196 154 / .24);
        border-radius: 999px;
    }
    .libretto-stage[data-book-cover] .libretto-book-body::-webkit-scrollbar-thumb:hover {
        background: rgb(224 196 154 / .42);
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-body {
        scrollbar-color: rgb(92 74 52 / .24) transparent;
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-body::-webkit-scrollbar-thumb {
        background: rgb(92 74 52 / .24);
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-body::-webkit-scrollbar-thumb:hover {
        background: rgb(92 74 52 / .42);
    }
    @supports selector(::-webkit-scrollbar) {
        .libretto-stage[data-book-cover] .libretto-book-body,
        .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-body {
            scrollbar-width: auto;
            scrollbar-color: auto;
        }
        .libretto-stage[data-book-cover] .libretto-book-body::-webkit-scrollbar-button {
            display: none;
            width: 0;
            height: 0;
        }
    }
    .libretto-stage[data-book-cover] .libretto-book-body:focus-visible {
        outline: 1px solid color-mix(in srgb, var(--window-speaker) 65%, transparent);
        outline-offset: 2px;
        border-radius: 2px;
    }
    .libretto-stage[data-book-cover] .libretto-book-body p {
        margin: 0 0 9px;
        overflow-wrap: break-word;
    }
    .libretto-stage[data-book-cover] .libretto-book-body p:last-child {
        margin-bottom: 0;
    }
    .libretto-stage[data-book-cover] .libretto-book-status {
        opacity: .64;
        font-style: italic;
    }
    .libretto-stage[data-book-cover] .libretto-book-retry {
        margin-top: 8px;
        padding: 4px 12px;
        border: 1px solid color-mix(in srgb, var(--window-speaker) 42%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-speaker) 12%, transparent);
        color: inherit;
        font: inherit;
        font-size: 12px;
        cursor: pointer;
    }
    .libretto-stage[data-book-cover] .libretto-book-leaf {
        position: absolute;
        inset: 0;
        z-index: 3;
        transform-style: preserve-3d;
        transform-origin: left center;
        transition: transform .72s cubic-bezier(.22, 1, .36, 1);
        will-change: transform;
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-leaf {
        transform-origin: right center;
    }
    .libretto-stage[data-book-cover] .libretto-book-front {
        position: absolute;
        inset: 0;
        backface-visibility: hidden;
        -webkit-backface-visibility: hidden;
        border-radius: inherit;
        overflow: visible;
        background: transparent;
        box-shadow: none;
        --book-frame-top: -3.68%;
        --book-frame-right: -3.31%;
        --book-frame-bottom: -3.89%;
        --book-frame-left: -9.71%;
    }
    .libretto-stage[data-book-cover] .libretto-book-art {
        inset: 0;
        z-index: 3;
        border-radius: 0 2px 2px 0;
        box-shadow: none;
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-art {
        border-radius: 2px 0 0 2px;
    }
    /* 外置左侧鎏金星月细脊 + 夜间微月牙 / 日间浮雕弦月日章链坠贴图（严禁遮挡封面画幅） */
    .libretto-stage[data-book-cover] .libretto-book-frame-art {
        position: absolute;
        top: var(--book-frame-top);
        left: var(--book-frame-left);
        width: calc(100% - var(--book-frame-left) - var(--book-frame-right));
        height: calc(100% - var(--book-frame-top) - var(--book-frame-bottom));
        max-width: none;
        max-height: none;
        object-fit: fill;
        z-index: 1;
        pointer-events: none;
        user-select: none;
        filter: brightness(.84) contrast(1.04) drop-shadow(-4px 6px 10px rgb(0 0 0 / .44));
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-frame-art {
        filter: drop-shadow(-2px 4px 6px rgb(52 44 36 / .15));
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-frame-art {
        left: var(--book-frame-right);
        transform: scaleX(-1);
    }
    .libretto-stage[data-libretto-interactive][data-book-cover] .libretto-book-front {
        pointer-events: auto;
        cursor: pointer;
    }
    .libretto-stage[data-libretto-interactive][data-book-cover] .libretto-book-front:focus-visible {
        outline: 1.5px solid var(--window-speaker);
        outline-offset: 4px;
    }
    .libretto-stage[data-libretto-interactive][data-book-cover] .libretto-poster:not([data-book-open]) .libretto-cover-frame:hover .libretto-book-leaf {
        transform: rotateY(-9deg);
    }
    .libretto-stage[data-libretto-interactive][data-book-cover] .libretto-poster[data-libretto-mirror]:not([data-book-open]) .libretto-cover-frame:hover .libretto-book-leaf {
        transform: rotateY(9deg);
    }
    /* 翻开后的左页剧目扉页 */
    .libretto-stage[data-book-cover] .libretto-book-back {
        position: absolute;
        inset: 0;
        backface-visibility: hidden;
        -webkit-backface-visibility: hidden;
        transform: rotateY(180deg) translateZ(1px);
        border-radius: 5px 2px 2px 5px;
        pointer-events: none;
        user-select: none;
        display: grid;
        place-items: center;
        padding: 20px 26px 20px 20px;
        box-sizing: border-box;
        background:
            linear-gradient(270deg, rgb(0 0 0 / .44) 0%, rgb(0 0 0 / .16) 14px, transparent 30px),
            linear-gradient(155deg, #1b1917 0%, #131211 100%);
        box-shadow:
            inset 0 0 0 1px rgb(255 245 230 / .09),
            -12px 18px 36px rgb(0 0 0 / .56);
        color: #f3eadc;
    }
    .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-back {
        border-radius: 2px 5px 5px 2px;
        padding: 20px 20px 20px 26px;
        background:
            linear-gradient(90deg, rgb(0 0 0 / .44) 0%, rgb(0 0 0 / .16) 14px, transparent 30px),
            linear-gradient(205deg, #1b1917 0%, #131211 100%);
        box-shadow:
            inset 0 0 0 1px rgb(255 245 230 / .09),
            12px 18px 36px rgb(0 0 0 / .56);
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-back {
        background:
            linear-gradient(270deg, rgb(64 52 40 / .15) 0%, rgb(64 52 40 / .05) 12px, transparent 26px),
            linear-gradient(155deg, #f3eee5 0%, #eae2d5 100%);
        box-shadow:
            inset 0 0 0 1px rgb(45 38 32 / .11),
            -10px 14px 28px var(--window-cover-shadow, rgb(52 44 36 / .16));
        color: #25211e;
    }
    .libretto-stage[data-book-cover][data-window-daylight] [data-libretto-mirror] .libretto-book-back {
        background:
            linear-gradient(90deg, rgb(64 52 40 / .15) 0%, rgb(64 52 40 / .05) 12px, transparent 26px),
            linear-gradient(205deg, #f3eee5 0%, #eae2d5 100%);
        box-shadow:
            inset 0 0 0 1px rgb(45 38 32 / .11),
            10px 14px 28px var(--window-cover-shadow, rgb(52 44 36 / .16));
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-back {
        pointer-events: auto;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-front {
        pointer-events: none;
    }
    .libretto-stage[data-book-cover] .libretto-book-endpaper-inner {
        width: 100%;
        height: 100%;
        border: 1px solid rgb(224 196 154 / .15);
        border-radius: 2px;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 20px 20px 18px;
        text-align: center;
        pointer-events: none;
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-endpaper-inner {
        border-color: rgb(92 74 52 / .16);
    }
    .libretto-stage[data-book-cover] .libretto-book-titlepage-main {
        flex: 1;
        width: 100%;
        min-height: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding-bottom: 6px;
    }
    .libretto-stage[data-book-cover] .libretto-book-emblem {
        flex: none;
        width: 26px;
        height: 26px;
        margin-bottom: 18px;
        color: #d8b57e;
        opacity: .82;
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-emblem {
        color: #9e6b3b;
        opacity: .78;
    }
    .libretto-stage[data-book-cover] .libretto-book-emblem svg {
        display: block;
        width: 100%;
        height: 100%;
    }
    .libretto-stage[data-book-cover] .libretto-book-exlibris-title {
        margin: 0;
        max-width: 100%;
        font-family: inherit;
        font-size: 20px;
        font-weight: var(--libretto-lyric-weight, 600);
        letter-spacing: .14em;
        line-height: 1.42;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 3;
        overflow: hidden;
        overflow-wrap: anywhere;
    }
    .libretto-stage[data-book-cover] .libretto-book-exlibris-divider {
        width: 26px;
        height: 1px;
        margin: 14px 0 12px;
        flex: none;
        background: linear-gradient(90deg, transparent, rgb(224 196 154 / .55), transparent);
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-exlibris-divider {
        background: linear-gradient(90deg, transparent, rgb(140 100 58 / .48), transparent);
    }
    .libretto-stage[data-book-cover] .libretto-book-exlibris-author {
        margin: 0;
        max-width: 100%;
        font-size: 12px;
        letter-spacing: .14em;
        opacity: .66;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .libretto-stage[data-book-cover] .libretto-book-exlibris-publisher {
        flex: none;
        margin: 0;
        padding-top: 10px;
        max-width: 100%;
        font-size: 11px;
        letter-spacing: .14em;
        line-height: 1.4;
        color: var(--window-speaker, #d8b57e);
        opacity: .74;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-exlibris-publisher {
        color: var(--window-speaker, #9e6b3b);
        opacity: .76;
    }
    .libretto-stage[data-book-cover] .libretto-book-exlibris-publisher.is-actionable {
        width: fit-content;
        max-width: 100%;
        margin: 10px 0 -3px;
        padding: 0 0 3px;
        border: 0;
        background: transparent;
        cursor: pointer;
        font-family: inherit;
        text-decoration-line: underline;
        text-decoration-thickness: 1px;
        text-underline-offset: 3px;
        text-decoration-skip-ink: none;
        text-decoration-color: color-mix(in srgb, var(--window-speaker, #d8b57e) 0%, transparent);
        filter: drop-shadow(0 0 6px color-mix(in srgb, var(--window-speaker, #d8b57e) 0%, transparent));
        transition: opacity .18s ease, color .18s ease, text-decoration-color .18s ease, filter .18s ease;
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-exlibris-publisher.is-actionable {
        text-decoration-color: color-mix(in srgb, var(--window-speaker, #9e6b3b) 0%, transparent);
        filter: none;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-exlibris-publisher.is-actionable {
        pointer-events: auto;
    }
    .libretto-stage[data-book-cover] .libretto-book-exlibris-publisher.is-actionable:is(:hover, :focus-visible) {
        opacity: 1;
        outline: none;
        color: color-mix(in srgb, var(--window-speaker, #d8b57e) 74%, #fff7e6);
        text-decoration-color: color-mix(in srgb, var(--window-speaker, #d8b57e) 76%, transparent);
        filter: drop-shadow(0 0 6px color-mix(in srgb, var(--window-speaker, #d8b57e) 42%, transparent));
    }
    .libretto-stage[data-book-cover][data-window-daylight] .libretto-book-exlibris-publisher.is-actionable:is(:hover, :focus-visible) {
        color: color-mix(in srgb, var(--window-speaker, #9e6b3b) 86%, #1f1610);
        text-decoration-color: color-mix(in srgb, var(--window-speaker, #9e6b3b) 72%, transparent);
        filter: none;
    }
    .libretto-stage[data-book-cover] .libretto-poster .libretto-column {
        transition: opacity .45s ease-out;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-column {
        opacity: .24;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-cover-column {
        z-index: 6;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-cover-hanger,
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-cover-tip {
        opacity: 0 !important;
        pointer-events: none !important;
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-cover-box {
        transition: translate .55s cubic-bezier(.22, 1, .36, 1);
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-leaf {
        transform: rotateY(-156deg);
    }
    .libretto-stage[data-book-cover] .libretto-poster[data-libretto-mirror][data-book-open] .libretto-book-leaf {
        transform: rotateY(156deg);
    }
    @container (width < 1120px) {
        .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-book-leaf {
            transform: rotateY(-142deg);
        }
        .libretto-stage[data-book-cover] .libretto-poster[data-libretto-mirror][data-book-open] .libretto-book-leaf {
            transform: rotateY(142deg);
        }
    }
    @media (prefers-reduced-motion: reduce) {
        .libretto-stage[data-book-cover] .libretto-book-leaf,
        .libretto-stage[data-book-cover] .libretto-book-page,
        .libretto-stage[data-book-cover] .libretto-book-fore-edge,
        .libretto-stage[data-book-cover] .libretto-poster .libretto-column,
        .libretto-stage[data-book-cover] .libretto-poster[data-book-open] .libretto-cover-box,
        .libretto-stage[data-book-cover] .libretto-book-exlibris-publisher.is-actionable {
            transition: none;
        }
        .libretto-stage[data-libretto-interactive][data-book-cover] .libretto-poster:not([data-book-open]) .libretto-cover-frame:hover .libretto-book-leaf {
            transform: none;
        }
    }
    .libretto-stage .libretto-poster .libretto-cover-travel,
    .libretto-stage .libretto-poster[data-libretto-cover="square"] .libretto-cover-travel {
        position: absolute;
        z-index: 4;
        inset: -12px 0 -12px -150px;
        border: 1.5px dashed color-mix(in srgb, var(--window-ink) 28%, transparent);
        border-radius: 6px;
        pointer-events: none;
    }
    .libretto-stage .libretto-poster[data-libretto-mirror] .libretto-cover-travel,
    .libretto-stage .libretto-poster[data-libretto-cover="square"][data-libretto-mirror] .libretto-cover-travel {
        left: 0;
        right: -150px;
    }
    .libretto-stage .libretto-cover-reset {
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
    .libretto-stage .libretto-cover-reset:active { transform: scale(.95); }
    .libretto-stage [data-libretto-mirror] .libretto-cover-reset { left: 0; right: auto; }
    .libretto-stage .libretto-cover-reset:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
    .libretto-stage[data-libretto-interactive] .libretto-cover-box:has(.libretto-cover-hanger:not([hidden])) .libretto-cover-frame { pointer-events: auto; }
    .libretto-stage .libretto-cover-hanger {
        position: absolute; z-index: 4; top: -12px; right: 16px;
        width: 12px; height: 50px; padding: 0; border-radius: 999px;
        border: 1.5px solid transparent;
        background: color-mix(in srgb, var(--window-bg) 88%, transparent);
        box-shadow: 0 8px 18px rgb(0 0 0 / .32); pointer-events: auto; touch-action: none;
        cursor: pointer; opacity: 0; transition: opacity .2s, transform .2s, border-color .2s;
    }
    .libretto-stage .libretto-cover-hanger:hover {
        border-color: color-mix(in srgb, var(--window-ink) 36%, transparent);
        transform: scaleY(1.05);
    }
    .libretto-stage .libretto-cover-hanger:active { transform: scaleY(.95); }
    .libretto-stage [data-libretto-mirror] .libretto-cover-hanger { left: 16px; right: auto; }
    .libretto-stage [data-hanger="always"] .libretto-cover-hanger,
    .libretto-stage [data-hanger]:hover .libretto-cover-hanger,
    .libretto-stage .libretto-cover-hanger:focus-visible,
    .libretto-stage .libretto-cover-hanger[aria-pressed="true"] { opacity: 1; }
    .libretto-stage .libretto-cover-hanger[aria-pressed="true"] {
        border-color: var(--window-accent);
        box-shadow: 0 0 8px var(--window-halo-inner), 0 8px 18px rgb(0 0 0 / .32);
        cursor: grab;
    }
    .libretto-stage .libretto-cover-hanger[aria-pressed="true"]:active { cursor: grabbing; }
    .libretto-stage .libretto-cover-tip {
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
    .libretto-stage [data-libretto-mirror] .libretto-cover-tip { left: 0; right: auto; }
    .libretto-stage .libretto-cover-hanger:is(:hover, :focus-visible) + .libretto-cover-tip { opacity: 1; transform: translateY(0); }
    .libretto-stage .libretto-cover-hanger[aria-pressed="true"] + .libretto-cover-tip { bottom: calc(100% + 60px); }
    @media (hover: none) { .libretto-stage .libretto-cover-hanger { opacity: 1; } }
    @media (prefers-reduced-motion: no-preference) {
        .libretto-stage .libretto-stack[data-libretto-cue-motion] .libretto-cue .libretto-text {
            transition-property: opacity, filter, transform;
            transition-duration: .28s, .32s, ${MONET_SCALE_MS}ms;
            transition-timing-function: cubic-bezier(.32,.72,0,1), cubic-bezier(.32,.72,0,1), ${MONET_SCALE_EASE};
        }
        .libretto-stage .libretto-stack[data-libretto-cue-motion] .libretto-speaker-icon::before {
            transition: opacity .28s ease-out, transform .28s ease-out;
        }
        .libretto-stage[data-libretto-motion]:not([data-window-daylight]) .libretto-prelude:not([data-prelude-exiting]) .libretto-prelude-pendant-pearl {
            animation: libretto-script-prelude-dot 3.2s ease-in-out infinite;
        }
        .libretto-stage .libretto-cover-frame { transition: box-shadow .8s, background-color .8s; }
        .libretto-stage .libretto-cover-hanger[aria-pressed="true"] { animation: libretto-script-hanger-pulse 1.5s ease-in-out infinite; }
        .libretto-stage[data-libretto-poster-motion] .libretto-meta:not([data-meta-handoff]) { animation: libretto-script-meta-in .95s cubic-bezier(.25,1,.5,1) .1s both; }
        .libretto-stage[data-libretto-poster-motion] .libretto-window:is(:not([data-libretto-started]), [data-libretto-rail-replay]) {
            animation: libretto-script-rail-in 1s cubic-bezier(.25,1,.5,1) .28s both;
        }
        .libretto-stage[data-libretto-cover-intro] .libretto-cover-column { animation: libretto-script-cover-in 1.2s cubic-bezier(.25,1,.5,1) .16s both; }
    }
    @keyframes libretto-script-hanger-pulse {
        0%, 100% {
            border-color: color-mix(in srgb, var(--window-accent) 34%, transparent);
            box-shadow: 0 0 2px color-mix(in srgb, var(--window-accent) 20%, transparent), 0 8px 18px rgb(0 0 0 / .32);
        }
        50% {
            border-color: var(--window-accent);
            box-shadow: 0 0 10px var(--window-halo-inner), 0 8px 18px rgb(0 0 0 / .32);
        }
    }
    @keyframes libretto-script-meta-in { from { opacity: 0; transform: translateY(-6px); } }
    @keyframes libretto-script-rail-in { from { opacity: 0; transform: translateY(14px); } }
    @keyframes libretto-script-cover-in {
        from { opacity: 0; transform: translateX(calc(24px * var(--libretto-side))) scale(.97); }
    }
    @keyframes libretto-script-prelude-dot {
        0%, 100% { opacity: .52; transform: translateX(-50%) scale(.92); }
        50% { opacity: 1; transform: translateX(-50%) scale(1.06); }
    }
    .libretto-stage button.libretto-text:focus-visible { filter: none; }
    .libretto-stage button.libretto-text { cursor: pointer; }
    .libretto-stage button.libretto-text:hover { opacity: 1; }
    .libretto-stage .libretto-text:focus-visible,
    .libretto-stage .libretto-back:focus-visible {
        outline: 1px solid currentColor;
        outline-offset: .15em;
        border-radius: 2px;
        opacity: 1;
    }
    .libretto-stage .libretto-prelude {
        --libretto-prelude-indent: 48px;
        position: absolute;
        inset-block-start: 0;
        inset-inline: var(--libretto-rail-inset);
        z-index: 3;
        pointer-events: none;
        user-select: none;
        text-align: left;
        font-size: var(--libretto-font);
        padding: 0 0 0 var(--libretto-prelude-indent);
        border: 0;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 10px;
        will-change: transform, opacity;
    }
    .libretto-stage .libretto-prelude[data-prelude-fallback] {
        padding: 0;
    }
    .libretto-stage .libretto-prelude[data-libretto-prelude-overflow] {
        max-block-size: var(--libretto-active-rail-height);
        overflow: clip;
    }
    .libretto-stage [data-libretto-mirror] .libretto-prelude {
        text-align: right;
        align-items: flex-end;
        padding: 0 var(--libretto-prelude-indent) 0 0;
    }
    .libretto-stage [data-libretto-mirror] .libretto-prelude[data-prelude-fallback] {
        padding: 0;
    }
    .libretto-stage .libretto-prelude-pendant-thread {
        position: absolute;
        top: -16px;
        left: 50%;
        transform: translateX(-50%);
        width: 1px;
        height: calc(.62em + 16px);
        background: linear-gradient(
            180deg,
            transparent 0%,
            color-mix(in srgb, var(--window-speaker) 44%, transparent) 52%,
            color-mix(in srgb, var(--window-ink) 88%, var(--window-speaker)) 100%
        );
    }
    .libretto-stage .libretto-prelude-pendant-pearl {
        position: absolute;
        top: calc(.62em - 2px);
        left: 50%;
        transform: translateX(-50%);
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
    .libretto-stage .libretto-prelude-pendant-tassel {
        position: absolute;
        top: calc(.62em + 8px);
        left: 50%;
        transform: translateX(-50%);
        width: 1px;
        height: 32px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--window-speaker) 48%, transparent) 0%, transparent 100%);
    }
    .libretto-stage .libretto-prelude-pendant-bead {
        position: absolute;
        top: calc(.62em + 26px);
        left: 50%;
        transform: translateX(-50%);
        width: 4px;
        height: 4px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-ink) 74%, var(--window-speaker));
        box-shadow: 0 0 7px var(--window-halo-inner);
    }
    .libretto-stage .libretto-prelude-head {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 4px 0;
        max-inline-size: 100%;
        min-inline-size: 0;
        font-family: inherit;
        letter-spacing: .12em;
    }
    .libretto-stage .libretto-prelude[data-prelude-fallback] .libretto-prelude-head {
        font-family: inherit;
        letter-spacing: .04em;
    }
    .libretto-stage [data-libretto-mirror] .libretto-prelude-head {
        flex-direction: row-reverse;
        justify-content: flex-start;
    }
    .libretto-stage .libretto-prelude-title {
        margin: 0;
        min-inline-size: 0;
        max-inline-size: 100%;
        padding: 2px 0;
        font-family: inherit;
        font-size: 1em;
        font-weight: var(--libretto-lyric-weight);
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
    .libretto-stage[data-window-daylight] .libretto-prelude-title {
        background: none;
        color: var(--window-ink);
        filter: none;
        text-shadow: none;
    }
    .libretto-stage .libretto-prelude-episode {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        gap: 9px;
        max-inline-size: 100%;
        min-inline-size: 0;
        font-family: inherit;
        font-size: max(15px, .44em);
        font-weight: var(--libretto-base-weight);
        line-height: 1.28;
    }
    .libretto-stage [data-libretto-mirror] .libretto-prelude-episode {
        flex-direction: row-reverse;
        justify-content: flex-start;
    }
    .libretto-stage .libretto-prelude[data-prelude-fallback] .libretto-prelude-title {
        background: none;
        filter: none;
        font-size: max(15px, .46em);
        font-weight: var(--libretto-base-weight);
        color: var(--window-meta);
        opacity: .76;
        text-shadow: 0 2px 10px var(--window-shadow);
    }
    .libretto-stage .libretto-back {
        font: inherit;
        color: inherit;
        text-shadow: 0 2px 10px var(--window-shadow);
    }
    .libretto-stage .libretto-back {
        padding: 6px 14px;
        border: 1px solid color-mix(in srgb, var(--window-ink) 20%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, var(--window-bg) 52%, transparent);
        backdrop-filter: blur(12px);
        font-size: .8rem;
        line-height: 1.1;
        cursor: pointer;
    }
    .libretto-stage .libretto-back:hover {
        text-decoration: none;
        border-color: color-mix(in srgb, var(--window-accent) 68%, transparent);
    }
    @container (width >= 768px) {
        .libretto-stage .libretto-poster { --libretto-cover-inner: clamp(230px, 26vw, calc(430px * var(--libretto-screen-scale))); }
        .libretto-stage .libretto-cover-column:not([hidden]) {
            display: flex;
            box-sizing: border-box;
            flex: 0 0 clamp(250px, 29vw, calc(470px * var(--libretto-screen-scale)));
            min-inline-size: 0;
            padding: 0 var(--libretto-gutter) 0 18px;
            justify-content: flex-end;
        }
        .libretto-stage [data-libretto-mirror] .libretto-cover-column:not([hidden]) {
            padding: 0 18px 0 var(--libretto-gutter);
            justify-content: flex-start;
        }
    }
    @container (width >= 1280px) {
        .libretto-stage .libretto-poster { --libretto-cover-inner: clamp(280px, 26.5vw, calc(448px * var(--libretto-screen-scale))); }
    }
    @container (height <= 390px) {
        .libretto-stage .libretto-poster .libretto-meta,
        .libretto-stage .libretto-poster[data-libretto-cover] .libretto-meta {
            top: 0;
            left: 16px;
            right: auto;
            --libretto-meta-drop: 10px;
            --libretto-meta-indent: 32px;
            padding: var(--libretto-meta-drop) 0 0;
            gap: 0;
            max-inline-size: min(64vw, 440px);
            font-size: .92rem;
            grid-area: auto;
        }
        .libretto-stage .libretto-poster[data-libretto-mirror] .libretto-meta {
            left: auto;
            right: 16px;
        }
        .libretto-stage .libretto-meta-pendant-tassel {
            height: 14px;
        }
        .libretto-stage .libretto-meta-pendant-bead {
            display: none;
        }
        .libretto-stage .libretto-prelude {
            --libretto-prelude-indent: 36px;
            gap: 6px;
        }
        .libretto-stage .libretto-poster .libretto-column {
            --libretto-rail-inset: 12px;
            display: flex;
            flex-direction: column;
            align-items: stretch;
            padding: 0 16px;
        }
        .libretto-stage .libretto-poster .libretto-window {
            grid-area: auto;
            block-size: auto;
            inline-size: calc(100% + 2 * var(--libretto-rail-inset));
            margin-inline: calc(-1 * var(--libretto-rail-inset));
            mask-image: linear-gradient(to bottom, transparent 0%, black 12%, black 90%, transparent 100%);
        }
        .libretto-stage .libretto-poster[data-libretto-mirror] .libretto-window {
            inline-size: calc(100% + 2 * var(--libretto-rail-inset));
            align-self: flex-end;
            margin-left: 0;
        }
        .libretto-stage .libretto-poster .libretto-window[data-libretto-tight] { mask-image: none; }
        .libretto-stage .libretto-lead-wrap[data-libretto-lead-canvas] { block-size: 28px; }
        .libretto-stage .libretto-footer {
            bottom: 8px;
            left: 16px;
            right: auto;
        }
        .libretto-stage .libretto-poster[data-libretto-mirror] .libretto-footer {
            left: auto;
            right: 16px;
        }
        .libretto-stage .libretto-poster .libretto-description:not([hidden]) {
            display: block;
        }
        .libretto-stage .libretto-poster .libretto-description > span {
            display: inline-flex;
        }
        .libretto-stage .libretto-poster .libretto-description > span::before {
            display: block;
        }
        .libretto-stage .libretto-cover-column:not([hidden]) {
            flex: 0 0 clamp(110px, 24vw, 180px);
            padding: 0 16px 0 10px;
        }
        .libretto-stage .libretto-poster[data-libretto-mirror] .libretto-cover-column:not([hidden]) {
            padding: 0 10px 0 16px;
        }
        .libretto-stage .libretto-poster { --libretto-cover-inner: clamp(96px, 22vw, 160px); }
        .libretto-stage[data-book-cover] .libretto-book-fore-edge { inset: 1px -1.25px 1px 4px; }
        .libretto-stage[data-book-cover] [data-libretto-mirror] .libretto-book-fore-edge { inset: 1px 4px 1px -1.25px; }
    }
`;
