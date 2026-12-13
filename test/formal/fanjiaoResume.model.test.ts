import { expect, it } from 'vitest';
import { resumeHarness } from '../unit/fanjiao/resumeHarness';
import activate from '../../sources/fanjiao/client/index';
import { explore, type FormalAction } from './explorer';

// 两个不同的续播请求，各有目录返回、宿主放行两个等待点。任一等待点允许一次手动切歌和一次历史编辑。
const setup = () => ({
    app: resumeHarness(activate),
    clicked: [] as string[],
    wanted: '',
    switched: false,
    edit: null as { id: string; action: string } | null,
});
type System = ReturnType<typeof setup>;

const actions = ({ app, clicked, switched, edit }: System) => {
    const next: FormalAction<System>[] = [];
    if (clicked.length < 2) {
        const id = clicked.length === 0 ? 'a' : 'b';
        next.push({ label: `click ${id}`, run: async state => {
            state.clicked.push(id);
            state.wanted = id;
            await app.click(id);
        } });
    }
    for (const id of app.loads.keys()) {
        next.push({ label: `loaded ${id}`, run: () => app.loaded(id) });
    }
    if (!switched && app.loads.size > 0) {
        next.push({ label: 'manual', run: state => {
            state.switched = true;
            state.wanted = '';
            app.manual();
        } });
    }
    for (const id of app.hooks.keys()) {
        next.push({ label: `allow ${id}`, run: () => app.allow(id) });
        if (edit) continue;
        for (const action of ['remove-episode', 'reset-progress']) {
            next.push({ label: `${action} ${id}`, run: async state => {
                state.edit = { id, action };
                await app.edit(id, action);
            } });
        }
    }
    return next;
};

it('only the last requested episode can supersede a pending start and beforePlay respects edits', async () => {
    const result = await explore({
        name: 'fanjiaoResume', setup, actions, maxDepth: 9,
        teardown: state => state.app.dispose(),
        observe: ({ app, clicked, wanted, switched, edit }) => ({
            clicked: [...clicked], wanted, switched, edit,
            loading: [...app.loads.keys()], starting: [...app.hooks.keys()],
            calls: [...app.calls], starts: [...app.starts], errors: [...app.toasts],
            deleted: edit?.action === 'remove-episode' && !app.saved(edit.id),
        }),
        invariants: {
            '宿主起播不并发': state => state.starting.length > 1 ? '同时进入两次 beforePlay' : null,
            '取消不提示失败': state => state.errors.length ? '过期请求提示错误' : null,
            '删除不复活': state => state.edit?.action === 'remove-episode' && !state.deleted ? '旧会话写回了已删除的集' : null,
            '编辑后不用旧断点': state => state.starts.some(start => start.id === state.edit?.id && start.position !== 0)
                ? '从已失效的断点起播' : null,
        },
        transitions: {
            '只有最新请求能进入宿主': (before, _label, after) => after.calls.length > before.calls.length
                && after.calls.at(-1) !== after.wanted ? '手动切歌或后续点击未取消旧请求' : null,
        },
        eventually: {
            '所有目录与钩子返回后最后一次点击胜出': {
                drive: async ({ app }) => {
                    for (const id of [...app.loads.keys()]) await app.loaded(id);
                    for (const id of app.hooks.keys()) await app.allow(id);
                },
                holds: state => state.wanted && state.starts.at(-1)?.id !== state.wanted ? '最后一次续播未起播' : null,
            },
        },
    });
    expect(result.exhausted).toBe(true);
});
