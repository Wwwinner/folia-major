import { afterEach, beforeEach, expect, it } from 'vitest';
import { resumeHarness } from './resumeHarness';
import activate from '../../../sources/fanjiao/client/index';

// 续播在目录加载和宿主起播两处等待，期间用户可以换一集或编辑断点。
let app: ReturnType<typeof resumeHarness>;
beforeEach(() => { app = resumeHarness(activate); });
afterEach(() => app.dispose());

it('waits for the previous host play and uses its new queue version', async () => {
    await app.click('a');
    await app.loaded('a');
    await app.click('b');
    await app.loaded('b');
    expect(app.calls).toEqual(['a']);
    await app.allow('a');
    await app.allow('b');
    expect(app.starts.map(start => start.id)).toEqual(['a', 'b']);
    expect(app.toasts).toEqual([]);
});

it('ignores metadata changes but cancels a pending start on a same-queue manual switch', async () => {
    await app.click('a');
    app.manual();
    await app.loaded('a');
    expect(app.calls).toEqual([]);
    await app.click('b');
    app.manual();
    await app.loaded('b');
    await app.allow('b');
    expect(app.calls).toEqual(['b']);
    expect(app.toasts).toEqual([]);
});

it('does not adopt an unrelated replacement while the second album loads', async () => {
    await app.click('a');
    await app.loaded('a');
    await app.click('b');
    await app.allow('a');
    app.replace();
    await app.loaded('b');
    expect(app.calls).toEqual(['a']);
    expect(app.toasts).toEqual([]);
});

it.each(['reset-progress', 'remove-episode'])('honors %s during beforePlay, including the next checkpoint', async action => {
    await app.click('a');
    app.metadata();
    await app.loaded('a');
    await app.edit('a', action);
    await app.allow('a');
    expect(app.starts).toEqual([{ id: 'a', position: 0 }]);
    expect(app.saved('a')?.position).toBe(action === 'reset-progress' ? 7 : undefined);
});
