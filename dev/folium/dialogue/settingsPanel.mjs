// Folium custom panels use a shadow root. Match the studio kit's layout with its inherited colour tokens.
const styles = `
    .dialogue-options {
        --text: var(--st-t1, var(--folium-primary));
        --muted: var(--st-t2, var(--folium-secondary));
        --accent: var(--st-accent, var(--folium-accent));
        --track: var(--st-track, color-mix(in srgb, var(--text) 17%, transparent));
        --line: var(--st-line, color-mix(in srgb, var(--text) 8%, transparent));
        color: var(--text);
        font: 13px/20px var(--folium-font, sans-serif);
    }
    .dialogue-options *, .dialogue-options *::before, .dialogue-options *::after { box-sizing: border-box; }
    .dialogue-options [hidden] { display: none; }
    .dialogue-options section + section { margin-top: 28px; }
    .dialogue-options h3 { margin: 0 4px 8px; min-height: 24px; color: var(--muted); font: 600 13px/24px var(--folium-font, sans-serif); }
    .dialogue-settings-card { overflow: hidden; border-radius: 12px; background: var(--st-card, var(--folium-bg)); box-shadow: 0 0 0 1px var(--line); }
    .dialogue-settings-row { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; min-height: 56px; padding: 12px 16px; }
    .dialogue-settings-row + .dialogue-settings-row::before { content: ''; position: absolute; z-index: 0; inset: 0 0 auto 16px; height: 1px; background: var(--line); }
    .dialogue-settings-row[data-sub] { padding-left: 40px; }
    .dialogue-settings-row[data-sub]::before { left: 40px; }
    .dialogue-settings-row[data-slider], .dialogue-settings-row[data-tiles] { flex-wrap: wrap; }
    .dialogue-settings-row[data-slider] { padding-bottom: 16px; }
    .dialogue-settings-row output { color: var(--muted); font-variant-numeric: tabular-nums; }
    .dialogue-settings-row[data-text], .dialogue-settings-row[data-upload] { flex-wrap: wrap; }
    .dialogue-settings-row input[type=text] {
        flex-basis: 100%; min-width: 0; max-width: 260px; height: 32px; padding: 0 10px; border: 0; border-radius: 8px;
        color: var(--text); background: var(--st-fill, var(--line)); font: inherit;
    }
    .dialogue-settings-row input[type=text]::placeholder { color: var(--muted); }
    .dialogue-settings-row button:disabled { opacity: .4; cursor: not-allowed; }
    .dialogue-file-name { flex-basis: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
    .dialogue-file-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-left: auto; }
    .dialogue-file-actions button { display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border-radius: 8px; background: var(--st-fill, var(--line)); }
    .dialogue-resolution { flex-wrap: wrap; }
    .dialogue-resolution details { margin-left: auto; max-width: 100%; }
    .dialogue-resolution summary { cursor: pointer; padding: 5px 10px; border-radius: 8px; background: var(--st-fill, var(--line)); }
    .dialogue-resolution details button { display: block; width: 100%; padding: 4px 10px; text-align: start; border-radius: 6px; }
    .dialogue-resolution details button:hover, .dialogue-resolution button[aria-pressed=true] { background: var(--st-fill, var(--line)); }
    .dialogue-settings-row input[type=range] { appearance: none; width: 100%; height: 18px; margin: 0; background: transparent; cursor: pointer; }
    .dialogue-settings-row input[type=range]::-webkit-slider-runnable-track {
        height: 4px; border-radius: 999px; background: linear-gradient(to right, var(--accent) var(--value), var(--track) var(--value));
    }
    .dialogue-settings-row input[type=range]::-webkit-slider-thumb {
        appearance: none; width: 16px; height: 16px; margin-top: -6px; border-radius: 50%; background: var(--accent);
    }
    .dialogue-options button { border: 0; padding: 0; background: transparent; color: inherit; font: inherit; cursor: pointer; }
    .dialogue-options :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 6px; }
    .dialogue-options button[role=switch] { position: relative; width: 40px; height: 24px; flex: none; border-radius: 999px; background: var(--track); }
    .dialogue-options button[role=switch][aria-checked=true] { background: var(--accent); }
    .dialogue-options button[role=switch]::after {
        content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%;
        background: var(--st-knob, #ececee); box-shadow: 0 1px 2px #0005; transition: transform .18s ease-out;
    }
    .dialogue-options button[role=switch][aria-checked=true]::after { transform: translateX(16px); background: var(--st-on-accent, var(--folium-bg)); }
    .dialogue-segments { display: flex; flex-wrap: wrap; gap: 2px; padding: 2px; margin-left: auto; border-radius: 8px; background: var(--st-fill, var(--line)); }
    .dialogue-segments button { padding: 4px 12px; border-radius: 6px; color: var(--muted); }
    .dialogue-segments button[aria-pressed=true] { color: var(--text); background: var(--st-raise, var(--track)); box-shadow: 0 1px 2px #0003; }
    .dialogue-settings-tiles { display: grid; width: 100%; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 2px; }
    .dialogue-settings-tiles button { display: flex; min-width: 0; flex-direction: column; align-items: stretch; gap: 4px; color: var(--muted); font-size: 12px; }
    .dialogue-settings-tiles button[aria-checked=true] { color: var(--text); font-weight: 600; }
    .dialogue-tile-picture {
        display: grid; place-items: center; aspect-ratio: 16 / 10; overflow: hidden; border-radius: 6px;
        background: var(--st-pv, var(--line)); box-shadow: inset 0 0 0 1px var(--line);
    }
    .dialogue-settings-tiles button[aria-checked=true] .dialogue-tile-picture { box-shadow: inset 0 0 0 2px var(--accent); }
    .dialogue-tile-frame { display: block; background: var(--muted); border-radius: 2px; height: 56%; aspect-ratio: 1; }
    .dialogue-tile-frame[data-portrait] { height: 76%; aspect-ratio: 3 / 4; }
    .dialogue-tile-picture svg { display: block; width: 100%; height: 100%; }
    @media (prefers-reduced-motion: reduce) { .dialogue-options button[role=switch]::after { transition: none; } }
`;

const groupLabels = {
    lyrics: { 'zh-CN': '歌词样式', 'zh-TW': '歌詞樣式', en: 'Lyric style', in: 'Gaya lirik' },
    portrait: { 'zh-CN': '头像来源', 'zh-TW': '頭像來源', en: 'Avatar source', in: 'Sumber avatar' },
    portraitSource: { 'zh-CN': '右侧肖像来源', 'zh-TW': '右側肖像來源', en: 'Right portrait source', in: 'Sumber potret kanan' },
    mirroredPortraitSource: { 'zh-CN': '左侧肖像来源', 'zh-TW': '左側肖像來源', en: 'Left portrait source', in: 'Sumber potret kiri' },
    cover: { 'zh-CN': '封面', 'zh-TW': '封面', en: 'Cover', in: 'Sampul' },
    off: { 'zh-CN': '关闭', 'zh-TW': '關閉', en: 'Off', in: 'Nonaktif' },
    audio: { 'zh-CN': '频谱样式', 'zh-TW': '頻譜樣式', en: 'Spectrum style', in: 'Gaya spektrum' },
    audioEnabled: { 'zh-CN': '音频图案', 'zh-TW': '音訊圖案', en: 'Audio visualization', in: 'Visualisasi audio' },
    customPortrait: { 'zh-CN': '自定义图片', 'zh-TW': '自訂圖片', en: 'Custom image', in: 'Gambar kustom' },
    upload: { 'zh-CN': '上传肖像图', 'zh-TW': '上傳肖像圖', en: 'Upload portrait', in: 'Unggah potret' },
    clear: { 'zh-CN': '清空肖像图', 'zh-TW': '清空肖像圖', en: 'Clear portrait', in: 'Hapus potret' },
    descriptionPlaceholder: { 'zh-CN': '留空显示原来的描述', 'zh-TW': '留空顯示原來的描述', en: 'Leave blank for the original description', in: 'Kosongkan untuk deskripsi asli' },
    render: { 'zh-CN': '渲染', 'zh-TW': '算繪', en: 'Rendering', in: 'Render' },
};
const picturePaths = {
    bar: 'M14 30V22M22 30V14M30 30V19M38 30V10M46 30V17M54 30V24',
    line: 'M10 26L18 21L26 24L34 12L42 19L50 15L56 23',
};

export function mountSettingsPanel(container, ctx, folium, portraitImage) {
    const { settings } = ctx;
    const local = labels => labels[ctx.locale] ?? labels[ctx.locale.split('-')[0]] ?? labels.en;
    const fields = Object.fromEntries(settings.schema.map(field => [field.key, field]));
    const style = document.createElement('style');
    style.textContent = styles;
    const panel = document.createElement('div');
    panel.className = 'dialogue-options';
    const controller = new AbortController();
    const { signal } = controller;
    const sync = [];

    function group(key) {
        const section = document.createElement('section');
        const title = document.createElement('h3');
        title.textContent = local(groupLabels[key]);
        const card = document.createElement('div');
        card.className = 'dialogue-settings-card';
        section.append(title, card);
        panel.append(section);
        return card;
    }

    function row(card, label, kind) {
        const box = document.createElement('div');
        box.className = 'dialogue-settings-row';
        box.toggleAttribute(`data-${kind}`, true);
        const name = document.createElement('span');
        name.textContent = local(label);
        box.append(name);
        card.append(box);
        return box;
    }

    function slider(card, field, unit) {
        const box = row(card, field.label, 'slider');
        const readout = document.createElement('output');
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = String(field.step);
        input.setAttribute('aria-label', local(field.label));
        input.addEventListener('input', () => settings.set({ [field.key]: input.valueAsNumber }), { signal });
        box.append(readout, input);
        sync.push(values => {
            const value = values[field.key];
            const text = unit === 'x' ? `${value.toFixed(2)}x` : `${value}%`;
            input.value = String(value);
            input.setAttribute('aria-valuetext', text);
            input.style.setProperty('--value', `${(value - field.min) / (field.max - field.min) * 100}%`);
            readout.textContent = text;
        });
    }

    function toggle(card, label, checked, change) {
        const box = row(card, label, 'switch');
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'switch');
        button.setAttribute('aria-label', local(label));
        button.addEventListener('click', change, { signal });
        box.append(button);
        sync.push(values => button.setAttribute('aria-checked', String(checked(values))));
    }

    function choices(card, label, options, selected, choose, pictures = false) {
        const box = row(card, label, pictures ? 'tiles' : 'choice');
        const buttons = document.createElement('div');
        buttons.className = pictures ? 'dialogue-settings-tiles' : 'dialogue-segments';
        buttons.setAttribute('role', pictures ? 'radiogroup' : 'group');
        buttons.setAttribute('aria-label', local(label));
        for (const option of options) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = local(option.label);
            if (pictures) {
                button.setAttribute('role', 'radio');
                const image = document.createElement('span');
                image.className = 'dialogue-tile-picture';
                image.setAttribute('aria-hidden', 'true');
                if (option.value in picturePaths) {
                    image.innerHTML = `<svg viewBox="0 0 64 40" fill="none" stroke="currentColor" stroke-width="${option.value === 'bar' ? 3 : 2}" stroke-linecap="round" stroke-linejoin="round"><path d="${picturePaths[option.value]}"/></svg>`;
                }
                if (!(option.value in picturePaths)) {
                    const frame = document.createElement('span');
                    frame.className = 'dialogue-tile-frame';
                    frame.toggleAttribute('data-portrait', option.value === 'rectangular');
                    image.append(frame);
                }
                button.prepend(image);
            }
            button.addEventListener('click', () => choose(option.value), { signal });
            if (option.disabled) sync.push(() => { button.disabled = option.disabled(); });
            buttons.append(button);
            sync.push(values => {
                const checked = selected(values) === option.value;
                button.setAttribute(pictures ? 'aria-checked' : 'aria-pressed', String(checked));
                if (pictures) button.tabIndex = checked ? 0 : -1;
            });
        }
        if (pictures) buttons.addEventListener('keydown', event => {
            const { key } = event;
            const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : key === 'ArrowDown' ? 4 : key === 'ArrowUp' ? -4 : 0;
            if ((!step && key !== 'Home' && key !== 'End') || event.altKey || event.ctrlKey || event.metaKey) return;
            event.preventDefault();
            event.stopPropagation();
            const from = Array.prototype.indexOf.call(buttons.children, event.target);
            const next = key === 'Home' ? 0 : key === 'End' ? options.length - 1 : from + step;
            if (next === from || next < 0 || next >= options.length) return;
            choose(options[next].value);
            buttons.children[next].focus();
        }, { signal });
        box.append(buttons);
        return box;
    }

    const lyrics = group('lyrics');
    slider(lyrics, fields.fontScale, 'x');
    toggle(lyrics, fields.mirror.label, values => values.mirror, () => settings.set({ mirror: !settings.get().mirror }));
    toggle(lyrics, fields.keywordColoring.label, values => values.keywordColoring, () => settings.set({ keywordColoring: !settings.get().keywordColoring }));
    if (fields.colorMode) choices(lyrics, fields.colorMode.label, fields.colorMode.options,
        values => values.colorMode, value => settings.set({ colorMode: value }));
    if (fields.foliageShadow) toggle(lyrics, fields.foliageShadow.label, values => values.foliageShadow, () => settings.set({ foliageShadow: !settings.get().foliageShadow }));
    if (fields.scriptFormatting) toggle(lyrics, fields.scriptFormatting.label, values => values.scriptFormatting, () => settings.set({ scriptFormatting: !settings.get().scriptFormatting }));
    toggle(lyrics, fields.upcomingLead.label, values => values.upcomingLead, () => settings.set({ upcomingLead: !settings.get().upcomingLead }));
    choices(lyrics, fields.descriptionVisibility.label, fields.descriptionVisibility.options,
        values => values.descriptionVisibility, value => settings.set({ descriptionVisibility: value }));
    const description = row(lyrics, fields.customDescription.label, 'text');
    description.setAttribute('data-sub', '');
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 120;
    input.placeholder = local(groupLabels.descriptionPlaceholder);
    input.setAttribute('aria-label', local(fields.customDescription.label));
    input.addEventListener('input', () => settings.set({ customDescription: input.value }), { signal });
    description.append(input);
    sync.push(values => {
        description.hidden = values.descriptionVisibility === 'hidden';
        if (input.value !== values.customDescription) input.value = values.customDescription;
    });

    const portrait = group('portrait');
    const coverEnabled = values => values.cover !== 'none';
    const source = choices(portrait, groupLabels.portraitSource, [
        { value: 'cover', label: groupLabels.cover },
        { value: 'custom', label: groupLabels.customPortrait, disabled: () => !portraitImage.get() },
        { value: 'none', label: groupLabels.off },
    ], values => coverEnabled(values) ? values.portraitSource : 'none', value => {
        const values = settings.get();
        if (value === 'none' && coverEnabled(values)) settings.set({ cover: 'none', lastCoverShape: values.cover });
        if (value !== 'none') settings.set({ cover: coverEnabled(values) ? values.cover : values.lastCoverShape, portraitSource: value });
    });
    const fileRow = row(portrait, groupLabels.upload, 'upload');
    const fileName = document.createElement('span');
    fileName.className = 'dialogue-file-name';
    const fileActions = document.createElement('div');
    fileActions.className = 'dialogue-file-actions';
    let fileBusy = false;
    for (const [label, icon, action] of [['upload', 'image-plus', 'pick'], ['clear', 'trash-2', 'clear']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = local(groupLabels[label]);
        void folium.ui.icon(icon, { size: 14 }).then(image => { if (image && !signal.aborted) button.prepend(image); });
        button.addEventListener('click', async () => {
            fileBusy = true;
            refresh();
            try {
                const changed = await portraitImage[action]();
                if (action === 'pick' && changed) {
                    const values = settings.get();
                    settings.set({ portraitSource: 'custom', cover: coverEnabled(values) ? values.cover : values.lastCoverShape });
                }
                if (action === 'clear') settings.set({ portraitSource: 'cover' });
            } catch (error) {
                console.warn('[Dialogue] Cannot change portrait', error);
                if (!signal.aborted) folium.ui.toast(folium.i18n.text('portraitError'), { type: 'error' });
            } finally {
                fileBusy = false;
                if (!signal.aborted) refresh();
            }
        }, { signal });
        sync.push(() => { button.disabled = fileBusy || (action === 'clear' && !portraitImage.get()); });
        fileActions.append(button);
    }
    sync.push(() => { fileName.textContent = portraitImage.get()?.name ?? '-'; });
    fileRow.append(fileName, fileActions);
    const shapes = choices(portrait, fields.cover.label, fields.cover.options.filter(option => option.value !== 'none').reverse(),
        values => values.cover, cover => settings.set({ cover }), true);
    const hanger = choices(portrait, fields.hangerVisibility.label, fields.hangerVisibility.options,
        values => values.hangerVisibility, value => settings.set({ hangerVisibility: value }));
    sync.push(values => {
        const label = local(values.mirror ? groupLabels.mirroredPortraitSource : groupLabels.portraitSource);
        source.firstElementChild.textContent = label;
        source.lastElementChild.setAttribute('aria-label', label);
        shapes.hidden = !coverEnabled(values);
        hanger.hidden = shapes.hidden;
    });

    const audio = group('audio');
    const audioEnabled = values => values.audio !== 'none';
    toggle(audio, groupLabels.audioEnabled, audioEnabled, () => {
        const values = settings.get();
        settings.set(audioEnabled(values) ? { audio: 'none', lastAudioStyle: values.audio } : { audio: values.lastAudioStyle });
    });
    const spectra = choices(audio, fields.audio.label, fields.audio.options.filter(option => option.value !== 'none'),
        values => values.audio, value => settings.set({ audio: value }), true);
    spectra.setAttribute('data-sub', '');
    sync.push(values => { spectra.hidden = !audioEnabled(values); });

    const render = group('render');
    const resolution = row(render, fields.renderScale.label, 'resolution');
    resolution.classList.add('dialogue-resolution');
    const menu = document.createElement('details');
    const summary = document.createElement('summary');
    menu.append(summary);
    for (const option of fields.renderScale.options) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = local(option.label);
        button.addEventListener('click', () => {
            settings.set({ renderScale: option.value });
            menu.open = false;
            summary.focus();
        }, { signal });
        sync.push(values => {
            const selected = values.renderScale === option.value;
            button.setAttribute('aria-pressed', String(selected));
            if (selected) {
                summary.textContent = button.textContent;
                summary.setAttribute('aria-label', `${local(fields.renderScale.label)}: ${button.textContent}`);
            }
        });
        menu.append(button);
    }
    menu.addEventListener('focusout', event => { if (!menu.contains(event.relatedTarget)) menu.open = false; }, { signal });
    menu.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !menu.open) return;
        event.stopPropagation();
        menu.open = false;
        summary.focus();
    }, { signal });
    resolution.append(menu);

    // Outside the shadow root, the host sees the mount rather than the focused button or slider.
    panel.addEventListener('keydown', event => {
        if (event.key === 'Tab' || event.key === ' ' || event.key === 'Enter'
            || (event.target instanceof HTMLInputElement && /^(Arrow|Page|Home$|End$)/.test(event.key))) {
            event.stopPropagation();
        }
    }, { signal });

    container.append(style, panel);
    const refresh = () => {
        const values = settings.get();
        for (const update of sync) update(values);
    };
    const unsubscribe = settings.onChange(refresh);
    const unsubscribePortrait = portraitImage.subscribe(refresh);
    refresh();
    return () => {
        controller.abort();
        unsubscribe();
        unsubscribePortrait();
        panel.remove();
        style.remove();
    };
}
