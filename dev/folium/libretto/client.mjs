import { mountSettingsPanel } from './settingsPanel.mjs';
import { createMonetPortrait } from './monetPortrait.mjs';
import { createMonetCover } from './monetCover.mjs';
import { mountScript } from './scriptStage.mjs';
import { mountDesktopLyricBridge } from './desktopLyricClient.mjs';
// 注册「台本」歌词动画和「台本浮签」桌面歌词。

const coverShapes = [
    { value: 'square', label: { 'zh-CN': '正方形', 'zh-TW': '正方形', en: 'Square', in: 'Persegi' } },
    { value: 'rectangular', label: { 'zh-CN': '长方形', 'zh-TW': '長方形', en: 'Rectangular', in: 'Persegi panjang' } },
];

const chromeVisibility = [
    { value: 'auto', label: { 'zh-CN': '自动隐藏', 'zh-TW': '自動隱藏', en: 'Auto-hide', in: 'Sembunyi otomatis' } },
    { value: 'always', label: { 'zh-CN': '常显', 'zh-TW': '常顯', en: 'Always', in: 'Selalu' } },
    { value: 'hidden', label: { 'zh-CN': '隐藏', 'zh-TW': '隱藏', en: 'Hidden', in: 'Tersembunyi' } },
];

export default function activate(folium) {
    const portraitImage = createMonetPortrait(folium);
    const liveScriptCover = createMonetCover();
    const settings = [
        { key: 'fontScale', type: 'number', min: .7, max: 1.5, step: .05, defaultValue: 1,
            label: { 'zh-CN': '字体缩放', 'zh-TW': '字體縮放', en: 'Font scale', in: 'Skala huruf' } },
        { key: 'mirror', type: 'boolean', defaultValue: false,
            label: { 'zh-CN': '歌词左右镜像', 'zh-TW': '歌詞左右鏡像', en: 'Mirror layout', in: 'Cerminkan tata letak' } },
        { key: 'cover', type: 'select', defaultValue: 'square',
            label: { 'zh-CN': '封面形状', 'zh-TW': '封面形狀', en: 'Cover shape', in: 'Bentuk sampul' }, options: [
                ...coverShapes,
                { value: 'none', label: { 'zh-CN': '隐藏', 'zh-TW': '隱藏', en: 'Hidden', in: 'Sembunyikan' } },
            ] },
        { key: 'scriptFormatting', type: 'boolean', defaultValue: true,
            label: { 'zh-CN': '剧本语义排版', 'zh-TW': '劇本語意排版', en: 'Script formatting', in: 'Format naskah' } },
        { key: 'bookCover', type: 'boolean', defaultValue: true,
            label: { 'zh-CN': '精装书封', 'zh-TW': '精裝書封', en: 'Hardcover book', in: 'Sampul buku keras' } },
        { key: 'upcomingLead', type: 'boolean', defaultValue: true,
            label: { 'zh-CN': '待续细光丝', 'zh-TW': '待續細光絲', en: 'Upcoming cue hairline', in: 'Garis tipis dialog berikutnya' } },
        { key: 'descriptionVisibility', type: 'select', defaultValue: 'auto', options: chromeVisibility,
            label: { 'zh-CN': '歌曲描述', 'zh-TW': '歌曲描述', en: 'Song description', in: 'Deskripsi lagu' } },
        { key: 'customDescription', type: 'text', defaultValue: '',
            label: { 'zh-CN': '自定义描述', 'zh-TW': '自訂描述', en: 'Custom description', in: 'Deskripsi kustom' } },
        { key: 'portraitSource', type: 'select', defaultValue: 'cover', options: [
            { value: 'cover', label: { 'zh-CN': '封面', 'zh-TW': '封面', en: 'Cover', in: 'Sampul' } },
            { value: 'custom', label: { 'zh-CN': '自定义图片', 'zh-TW': '自訂圖片', en: 'Custom image', in: 'Gambar kustom' } },
        ], label: { 'zh-CN': '肖像来源', 'zh-TW': '肖像來源', en: 'Portrait source', in: 'Sumber potret' } },
        { key: 'hangerVisibility', type: 'select', defaultValue: 'auto', options: chromeVisibility,
            label: { 'zh-CN': '拖拽调整按钮', 'zh-TW': '拖曳調整按鈕', en: 'Drag handle', in: 'Tombol geser' } },
        { key: 'renderScale', type: 'select', defaultValue: 'global', options: [
            { value: 'global', label: { 'zh-CN': '跟随全局', 'zh-TW': '跟隨全域', en: 'Follow global', in: 'Ikuti global' } },
            ...[0.5, 0.75, 1, 1.5, 2].map(value => ({ value: String(value), label: { en: `${value}×` } })),
        ], label: { 'zh-CN': '歌词画布分辨率', 'zh-TW': '歌詞畫布解析度', en: 'Lyric canvas resolution', in: 'Resolusi kanvas lirik' } },
        // Keep `none` in the existing keys for old installs and imported configurations.
        { key: 'lastCoverShape', type: 'select', defaultValue: 'square', options: coverShapes,
            label: { 'zh-CN': '上次的封面形状', 'zh-TW': '上次的封面形狀', en: 'Last cover shape', in: 'Bentuk sampul terakhir' } },
    ];
    folium.registries.visualizers.register({
        id: 'main',
        label: { 'zh-CN': '台本', 'zh-TW': '台本', en: 'Libretto', in: 'Libretto' },
        hostLayers: { background: false, subtitles: false },
        settingsPanel: (container, ctx) => mountSettingsPanel(container, ctx, folium, portraitImage),
        settings,
        mount: (container, ctx) => mountScript(folium, container, ctx, portraitImage, liveScriptCover),
    });
    if (folium.env.context === 'main') {
        folium.registries.commands.register({
            id: 'switch-to-libretto',
            label: {
                'zh-CN': '切换到可视化：台本',
                'zh-TW': '切換到視覺化：台本',
                en: 'Visualizer: Libretto',
                in: 'Visualisasi: Libretto',
            },
            description: {
                'zh-CN': '切换到台本可视化',
                'zh-TW': '切換到台本視覺化',
                en: 'Switch to Libretto visualizer',
                in: 'Beralih ke visualisasi Libretto',
            },
            keywords: ['script', 'libretto', '台本', '剧本', '劇本', '广播剧', '廣播劇', '切换到可视化：台本', '切换到可视化台本'],
            run: () => {
                folium.visualizer.setMode('mod:libretto:main');
            },
        });
        return mountDesktopLyricBridge(folium);
    }
}
