# 「台本」外置左脊书封设计规范与纯文本生图方法论

本文档沉淀「台本」（`mod:libretto:main`）封面装饰层的视觉约束、纯文本生图提示词配方、像素级内窗校准流水线，以及前端接入要点，便于后续替换或扩展多款轻奢/手绘书封皮肤。

---

## 1. 核心设计原则与硬约束

1. **严格外置、0px 遮挡封面**
   - 装饰边框层（`.libretto-book-frame-art`）位于 `z-index: 1`；封面画幅容器（`.libretto-book-art`）保持 `inset: 0; z-index: 3` 与 `100%` 不透明度。
   - 任何花纹、丝带、角饰都不得压在封面插画上方，避免裁剪或污染原画。
2. **薄双页对折册结构**
   - 「台本」翻开后仅呈现左右两页（左页藏书票封底 + 右页剧情简介），合页状态下右侧仅保留 `1.5px` 单层封底露边（`.libretto-book-fore-edge`），翻开时淡隐（`opacity: 0`），避免厚精装书块感或桌垫感。
3. **装饰严格集中在左侧装订脊**
   - 全部书卷质感与点缀（`4.5%–5%` 宽度手绘书脊 + 单个极微外挂书签/垂饰）只落在**左侧装订边外侧**。
   - 上、右、下三边统一收敛为 `1.5%` 纯素极细线框，严禁在右上或右下角出现多余外伸装饰。
4. **画风定位**
   - 2D 国风/漫画水彩线稿、正交平视（`flat orthographic front view`）、100% 透明底、轻奢克制。

---

## 2. 可复用纯文本生图提示词模板

无需参考图，直接使用四段式正向纯文本描述（避免出现“不要荷花/玫瑰”等具体植物名词，以免反向触发模型绘制）：

```text
2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero tint, zero wash, zero glow inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% <左侧书脊材质与纹样>, with ONE <单个极微外挂点缀> strictly outside the <lower-left / upper-left> spine edge. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned <素边颜色> hairline line with ZERO ornaments and ZERO protrusions on the top, right, or bottom. <收尾画风质感>, zero outer background haze.
```

关键约束词说明：
- **视角与透明底锁死**：`flat orthographic front view on a 100% transparent background`
- **方正净空**：`Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero tint, zero wash, zero glow inside)`
- **左侧集中 + 三边素线**：`ALL decorative elements are concentrated strictly on the LEFT edge only` + `ZERO protrusions on the top, right, or bottom`
- **控外雾**：`zero outer background haze`

### 已验证的 8 套左侧集中方案提示词

#### 第 20 轮（基础 4 款）
1. **A. 左侧窗格书脊 + 左下玉珠流苏**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero tint, zero wash, zero glow inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 5% hollow pale champagne-gold and misty-celadon Chinese geometric window-lattice book-spine strip, with ONE tiny pale pearl and misty-celadon silk bookmark tassel hanging straight down strictly outside the bottom-left spine corner. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned pale champagne-gold hairline line with ZERO ornaments, ZERO corners, ZERO tassels, and ZERO protrusions on the top, right, or bottom. Crisp fine ink lineart, soft translucent watercolor tint, light-luxury restraint.
   ```
2. **B. 左侧银丝雕花细书脊 + 左上微珠坠**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero fill, zero shadow inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% pale-silver and warm-ivory finely carved filigree lineart book-spine strip, with ONE whisper-delicate micro-pearl chain loop and a single tiny translucent crystal drop hanging strictly outside the upper-left spine edge. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned pale-silver hairline line with ZERO ornaments, ZERO butterflies, ZERO curls, and ZERO protrusions on the top, right, or bottom. Delicate crisp ink lineart, airy light-luxury elegance.
   ```
3. **C. 左侧柔金细纱书脊 + 左上小白蝶**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero wash inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% warm-ivory and pale-champagne delicate double-line watercolor book-spine strip, accented strictly along its outer left side with ONE whisper-light translucent pearl-ivory silk ribbon wisp and ONE tiny hand-drawn white butterfly perched strictly outside the upper-left edge. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned warm-ivory hairline line with ZERO ornaments, ZERO flowers, ZERO ribbons, and ZERO protrusions on the top, right, or bottom. Clean airy fine lineart, light-luxury booklet aesthetic.
   ```
4. **D. 左侧素雅线装珠扣细书脊（零外伸）**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 84% inner square opening (fully transparent center, zero wash inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% warm-ivory, misty-celadon, and satin-champagne watercolor bookbinding strip with delicate hand-drawn geometric thread-stitching marks and 2 tiny pale pearl eyelets near the top-left and bottom-left of the spine (no dangling charms, clean silhouette). The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned warm champagne-ivory hairline line with ZERO ornaments and ZERO protrusions on the top, right, or bottom. Minimalist light-luxury art-book aesthetic.
   ```

#### 第 21 轮（材质扩展 4 款）
5. **A. 左侧法式象牙蕾丝细脊 + 左下丝绸书签尾**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero tint, zero wash, zero glow inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% translucent cream-ivory fine-line French bobbin-lace scalloped book-spine strip, with ONE ultra-slender pale champagne silk ribbon bookmark tail (notched V-tip) extending straight down strictly outside the bottom-left spine corner. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned pale champagne-ivory hairline line with ZERO ornaments, ZERO lace, ZERO corners, and ZERO protrusions on the top, right, or bottom. Crisp delicate ink lineart, airy light-luxury bookbinding aesthetic, zero outer background haze.
   ```
6. **B. 左侧鎏金星月细脊 + 左上微月牙链坠（当前「台本」默认实现）**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero tint, zero wash, zero glow inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% warm pale-champagne gold and pearl-ivory fine-line engraved celestial book-spine strip (with whisper-subtle tiny geometric diamond and star marks along the strip), with ONE whisper-delicate micro gold chain and a tiny pale-gold crescent moon charm hanging strictly outside the upper-left spine edge. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned pale champagne-gold hairline line with ZERO ornaments, ZERO stars, ZERO curls, and ZERO protrusions on the top, right, or bottom. Crisp jewelry-fine ink lineart, airy light-luxury elegance, zero outer background haze.
   ```
7. **C. 左侧和纸金箔细脊 + 左下银杏微书签**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero tint, zero wash, zero glow inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% warm cream-ivory washi paper and subtle pale gold-leaf watercolor book-spine strip, with ONE tiny delicate hand-drawn translucent pale-gold ginkgo leaf tucked strictly outside the lower-left spine edge like a miniature pressed botanical bookmark. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned warm champagne hairline line with ZERO ornaments, ZERO leaves, ZERO flowers, and ZERO protrusions on the top, right, or bottom. Poetic literary watercolor-lineart style, light-luxury restraint, zero outer background haze.
   ```
8. **D. 左侧珠母螺钿细脊 + 左下素雅微绳结**
   ```text
   2D Chinese manhua watercolor-lineart UI book-cover frame asset, flat orthographic front view on a 100% transparent background. Ultra-slim SQUARE rectangular frame enclosing a completely empty 82% inner square opening (fully transparent center, zero tint, zero wash, zero glow inside). ALL decorative elements are concentrated strictly on the LEFT edge only: the left edge is a slim 4.5% iridescent pearl-ivory, soft misty-lavender, and pale-aqua watercolor mother-of-pearl geometric inlay book-spine strip (bright, airy, pastel nacre sheen), with ONE tiny delicate pale-ivory silk-cord miniature knot and a short single-pearl tail hanging strictly outside the lower-left spine edge. The top, right, and bottom edges are ONLY an ultra-thin 1.5% completely plain, straight, unadorned pale pearl-silver hairline line with ZERO ornaments and ZERO protrusions on the top, right, or bottom. Clean fine ink lineart, translucent light-luxury craft aesthetic, zero outer background haze.
   ```

---

## 3. 像素级内窗校准与后处理流水线

1. **去微雾与中心清零**
   - 全局清除 `alpha < 14` 的外围背景微雾。
   - 内窗中心 68% 区域清除 `alpha < 18` 的残余噪点，确保中心 40% 区域 `center_alpha_mean === 0.0000`。
2. **内窗边界扫描与负百分比公式**
   - 在图片中间 35%–65% 带宽内，从几何中心 `(w/2, h/2)` 分别向左、右、上、下扫描首个实心像素边界（`alpha >= 200`，书脊侧再向内微收 `1px`），得到内窗矩形 `(ix0, iy0)-(ix1, iy1)`，避免抗锯齿半透明过渡像素在封面与书脊之间留下透底微缝；内窗宽高为 `iw = ix1 - ix0`、`ih = iy1 - iy0`。
   - 令封面容器 `.libretto-book-front` 为 `100% × 100%` 基准，外置贴图对应的负外扩百分比为：
     - `--book-frame-top: -(iy0 / ih) * 100%`
     - `--book-frame-right: -((w - ix1) / iw) * 100%`
     - `--book-frame-bottom: -((h - iy1) / ih) * 100%`
     - `--book-frame-left: -(ix0 / iw) * 100%`
   - 贴图布局采用：
     ```css
     top: var(--book-frame-top);
     left: var(--book-frame-left);
     width: calc(100% - var(--book-frame-left) - var(--book-frame-right));
     height: calc(100% - var(--book-frame-top) - var(--book-frame-bottom));
     max-width: none;
     max-height: none;
     ```
   - 上层 `.libretto-book-art` 保持书脊侧直角（`border-radius: 0 2px 2px 0`，镜像 `2px 0 0 2px`）且不设外扩 `box-shadow`（整体方向阴影由 `.libretto-book-inside` 承担），防止黑影压在书脊接缝上。
3. **外伸验收门槛**
   - 统计非透明包络（`alpha >= 24`）相对内窗四边的外伸占比 `ext(L/R/T/B)`：要求 `right_ext <= 1.5%`、`center_alpha_mean === 0.00`。
4. **当前实装资产参数**
   - 夜间默认（`dev/folium/libretto/assets/bookFrameCrescent.webp`）：尺寸 `1024 × 1024`（RGBA WebP，`quality=92, method=6`），体积 `36,498 bytes`（`35.6 KB`）；内窗 `INNER=(88, 35)-(994, 987)`（`906 × 952`），`center_alpha_mean = 0.0000`；外伸 `ext(L/R/T/B) = (8.77% / 0.44% / 1.16% / 0.42%)`。
   - 日间浮雕弦月日章（`dev/folium/libretto/assets/bookFrameSun.webp`）：在夜间底图基础上替换左上挂饰（同尺寸 `1024 × 1024` RGBA WebP），体积 `35,234 bytes`（`34.4 KB`），`center_alpha_mean = 0.0000`，外伸 `ext(L/R/T/B) = (8.86% / 0.33% / 1.05% / 0.32%)`。
   - 共用 CSS 校准变量：`top: -3.68%`、`right: -3.31%`、`bottom: -3.89%`、`left: -9.71%`（日夜间切图 `0px` 偏移）。

---

## 4. 前端接入要点

- **资源加载、日夜切换与降级**：在 `dev/folium/libretto/scriptBookCover.mjs` 中通过 `resolveBookFrameVariantUrl(isDaylight)`（基于 `new URL(..., import.meta.url).href`）在夜间 `bookFrameCrescent.webp` 与日间 `bookFrameSun.webp` 之间自动切换；`scriptStage.mjs` 在挂载与 `syncDisplay()` 时同步传入 `isDaylight`，并通过 `setDaylight(isDaylight)` 响应主题切换。同时保留持久 `error` / `load` 监听：某张贴图加载失败时仅隐藏对应失败的变体，切换回可用变体时自动恢复展示，最坏情况下退回完整封面与 `1.5px` 封底边，不破坏主布局。
- **对抗宿主样式重置（Tailwind Preflight）**：宿主全局样式包含 `img { max-width: 100%; height: auto; }`，`.libretto-book-frame-art` 必须显式声明 `max-width: none; max-height: none;`，否则外扩后的 `width: calc(100% + ...)` 会被截断回 `100%`，导致左侧书脊内沿与封面之间出现黑缝。
- **镜像模式（`[data-libretto-mirror]`）**：
  - 书脊从左侧移至右侧：`left: var(--book-frame-right); transform: scaleX(-1);`。
  - 注意 CSS `filter` 在 `transform: scaleX(-1)` 之前执行，`drop-shadow(-2px 4px 6px ...)` 会在水平翻转后自动变成向右偏移的阴影，**切勿**在镜像规则里再次把 `drop-shadow` 的 X 偏移改成正数，否则会导致阴影方向反向。
- **日/夜主题与形状兼容**：
  - 夜间剧场底色下对贴图应用 `brightness(.84) contrast(1.04)` 与深色投影，使暖白与鎏金细脊融入深夜光室不刺眼。
  - 日间模式保持原色与轻柔暖棕投影；`square` 与 `rectangular`（`aspect-ratio: .74`）封面均沿用百分比外框。容器宽度 `< 768px` 时隐藏整列封面并自动复位书封打开状态；紧凑横条（`width >= 768px && height <= 390px`）同样保持全幅 `inset: 0`，仅微调 `.libretto-book-fore-edge` 外露宽度（桌面 `-3px` / 紧凑模式 `-2.5px`，使单层封底边在金线外沿稳定微露约 `1.5px`）。
