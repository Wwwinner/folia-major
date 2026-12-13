import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Exercises the real wall, timeline and album seam together without a remote audio source.

const stage = (page: Page) => page.locator('[data-library-stage="bravais"]');
const timeline = (page: Page) => page.locator('[data-bravais-timeline-panel]');
const selection = (page: Page) => timeline(page).locator('.bravais-timeline-row.is-selected');
const flight = (page: Page) => page.locator('[data-bravais-cover-flight]');
const expanded = (page: Page) => page.locator('.bravais-tile[data-bravais-expanded]');
const panelRow = (page: Page, key: string) => timeline(page).locator(`[data-bravais-timeline-row="${key}"]`);

const settled = async (page: Page) => {
    await expect(stage(page)).not.toHaveAttribute('data-bravais-settling', /.*/);
    await expect(stage(page).locator('.bravais-seam-content')).not.toHaveAttribute('data-bravais-seam-flip', /.*/);
};

const wallPoint = async (page: Page, excludeKey?: string) => {
    const point = await page.locator('.bravais-tile:is([data-library-card], [data-library-entry])').evaluateAll((tiles, excludeKey) => {
        for (const tile of tiles) {
            const key = tile.getAttribute('data-library-card') ?? tile.getAttribute('data-library-entry');
            const slot = tile.getAttribute('data-bravais-slot');
            if (!key || !slot || key === excludeKey) continue;
            const rect = tile.getBoundingClientRect();
            const x = rect.left + rect.width / 2;
            const y = rect.top + rect.height / 2;
            if (x < 60 || y < 60 || x > innerWidth - 60 || y > innerHeight - 60) continue;
            if (document.elementFromPoint(x, y)?.closest('.bravais-tile') === tile) return { x, y, key, slot, width: rect.width };
        }
        return null;
    }, excludeKey);
    if (!point) throw new Error('No timeline tile can be clicked in the viewport');
    return point;
};

test('timeline hover stays put, wall clicks expand and select, and dismissal clears selection', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height: 680 });
    await mount('bravaisTimeline');
    await expect(timeline(page)).toBeVisible();
    await settled(page);
    const first = await wallPoint(page);
    const row = panelRow(page, first.key);
    const list = timeline(page).locator('.bravais-timeline-list');
    const start = await row.evaluate(element => {
        const scroller = element.closest('.bravais-timeline-list');
        if (!scroller) throw new Error('The timeline row has no scroll container');
        scroller.scrollTop = scroller.scrollHeight;
        if (element.getBoundingClientRect().bottom > scroller.getBoundingClientRect().top + 10) scroller.scrollTop = 0;
        return scroller.scrollTop;
    });
    const scrollTop = () => list.evaluate(element => element.scrollTop);
    await page.mouse.move(first.x, first.y);
    await expect(row).not.toHaveClass(/is-linked/);
    await expect(selection(page)).toHaveCount(0);
    expect(await scrollTop()).toBe(start);

    await page.mouse.click(first.x, first.y);
    await expect(expanded(page)).toHaveAttribute('data-library-card', first.key);
    await expect(selection(page)).toHaveAttribute('data-bravais-timeline-row', first.key);
    await expect.poll(scrollTop).not.toBe(start);
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:timeline:sample');

    await expect(page.locator('[data-bravais-reflowing]')).toHaveCount(0);
    const second = await wallPoint(page, first.key);
    await page.locator(`[data-bravais-slot="${second.slot}"] article`).click();
    await expect(expanded(page)).toHaveAttribute('data-library-card', second.key);
    await expect(selection(page)).toHaveAttribute('data-bravais-timeline-row', second.key);
    await row.locator('.bravais-timeline-entry').hover();
    await expect(page.locator(`.bravais-tile[data-library-card="${first.key}"][data-bravais-linked]`).first()).toBeAttached();
    await expect(selection(page)).toHaveAttribute('data-bravais-timeline-row', second.key);

    await stage(page).locator('.bravais-field').dispatchEvent('click');
    await expect(expanded(page)).toHaveCount(0);
    await expect(selection(page)).toHaveCount(0);
    await row.locator('.bravais-timeline-entry').click();
    await expect(expanded(page)).toHaveAttribute('data-library-card', first.key);
    await expect(selection(page)).toHaveAttribute('data-bravais-timeline-row', first.key);
    await page.keyboard.press('Escape');
    await expect(selection(page)).toHaveCount(0);
    await expect(expanded(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'home:radio');
    await settled(page);
    const recommendation = await wallPoint(page);
    await page.mouse.click(recommendation.x, recommendation.y);
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'sample:album');
});

test('dramas keep native cover flights and the collection list still follows wall hover', async ({ mount, page }) => {
    await mount('bravaisTimeline');
    await expect(timeline(page)).toBeVisible();
    await settled(page);
    const first = await wallPoint(page);
    await page.mouse.click(first.x, first.y);
    await expect(expanded(page)).toHaveAttribute('data-library-card', first.key);
    const slot = await expanded(page).getAttribute('data-bravais-slot');
    await expect.poll(async () => (await expanded(page).boundingBox())?.width ?? 0).toBeGreaterThan(first.width);
    await expanded(page).locator('article').click();
    await expect(flight(page)).toBeAttached();
    await expect(flight(page)).toHaveCount(0);
    // The native album poster samples the return origin after its entrance settles.
    await page.waitForTimeout(1_300);
    await stage(page).locator('.bravais-seam [data-bravais-seam-action="back"]').click();
    await expect(flight(page)).toBeAttached();
    await expect(flight(page)).toHaveCount(0);
    await expect(page.locator(`[data-bravais-slot="${slot}"]`)).toHaveAttribute('data-library-card', first.key);
    await expect(selection(page)).toHaveCount(0);

    await panelRow(page, first.key).locator('.bravais-timeline-entry').dblclick();
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'sample:album');
    await expect(flight(page)).toBeAttached();
    await expect(flight(page)).toHaveCount(0);
    await stage(page).locator('.bravais-seam [data-bravais-seam-action="list"]').click();
    await expect(stage(page).locator('[data-bravais-list]')).toBeVisible();
    await settled(page);
    const track = await wallPoint(page);
    await page.mouse.move(track.x, track.y);
    await expect(stage(page).locator(`[data-bravais-list-row="${track.key}"].is-linked`)).toBeAttached();
});

test('locating a far drama keeps the tilted timeline open beside the expanded cover', async ({ mount, page }) => {
    await page.setViewportSize({ width: 1366, height: 820 });
    await mount('bravaisTimeline');
    await expect(timeline(page)).toBeVisible();
    await settled(page);
    const key = 'history:4';
    await panelRow(page, key).locator('.bravais-timeline-entry').click();
    await expect(expanded(page)).toHaveAttribute('data-library-card', key);
    await expect(page.locator('[data-bravais-reflowing]')).toHaveCount(0);
    await expect(stage(page).locator('.bravais-seam-content')).toHaveCSS('opacity', '1');
    await expect(selection(page)).toBeInViewport();
    const frame = page.viewportSize();
    if (!frame) throw new Error('The component test needs a viewport');
    await expect.poll(async () => {
        const box = await expanded(page).locator('article').boundingBox();
        return box !== null && box.x >= 0 && box.y >= 0 && box.x + box.width <= frame.width && box.y + box.height <= frame.height;
    }).toBe(true);
});

test('double-clicking a row for a culled drama brings in its source for the cover flight', async ({ page }) => {
    await page.goto('/dev-probe.html?probe=bravaisTimeline&large');
    await expect(timeline(page)).toBeVisible();
    await settled(page);
    const key = await timeline(page).locator('[data-bravais-timeline-row]').evaluateAll(rows => {
        const rendered = new Set([...document.querySelectorAll('[data-library-card]')].map(tile => tile.getAttribute('data-library-card')));
        return rows.map(row => row.getAttribute('data-bravais-timeline-row')).find(key => key && !rendered.has(key));
    });
    if (!key) throw new Error('No timeline row refers to a culled tile');
    await panelRow(page, key).locator('.bravais-timeline-entry').dblclick();
    await expect(stage(page)).toHaveAttribute('data-bravais-layer', 'sample:album');
    await expect(flight(page)).toBeAttached();
});

test('episode Enter, a second click and a rapid double click each play once', async ({ mount, page }) => {
    await mount('bravaisTimeline');
    await timeline(page).getByRole('button', { name: 'By episode' }).click();
    await settled(page);
    const first = await wallPoint(page);
    const probe = page.locator('[data-bravais-timeline-probe]');
    await page.mouse.click(first.x, first.y);
    await expect(expanded(page)).toHaveAttribute('data-library-entry', first.key);
    await expect(probe).toHaveAttribute('data-plays', '0');
    await page.keyboard.press('Enter');
    await expect(probe).toHaveAttribute('data-plays', '1');
    await expanded(page).locator('article').click();
    await expect(probe).toHaveAttribute('data-plays', '2');
    await expanded(page).locator('article').dblclick();
    await expect(probe).toHaveAttribute('data-plays', '3');
    await page.keyboard.press('Escape');
    await expect(expanded(page)).toHaveCount(0);
    await panelRow(page, first.key).locator('.bravais-timeline-entry').dblclick();
    await expect(probe).toHaveAttribute('data-plays', '4');
    await page.keyboard.press('Escape');
    await expect(expanded(page)).toHaveCount(0);
    await expect(page.locator('[data-bravais-reflowing]')).toHaveCount(0);
    const next = await wallPoint(page);
    await page.mouse.dblclick(next.x, next.y);
    await expect(probe).toHaveAttribute('data-plays', '5');
});
