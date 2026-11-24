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
    .dialogue-poster {
        position: absolute;
        inset: 0;
        box-sizing: border-box;
        inline-size: min(100%, var(--dialogue-composition));
        margin-inline: auto;
        padding-inline: var(--dialogue-gutter);
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        align-items: center;
    }
    .dialogue [hidden] { display: none; }
    .dialogue-column {
        position: relative;
        min-inline-size: 0;
        max-block-size: 100%;
        display: flex;
        flex-direction: column;
        justify-content: center;
    }
    .dialogue-meta { margin-block-end: 16px; }
    .dialogue-artist, .dialogue-album {
        margin: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .dialogue-artist {
        font-size: clamp(1rem, 1.8cqw, calc(1.8rem * var(--dialogue-screen-scale)));
        font-style: italic;
        font-weight: 400;
    }
    .dialogue-artist::after {
        content: '';
        display: block;
        inline-size: 1px;
        block-size: clamp(20px, 6vh, 56px);
        margin-block: 8px 14px;
        background: linear-gradient(color-mix(in srgb, currentColor 72%, transparent), transparent);
    }
    .dialogue-title {
        margin: 0;
        padding-block: .12em;
        overflow: hidden;
        overflow-wrap: anywhere;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        font-size: clamp(1.45rem, 3.3cqw, calc(2.8rem * var(--dialogue-screen-scale)));
        font-weight: 600;
        line-height: 1.06;
    }
    .dialogue-album {
        color: color-mix(in srgb, var(--dialogue-primary) 72%, transparent);
        font-size: .875rem;
        line-height: 1.4;
        text-shadow: 0 1px 5px var(--dialogue-shadow);
        text-transform: uppercase;
    }
    .dialogue-cover { display: none; }
    .dialogue-window {
        position: relative;
        block-size: clamp(100px, 52cqh, calc(520px * var(--dialogue-screen-scale)));
        max-inline-size: calc(780px * var(--dialogue-screen-scale));
        margin-inline: calc(-1 * var(--dialogue-rail-inset));
        overflow: clip;
        touch-action: pan-x pinch-zoom;
        mask-image: linear-gradient(to bottom, transparent, black 10%, black 87%, transparent);
        outline: none;
    }
    .dialogue-window[data-dialogue-tight] { mask-image: none; }
    .dialogue-window:has([data-dialogue-overflow]) { touch-action: pan-y pinch-zoom; }
    [data-dialogue-interactive] .dialogue-window, .dialogue-back { pointer-events: auto; }
    .dialogue-stack {
        position: absolute;
        inset-block-start: 46%;
        inset-inline: var(--dialogue-rail-inset);
        font-size: var(--dialogue-font);
        line-height: 1.18;
    }
    .dialogue-cue { min-inline-size: 0; }
    .dialogue-cue + .dialogue-cue { margin-block-start: max(14px, .38em); }
    .dialogue-cue + [data-dialogue-state="active"], [data-dialogue-state="active"] + .dialogue-cue {
        margin-block-start: max(18px, .49em);
    }
    .dialogue-text {
        position: relative;
        display: block;
        max-inline-size: 100%;
        padding: 0;
        border: 0;
        padding-block: max(8px, .16em) max(14px, .34em);
        padding-inline-end: 8px;
        background: none;
        color: color-mix(in srgb, var(--dialogue-primary) 98%, transparent);
        opacity: var(--dialogue-cue-opacity, 1);
        transform-origin: left top;
        transform: scale(var(--dialogue-cue-scale, 1));
        filter: blur(var(--dialogue-cue-blur, 0px));
        font: inherit;
        white-space: pre-wrap;
        text-wrap: pretty;
        overflow-wrap: break-word;
        text-align: start;
        --dialogue-glow-color: color-mix(in srgb, var(--dialogue-primary) calc(var(--dialogue-glow-alpha, 0) * 100%), transparent);
        text-shadow: 0 0 calc(.28em * var(--dialogue-glow-size, 1)) var(--dialogue-glow-color),
            0 0 calc(.65em * var(--dialogue-glow-size, 1)) var(--dialogue-glow-color);
    }
    .dialogue-text[data-dialogue-overflow] {
        max-block-size: calc(var(--dialogue-rail-height) / var(--dialogue-cue-scale, 1));
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: color-mix(in srgb, currentColor 35%, transparent) transparent;
        touch-action: pan-y pinch-zoom;
    }
    .dialogue-text[data-dialogue-chorus] {
        text-shadow: 0 0 calc(.45em * var(--dialogue-glow-size, 1)) var(--dialogue-glow-color),
            0 0 calc(.90em * var(--dialogue-glow-size, 1)) var(--dialogue-glow-color);
    }
    @media (prefers-reduced-motion: no-preference) {
        .dialogue[data-dialogue-motion] [data-dialogue-state="past"] .dialogue-text {
            transition: opacity .28s cubic-bezier(.32,.72,0,1), filter .32s cubic-bezier(.32,.72,0,1),
                transform .32s cubic-bezier(.32,.72,0,1);
        }
        .dialogue[data-dialogue-poster-motion] .dialogue-meta { animation: dialogue-poster-in .9s cubic-bezier(.25,1,.5,1) both; }
        .dialogue[data-dialogue-poster-motion] .dialogue-cover:not([hidden]) { animation: dialogue-cover-in 1.1s cubic-bezier(.25,1,.5,1) both; }
    }
    @keyframes dialogue-poster-in {
        from { opacity: .35; transform: translateX(-22px); }
        to { opacity: 1; transform: translateX(0); }
    }
    @keyframes dialogue-cover-in {
        from { opacity: 0; transform: translateX(36px) scale(.96); }
        to { opacity: 1; transform: translateX(0) scale(1); }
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
    @container (min-width: 640px) {
        .dialogue-poster { --dialogue-gutter: 32px; }
    }
    @container (width < 768px) {
        .dialogue-poster[data-dialogue-cover] {
            grid-template-columns: minmax(0, 1fr) auto;
            align-content: center;
            column-gap: 16px;
        }
        .dialogue-poster[data-dialogue-cover] .dialogue-column { display: contents; }
        .dialogue-poster[data-dialogue-cover] .dialogue-meta { grid-area: 1 / 1; }
        .dialogue-poster[data-dialogue-cover] .dialogue-window { grid-area: 2 / 1 / auto / -1; }
        .dialogue-poster[data-dialogue-cover] .dialogue-back {
            grid-area: 3 / 1 / auto / -1;
            justify-self: start;
        }
        .dialogue-cover {
            display: block;
            grid-area: 1 / 2;
            inline-size: clamp(60px, 17cqw, 104px);
            aspect-ratio: 1;
            object-fit: cover;
            border-radius: .75rem;
        }
    }
    @container (min-width: 768px) {
        .dialogue-poster[data-dialogue-cover] {
            grid-template-columns: minmax(0, 1fr) clamp(220px, 32cqw, calc(430px * var(--dialogue-screen-scale)));
            gap: clamp(32px, 6cqw, 98px);
        }
        .dialogue-cover {
            display: block;
            inline-size: min(100%, 60cqh);
            aspect-ratio: 1;
            object-fit: cover;
            justify-self: end;
            border-radius: 2rem;
            box-shadow: 0 14px 42px rgb(0 0 0 / .22);
        }
    }
    @container (min-width: 1024px) {
        .dialogue-poster { --dialogue-gutter: 56px; }
    }
    @container (min-width: 1536px) {
        .dialogue-poster { --dialogue-gutter: 80px; }
    }
    @container (height <= 390px) {
        .dialogue-poster {
            --dialogue-rail-inset: 12px;
            grid-template-columns: minmax(74px, 25%) minmax(0, 1fr);
            grid-template-rows: minmax(0, 1fr) auto;
            align-content: stretch;
            column-gap: 12px;
            row-gap: 0;
            padding-block: 6px;
        }
        .dialogue-poster[data-dialogue-cover] {
            grid-template-columns: minmax(74px, 25%) minmax(0, 1fr) auto;
            gap: 0 12px;
        }
        .dialogue-poster .dialogue-column { display: contents; }
        .dialogue-poster .dialogue-meta { grid-area: 1 / 1; margin: 0; }
        .dialogue-artist { font-size: .8rem; }
        .dialogue-artist::after { display: none; }
        .dialogue-title { font-size: clamp(.95rem, 3cqw, 1.35rem); }
        .dialogue-album { font-size: .7rem; }
        .dialogue-poster .dialogue-window, .dialogue-poster[data-dialogue-cover] .dialogue-window {
            grid-area: 1 / 2;
            block-size: 100%;
            margin: 0;
        }
        .dialogue-poster .dialogue-back, .dialogue-poster[data-dialogue-cover] .dialogue-back {
            grid-area: 2 / 2;
            justify-self: start;
        }
        .dialogue-cover {
            grid-area: 1 / 3;
            inline-size: clamp(32px, min(42cqh, 16cqw), 136px);
            border-radius: .65rem;
        }
    }
`;
