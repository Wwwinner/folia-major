// 海报构图取莫奈的左文右图；背景和主题仍由宿主绘制。
export const dialogueStyles = `
    .dialogue {
        position: absolute;
        inset: 0;
        overflow: clip;
        pointer-events: none;
        container-type: size;
        color: var(--dialogue-primary);
        --dialogue-gutter: 20px;
    }
    .dialogue-decor {
        position: absolute;
        inset: 0;
        z-index: 0;
        overflow: hidden;
        pointer-events: none;
        color: var(--dialogue-secondary);
    }
    .dialogue-decor-item {
        position: absolute;
        line-height: 0;
    }
    .dialogue-poster {
        position: absolute;
        inset: 0;
        z-index: 1;
        box-sizing: border-box;
        inline-size: min(100%, var(--dialogue-composition));
        margin-inline: auto;
        display: flex;
        align-items: center;
        --dialogue-side: 1;
    }
    .dialogue-poster[data-dialogue-mirror] {
        --dialogue-side: -1;
        flex-direction: row-reverse;
        text-align: right;
    }
    .dialogue [hidden] { display: none; }
    .dialogue-column {
        position: relative;
        flex: 1;
        padding: 20px var(--dialogue-gutter);
        min-inline-size: 0;
        max-block-size: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
    }
    .dialogue-meta { margin-block-end: 24px; }
    .dialogue-poster[data-dialogue-cover="square"] .dialogue-meta {
        max-inline-size: max(12rem, calc(100% - max(0px, .35135 * var(--dialogue-cover-inner) - 3rem) - var(--dialogue-portrait-inset, 0px)));
    }
    .dialogue-poster[data-dialogue-cover="rectangular"] .dialogue-meta {
        max-inline-size: max(12rem, calc(100% - var(--dialogue-portrait-inset, 0px)));
    }
    [data-dialogue-mirror] .dialogue-meta { margin-left: auto; }
    .dialogue-artist, .dialogue-album {
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .dialogue-artist {
        font-size: clamp(1rem, 1.8vw, calc(1.8rem * var(--dialogue-screen-scale)));
        font-style: italic;
        letter-spacing: 0;
        color: color-mix(in srgb, var(--dialogue-primary) 96%, transparent);
    }
    [data-dialogue-mirror] .dialogue-artist { padding-right: .3em; margin-right: -.3em; }
    .dialogue-rule {
        display: block;
        inline-size: 1px;
        block-size: 56px;
        margin-block: 6px 12px;
        background: linear-gradient(color-mix(in srgb, currentColor 72%, transparent), transparent);
        transform-origin: top;
    }
    [data-dialogue-mirror] .dialogue-rule { margin-left: auto; }
    .dialogue-title-group { display: flex; flex-direction: column; gap: 4px; }
    .dialogue-title {
        margin: -.25em 0 -.12em;
        padding-block: .25em;
        overflow: hidden;
        overflow-wrap: anywhere;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        font-size: clamp(1.45rem, 3.3vw, calc(2.8rem * var(--dialogue-screen-scale)));
        text-shadow: 0 14px 36px color-mix(in srgb, var(--dialogue-background) 28%, transparent);
        font-weight: 600;
        line-height: 1.06;
        letter-spacing: 0;
    }
    .dialogue-album {
        color: color-mix(in srgb, var(--dialogue-secondary) 84%, transparent);
        font-size: .875rem;
        line-height: 1.25rem;
        letter-spacing: 0;
        text-transform: uppercase;
    }
    .dialogue-description {
        position: relative;
        margin-top: auto;
        align-self: start;
        padding-top: 16px;
    }
    [data-dialogue-mirror] .dialogue-description { align-self: end; }
    [data-dialogue-interactive] .dialogue-description { pointer-events: auto; }
    [data-dialogue-interactive] .dialogue-description[data-visibility="auto"]::before {
        content: '';
        position: absolute;
        inset: 0 -24px -24px;
    }
    .dialogue-description > span {
        display: inline-flex;
        align-items: center;
        gap: 12px;
        padding: 8px 16px;
        border: 1px solid color-mix(in srgb, var(--dialogue-primary) 16%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, var(--dialogue-background) 18%, transparent);
        backdrop-filter: blur(12px);
        color: color-mix(in srgb, var(--dialogue-primary) 90%, transparent);
        font-size: .75rem;
        line-height: 1rem;
        letter-spacing: 0;
        text-transform: uppercase;
        opacity: 0;
    }
    .dialogue-description > span::before {
        content: '';
        width: 10px;
        height: 10px;
        border-radius: 50%;
        background: var(--dialogue-accent);
    }
    .dialogue-description[data-visibility="always"] > span { opacity: 1; }
    .dialogue-description:hover > span, .dialogue-description > span:focus-visible { opacity: 1; }
    @media (hover: none) { .dialogue-description > span { opacity: 1; } }
    @media (prefers-reduced-motion: no-preference) {
        .dialogue-description > span { transition: opacity .2s; }
    }
    .dialogue-cover-column { display: none; }
    .dialogue-cover-slot { position: relative; inline-size: 100%; max-inline-size: var(--dialogue-cover-inner); }
    .dialogue-cover-box { position: relative; inline-size: 100%; }
    .dialogue-cover-box:has(.dialogue-cover-hanger:is(:hover, :focus-visible)) { z-index: 5; }
    [data-dialogue-cover="square"] .dialogue-cover-box { transform-origin: 32.4325% center; }
    [data-dialogue-cover="square"][data-dialogue-mirror] .dialogue-cover-box { transform-origin: 67.5675% center; }
    .dialogue-cover-frame { position: relative; box-sizing: border-box; }
    .dialogue-cover-travel {
        position: absolute;
        z-index: 3;
        inset: -12px 0 -12px -150px;
        border: 2px dashed color-mix(in srgb, var(--dialogue-primary) 24%, transparent);
        border-radius: 2.5rem;
        pointer-events: none;
    }
    [data-dialogue-mirror] .dialogue-cover-travel { left: 0; right: -150px; }
    [data-dialogue-cover="square"] .dialogue-cover-travel { left: calc(-35.135% - 150px); }
    [data-dialogue-cover="square"][data-dialogue-mirror] .dialogue-cover-travel { left: 0; right: calc(-35.135% - 150px); }
    .dialogue-cover-reset {
        position: absolute;
        inset: -40px 0 auto auto;
        display: grid;
        place-items: center;
        min-width: 2rem;
        min-height: 2rem;
        padding: 8px;
        border: 1px solid color-mix(in srgb, var(--dialogue-primary) 16%, transparent);
        border-radius: 9999px;
        background: color-mix(in srgb, var(--dialogue-background) 86%, transparent);
        backdrop-filter: blur(12px);
        box-shadow: 0 4px 12px rgb(0 0 0 / .12);
        color: inherit;
        pointer-events: auto;
        cursor: pointer;
        transition: transform .15s ease-out;
    }
    .dialogue-cover-reset:active { transform: scale(.95); }
    [data-dialogue-mirror] .dialogue-cover-reset { left: 0; right: auto; }
    .dialogue-cover-reset:focus-visible { outline: 1px solid currentColor; outline-offset: 2px; }
    [data-dialogue-interactive] .dialogue-cover-box:has(.dialogue-cover-hanger:not([hidden])) .dialogue-cover-frame { pointer-events: auto; }
    .dialogue-cover-hanger {
        position: absolute; z-index: 2; top: -12px; right: 20px;
        width: 12px; height: 56px; padding: 0; border-radius: 999px;
        border: 1.5px solid transparent;
        background: color-mix(in srgb, var(--dialogue-background) 86%, transparent);
        box-shadow: 0 8px 18px rgb(0 0 0 / .24); pointer-events: auto; touch-action: none;
        cursor: pointer; opacity: 0; transition: opacity .2s, transform .2s, border-color .2s;
    }
    .dialogue-cover-hanger:hover {
        border-color: color-mix(in srgb, var(--dialogue-primary) 36%, transparent);
        transform: scaleY(1.05);
    }
    .dialogue-cover-hanger:active { transform: scaleY(.95); }
    [data-dialogue-mirror] .dialogue-cover-hanger { left: 20px; right: auto; }
    [data-hanger="always"] .dialogue-cover-hanger, [data-hanger]:hover .dialogue-cover-hanger,
    .dialogue-cover-hanger:focus-visible, .dialogue-cover-hanger[aria-pressed="true"] { opacity: 1; }
    .dialogue-cover-hanger[aria-pressed="true"] {
        border-color: var(--dialogue-accent);
        box-shadow: 0 0 8px color-mix(in srgb, var(--dialogue-accent) 55%, transparent), 0 8px 18px rgb(0 0 0 / .24);
        cursor: grab;
    }
    .dialogue-cover-hanger[aria-pressed="true"]:active { cursor: grabbing; }
    .dialogue-cover-tip {
        position: absolute;
        z-index: 4;
        bottom: calc(100% + 18px);
        right: 0;
        max-inline-size: 240px;
        padding: 6px 10px;
        border: 1px solid color-mix(in srgb, var(--dialogue-primary) 16%, transparent);
        border-radius: 8px;
        background: color-mix(in srgb, var(--dialogue-background) 88%, transparent);
        backdrop-filter: blur(12px);
        box-shadow: 0 6px 18px rgb(0 0 0 / .2);
        color: color-mix(in srgb, var(--dialogue-primary) 92%, transparent);
        font-size: 12px;
        line-height: 1.35;
        letter-spacing: 0;
        text-align: left;
        pointer-events: none;
        opacity: 0;
        transform: translateY(4px);
        transition: opacity .16s ease-out, transform .16s ease-out;
    }
    [data-dialogue-mirror] .dialogue-cover-tip { left: 0; right: auto; }
    .dialogue-cover-hanger:is(:hover, :focus-visible) + .dialogue-cover-tip { opacity: 1; transform: translateY(0); }
    .dialogue-cover-hanger[aria-pressed="true"] + .dialogue-cover-tip { bottom: calc(100% + 60px); }
    @media (hover: none) { .dialogue-cover-hanger { opacity: 1; } }
    [data-dialogue-cover="square"] .dialogue-cover-frame {
        inline-size: 135.135%;
        margin-left: -35.135%;
        aspect-ratio: 1;
        overflow: hidden;
        border-radius: 2rem;
        background: color-mix(in srgb, var(--dialogue-primary) 8%, transparent);
        box-shadow: 0 36px 80px color-mix(in srgb, var(--dialogue-background) 45%, transparent),
            0 20px 42px color-mix(in srgb, var(--dialogue-accent) 22%, transparent),
            0 0 0 1px color-mix(in srgb, var(--dialogue-primary) 6%, transparent);
    }
    [data-dialogue-cover="square"][data-dialogue-mirror] .dialogue-cover-frame { margin-left: 0; }
    [data-dialogue-cover="rectangular"] .dialogue-cover-frame {
        aspect-ratio: .74;
        padding: 6px;
        border: 1px solid color-mix(in srgb, var(--dialogue-primary) 10%, transparent);
        border-radius: 2.15rem;
        background: color-mix(in srgb, var(--dialogue-background) 15%, transparent);
        backdrop-filter: blur(4px);
        box-shadow: 0 24px 60px color-mix(in srgb, var(--dialogue-background) 35%, transparent);
    }
    .dialogue-cover-layers { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; isolation: isolate; }
    .dialogue-cover { position: absolute; inset: 0; inline-size: 100%; block-size: 100%; object-fit: cover; mix-blend-mode: plus-lighter; }
    [data-dialogue-cover="rectangular"] .dialogue-cover-layers { inset: 6px; border-radius: 1.85rem; }
    .dialogue-window {
        position: relative;
        block-size: clamp(280px, 52vh, var(--dialogue-max-rail-height));
        max-inline-size: calc(780px * var(--dialogue-screen-scale));
        margin-inline: calc(-1 * var(--dialogue-rail-inset));
        overflow: clip;
        touch-action: pan-x pinch-zoom;
        mask-image: linear-gradient(to bottom, transparent, black 11%, black 88%, transparent);
        outline: none;
    }
    .dialogue-window[data-dialogue-tight] { mask-image: none; }
    [data-dialogue-mirror] .dialogue-window {
        width: calc(100% + 2 * var(--dialogue-rail-inset));
        align-self: flex-end;
        margin-left: 0;
    }
    .dialogue-window:has([data-dialogue-overflow]) { touch-action: pan-y pinch-zoom; }
    [data-dialogue-interactive] .dialogue-window, .dialogue-back { pointer-events: auto; }
    .dialogue-stack {
        position: absolute;
        inset-block-start: 46%;
        inset-inline: var(--dialogue-rail-inset);
        font-weight: var(--dialogue-lyric-weight);
        font-size: var(--dialogue-font);
        line-height: 1.18;
        letter-spacing: 0;
    }
    .dialogue-cue { position: relative; min-inline-size: 0; }
    .dialogue-chorus-glow {
        position: absolute;
        inset: -56px 0;
        z-index: 0;
        pointer-events: none;
        opacity: 0;
        transform: scale(.96);
        background: radial-gradient(
            closest-side,
            color-mix(in srgb, var(--dialogue-accent) 14%, transparent) 0%,
            color-mix(in srgb, var(--dialogue-accent) 12%, transparent) 15%,
            color-mix(in srgb, var(--dialogue-accent) 8.5%, transparent) 35%,
            color-mix(in srgb, var(--dialogue-accent) 5%, transparent) 55%,
            color-mix(in srgb, var(--dialogue-accent) 2.2%, transparent) 72%,
            color-mix(in srgb, var(--dialogue-accent) 0.7%, transparent) 87%,
            transparent 100%
        );
    }
    .dialogue-cue[data-dialogue-state="active"] .dialogue-chorus-glow {
        opacity: 1;
        transform: scale(1.02);
    }
    .dialogue-cue + .dialogue-cue { margin-block-start: max(14px, .38em); }
    .dialogue-cue + [data-dialogue-state="active"], [data-dialogue-state="active"] + .dialogue-cue {
        margin-block-start: max(18px, .49em);
    }
    .dialogue-text {
        position: relative;
        z-index: 1;
        display: block;
        inline-size: 100%;
        padding: 0 8px 0 0;
        border: 0;
        background: none;
        --dialogue-cue-ink: color-mix(in srgb, var(--dialogue-primary) 98%, transparent);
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
    [data-dialogue-mirror] .dialogue-text, .dialogue-text:has(.dialogue-line:dir(rtl)) { text-align: right; transform-origin: right top; }
    [data-dialogue-mirror] .dialogue-text { padding: 0 0 0 8px; }
    .dialogue-line {
        position: relative;
        display: block;
        padding-block: max(8px, .16em) max(14px, .34em);
    }
    .dialogue-line[data-edge-fade="ltr"] {
        mask-image: linear-gradient(90deg, black 0%, black calc(100% - max(24px, .9em)), transparent 100%);
        mask-clip: no-clip;
    }
    .dialogue-line[data-edge-fade="rtl"] {
        mask-image: linear-gradient(270deg, black 0%, black calc(100% - max(24px, .9em)), transparent 100%);
        mask-clip: no-clip;
    }
    .dialogue-line-content {
        display: block;
        position: relative;
        text-shadow: none;
    }
    /* 焦点句全程保持同一合成层与无滤镜状态，并带一圈柔和同色光晕；限定在 .dialogue 内，避免与同时挂载的台本样式串扰 */
    .dialogue .dialogue-stack { will-change: transform; }
    .dialogue .dialogue-cue[data-dialogue-state="active"] .dialogue-text {
        filter: none;
        will-change: transform, opacity;
    }
    .dialogue .dialogue-cue[data-dialogue-state="active"] .dialogue-line-content {
        text-shadow: 0 0 8px color-mix(in srgb, var(--dialogue-cue-ink) 30%, transparent), 0 14px 34px color-mix(in srgb, var(--dialogue-background) 22%, transparent);
    }
    .dialogue-halo {
        position: absolute;
        inset: 0;
        padding: inherit;
        color: transparent;
        pointer-events: none;
        user-select: none;
        opacity: 0;
        text-shadow: 0 0 .28em var(--dialogue-cue-ink), 0 0 .65em var(--dialogue-cue-ink);
    }
    .dialogue-halo[data-lit] { will-change: opacity; }
    .dialogue-text[data-dialogue-overflow] {
        max-block-size: calc(var(--dialogue-rail-height) / var(--dialogue-cue-scale, 1));
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent;
        touch-action: pan-y pinch-zoom;
    }
    .dialogue-text[data-dialogue-chorus] {
        --dialogue-cue-ink: color-mix(in srgb, color-mix(in srgb, var(--dialogue-primary) 98%, transparent) 52%, var(--dialogue-accent));
    }
    .dialogue-text[data-dialogue-chorus] .dialogue-halo {
        text-shadow: 0 0 .45em var(--dialogue-cue-ink), 0 0 .90em var(--dialogue-cue-ink);
    }
    .dialogue-subtitle {
        display: block;
        max-block-size: calc(2 * 1.28em);
        overflow: hidden;
        white-space: pre-wrap;
        overflow-wrap: break-word;
        color: color-mix(in srgb, var(--dialogue-primary) 68%, transparent);
        font-family: var(--dialogue-subtitle-font);
        font-weight: var(--dialogue-subtitle-weight);
        font-size: var(--dialogue-subtitle-size);
        line-height: 1.28;
        letter-spacing: 0;
        margin-block: max(7px, .45em) max(5px, .18em);
    }
    .dialogue-subtitle[data-clipped] {
        mask-image: linear-gradient(180deg, black 0%, black calc(100% - max(10px, .65em)), transparent 100%);
    }
    /* 与左上角 .dialogue-rule 同源的水平 1px 待续细光丝 */
    .dialogue-lead {
        display: flex;
        align-items: center;
        gap: 10px;
        margin-block-start: max(22px, .62em);
        pointer-events: none;
        user-select: none;
        opacity: .56;
    }
    [data-dialogue-mirror] .dialogue-lead { flex-direction: row-reverse; }
    .dialogue-lead[data-breathing] { will-change: opacity; }
    .dialogue-lead-dot {
        flex: none;
        width: 3px;
        height: 3px;
        border-radius: 9999px;
        background: color-mix(in srgb, var(--dialogue-primary) 78%, var(--dialogue-accent));
        box-shadow: 0 0 8px color-mix(in srgb, var(--dialogue-accent) 48%, transparent);
        opacity: .55;
    }
    .dialogue-lead-line {
        position: relative;
        display: block;
        inline-size: clamp(56px, 16%, 116px);
        block-size: 1px;
        overflow: hidden;
        border-radius: 9999px;
        transform-origin: left center;
        background: linear-gradient(90deg, color-mix(in srgb, var(--dialogue-primary) 52%, transparent), transparent);
        opacity: .62;
    }
    [data-dialogue-mirror] .dialogue-lead-line {
        transform-origin: right center;
        background: linear-gradient(270deg, color-mix(in srgb, var(--dialogue-primary) 52%, transparent), transparent);
    }
    .dialogue-lead-glint {
        position: absolute;
        inset-block: 0;
        left: 0;
        width: 48%;
        opacity: 0;
        background: linear-gradient(
            90deg,
            transparent,
            color-mix(in srgb, var(--dialogue-accent) 72%, var(--dialogue-primary)),
            transparent
        );
    }
    [data-dialogue-mirror] .dialogue-lead-glint { left: auto; right: 0; }
    .dialogue-spectrum {
        position: absolute;
        z-index: 2;
        bottom: 0;
        left: var(--dialogue-gutter);
        width: calc(min(450px, 55vw) - 2 * var(--dialogue-gutter));
        height: 40px;
    }
    [data-dialogue-mirror] + .dialogue-spectrum { left: auto; right: var(--dialogue-gutter); }
    .dialogue-stack[data-dialogue-cue-motion] [data-dialogue-state="past"] .dialogue-text { transition: opacity .28s cubic-bezier(.32,.72,0,1); }
    @media (prefers-reduced-motion: no-preference) {
        .dialogue-stack[data-dialogue-cue-motion] [data-dialogue-state="past"] .dialogue-text {
            transition-property: opacity, filter, transform;
            transition-duration: .28s, .32s, .32s;
        }
        .dialogue-stack[data-dialogue-cue-motion] .dialogue-chorus-glow {
            transition: opacity .45s ease-out, transform .45s ease-out;
        }
        .dialogue-stack[data-dialogue-cue-motion] .dialogue-cue[data-dialogue-state="active"] .dialogue-chorus-glow {
            @starting-style { opacity: 0; transform: scale(.96); }
        }
        .dialogue-cover-frame { transition: box-shadow 1s, background-color 1s, border-color 1s; }
        .dialogue-cover-hanger[aria-pressed="true"] { animation: dialogue-hanger-pulse 1.5s ease-in-out infinite; }
        .dialogue[data-dialogue-poster-motion] .dialogue-decor { animation: dialogue-decor-in 2.2s ease-out both; }
        .dialogue[data-dialogue-poster-motion] .dialogue-artist { animation: dialogue-artist-in 1.2s cubic-bezier(.25,1,.5,1) .15s both; }
        .dialogue[data-dialogue-poster-motion] .dialogue-rule { animation: dialogue-rule-in 1.5s cubic-bezier(.25,1,.5,1) .5s both; }
        .dialogue[data-dialogue-poster-motion] .dialogue-title-group { animation: dialogue-title-in 1.3s cubic-bezier(.25,1,.5,1) .3s both; }
        .dialogue[data-dialogue-poster-motion] .dialogue-window:is(:not([data-dialogue-started]), [data-dialogue-rail-replay]) {
            animation: dialogue-rail-in 1.2s cubic-bezier(.25,1,.5,1) .65s both;
        }
        .dialogue[data-dialogue-poster-motion] .dialogue-description { animation: dialogue-description-in 1s cubic-bezier(.25,1,.5,1) .95s both; }
        .dialogue[data-dialogue-cover-intro] .dialogue-cover-column { animation: dialogue-cover-in 1.6s cubic-bezier(.25,1,.5,1) .25s both; }
        .dialogue[data-dialogue-portrait-motion] .dialogue-cover-box:has(.dialogue-cover-layers[data-cover-content] .dialogue-cover) {
            animation: dialogue-portrait-sway 9s ease-in-out .2s infinite;
        }
        .dialogue[data-dialogue-poster-motion] .dialogue-spectrum { animation: dialogue-spectrum-in 1.2s cubic-bezier(.25,1,.5,1) .8s both; }
    }
    @keyframes dialogue-decor-in { from { opacity: 0; } }
    @keyframes dialogue-hanger-pulse {
        0%, 100% {
            border-color: color-mix(in srgb, var(--dialogue-accent) 30%, transparent);
            box-shadow: 0 0 2px color-mix(in srgb, var(--dialogue-accent) 20%, transparent), 0 8px 18px rgb(0 0 0 / .24);
        }
        50% {
            border-color: var(--dialogue-accent);
            box-shadow: 0 0 10px color-mix(in srgb, var(--dialogue-accent) 65%, transparent), 0 8px 18px rgb(0 0 0 / .24);
        }
    }
    @keyframes dialogue-artist-in { from { opacity: 0; transform: translate(calc(-30px * var(--dialogue-side)), -10px); } }
    @keyframes dialogue-rule-in { from { transform: scaleY(0); } }
    @keyframes dialogue-title-in { from { opacity: 0; transform: translateX(calc(-40px * var(--dialogue-side))); } }
    @keyframes dialogue-rail-in { from { opacity: 0; transform: translateY(20px); } }
    @keyframes dialogue-description-in { from { opacity: 0; transform: translateY(10px) scale(.9); } }
    @keyframes dialogue-spectrum-in { from { opacity: 0; transform: translateY(15px); } }
    @keyframes dialogue-cover-in {
        from { opacity: 0; transform: translateX(calc(50px * var(--dialogue-side))) scale(.95) rotate(calc(1deg * var(--dialogue-side))); }
    }
    @keyframes dialogue-portrait-sway {
        0%, 50%, 100% { transform: translate(0, 0) rotate(0); }
        25% { transform: translate(-9px, -18px) rotate(1.2deg); }
        75% { transform: translate(9px, 18px) rotate(-1.2deg); }
    }
    button.dialogue-text:focus-visible { filter: none; }
    button.dialogue-text { cursor: pointer; }
    button.dialogue-text:hover { opacity: 1; }
    .dialogue-text:focus-visible, .dialogue-back:focus-visible {
        outline: 1px solid currentColor;
        outline-offset: .15em;
        border-radius: 2px;
        opacity: 1;
    }
    .dialogue-empty, .dialogue-back {
        font: inherit;
        font-size: .92rem;
        color: inherit;
        text-shadow: 0 2px 7px var(--dialogue-shadow);
    }
    .dialogue-empty { position: absolute; inset-block-start: 46%; inset-inline-start: var(--dialogue-rail-inset); margin: 0; pointer-events: none; }
    .dialogue-back { align-self: start; padding: .35em 0; border: 0; background: none; cursor: pointer; }
    .dialogue-back:hover { text-decoration: underline; text-underline-offset: .25em; }
    @container (width >= 640px) {
        .dialogue-column { padding-block: 24px; }
        .dialogue-poster, .dialogue-spectrum { --dialogue-gutter: 32px; }
    }
    @container (width >= 768px) {
        .dialogue-poster { --dialogue-cover-inner: clamp(210px, 26vw, calc(380px * var(--dialogue-screen-scale))); }
        .dialogue-cover-column:not([hidden]) {
            display: flex;
            box-sizing: border-box;
            flex: 0 0 clamp(220px, 28vw, calc(430px * var(--dialogue-screen-scale)));
            min-inline-size: 0;
            padding: 0 32px 0 12px;
            justify-content: center;
        }
        [data-dialogue-mirror] .dialogue-cover-column { padding: 0 12px 0 32px; }
    }
    @container (width >= 1024px) {
        .dialogue-column { padding-block: 32px; }
        .dialogue-poster, .dialogue-spectrum { --dialogue-gutter: 56px; }
        .dialogue-cover-column:not([hidden]) { padding-right: 40px; justify-content: end; }
        [data-dialogue-mirror] .dialogue-cover-column:not([hidden]) { padding-left: 40px; padding-right: 12px; justify-content: start; }
    }
    @container (width >= 1280px) {
        .dialogue-cover-column:not([hidden]) { padding-right: 48px; }
        [data-dialogue-mirror] .dialogue-cover-column:not([hidden]) { padding-left: 48px; padding-right: 12px; }
    }
    @container (width >= 1536px) { .dialogue-poster { --dialogue-gutter: 80px; } }
    @container (height <= 390px) {
        .dialogue-column {
            --dialogue-rail-inset: 12px;
            display: grid;
            height: 100%;
            grid-template-columns: minmax(74px, 25%) minmax(0, 1fr);
            grid-template-rows: minmax(0, 1fr) auto;
            align-items: center;
            column-gap: 12px;
            padding-block: 6px;
        }
        .dialogue-poster .dialogue-meta { grid-area: 1 / 1; margin: 0; max-inline-size: 100%; }
        .dialogue-artist { font-size: .8rem; }
        .dialogue-rule { display: none; }
        .dialogue-title { font-size: clamp(.95rem, 3cqw, 1.35rem); }
        .dialogue-album { font-size: .7rem; }
        .dialogue-poster .dialogue-window { grid-area: 1 / 2; block-size: 100%; inline-size: 100%; margin: 0; }
        .dialogue-back { grid-area: 2 / 2; justify-self: start; }
        .dialogue-cover-column:not([hidden]), .dialogue-spectrum, .dialogue-lead, .dialogue-description:not([data-visibility="always"]) { display: none; }
        .dialogue-description[data-visibility="always"] { grid-area: 2 / 1; min-width: 0; padding-top: 0; }
        .dialogue-description[data-visibility="always"] > span { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .dialogue-description[data-visibility="always"] > span::before { display: none; }
    }
`;
