import { afterEach, describe, expect, it, vi } from 'vitest';
import type { S3Config } from '../../../sources/fanjiao/contracts';
import { createS3Sync } from '../../../sources/fanjiao/main/s3Sync';
import { createFanjiaoService } from '../../../sources/fanjiao/main/service';

// 固定时钟和虚构凭据，所有请求仍由真实的签名器和响应解析器处理。
const target = { endpoint: 'https://storage.test:443', bucket: 'demo', region: 'us-east-1' };
const snapshot = { version: 1, exportedAt: 1, entries: [], albums: [] } as const;
const xml = (status: number, code: string) => new Response('<Error><Code>' + code + '</Code></Error>', { status });
const ok = () => new Response(JSON.stringify(snapshot), { headers: { etag: '"v1"' } });

function client(responses: (Response | Promise<Response>)[], session: string | null = null, data = new Map<string, unknown>()) {
    const keys = new Map([['s3AccessKeyId', 'exampleKey'], ['s3SecretAccessKey', 'exampleSecret'], ['s3SessionToken', session]]);
    const calls: Request[] = [];
    const getSecret = vi.fn(async (key: string) => keys.get(key) ?? null);
    const s3 = createS3Sync({ get: getSecret }, {
        get: async <T>(key: string) => data.get(key) as T | undefined,
        set: async (key, value) => { data.set(key, value); },
    }, async (input, init) => {
        calls.push(new Request(input, init));
        const response = responses.shift();
        if (!response) throw new Error('Unexpected request');
        return response;
    });
    return { s3, calls, getSecret, data };
}

afterEach(() => { vi.useRealTimers(); });

describe('S3 SigV4', () => {
    it('签名覆盖非默认端口、基础路径、RFC 3986 编码和 path-style', async () => {
        vi.useFakeTimers({ now: new Date('2025-04-01T01:02:03Z') });
        const { s3, calls } = client([ok()]);
        await s3.test({ ...target, addressStyle: 'path', endpoint: 'http://storage.test:9000/base%20path/', prefix: '/a!//剧/' }, true);
        expect(calls[0].url).toBe('http://storage.test:9000/base%20path/demo/a%21/%E5%89%A7/history.json');
        expect(calls[0].headers.get('authorization')).toBe('AWS4-HMAC-SHA256 Credential=exampleKey/20250401/us-east-1/s3/aws4_request, '
            + 'SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=a3ffa272569c6343e4d9422a638beb3130667df2dde8be3042f5fe3f3c34e245');
    });

    it('虚拟主机自动识别桶名，签入会话令牌，默认端口不进签名', async () => {
        vi.useFakeTimers({ now: new Date('2025-04-01T01:02:03Z') });
        const { s3, calls } = client([ok(), ok()], 'session');
        await s3.test({ ...target, endpoint: 'https://demo.storage.test:443' }, true);
        await s3.test({ ...target, addressStyle: 'virtual-hosted' }, true);
        for (const call of calls) {
            expect(call.url).toBe('https://demo.storage.test/fanjiao-sync/history.json');
            expect(call.headers.get('x-amz-security-token')).toBe('session');
            expect(call.headers.get('authorization')).toContain('Signature=cb21ae08b9c058e38f514119878c011096713c86192c71af3afc7e386a95393e');
        }
    });

    const invalid: Partial<S3Config>[] = [
        ...['file://server', 'https://a?x', 'http://a#', 'https://user:pass@a', 'http://a/../b', 'https://a/%2e',
            'https://a/\\b', 'https://a/\nb', 'https://a/%00', 'http://a:99999'].map(endpoint => ({ endpoint })),
        { prefix: '../a' }, { prefix: 'a/./b' }, { prefix: 'a\\b' }, { prefix: 'a\rb' }, { bucket: 'a/b' }, { region: 'bad/region' },
    ];
    it.each(invalid)('拒绝无效配置 %j', async patch => {
        const { s3, calls } = client([]);
        await expect(s3.test({ ...target, ...patch }, true)).rejects.toThrow();
        expect(calls).toHaveLength(0);
    });
});

describe('S3 传输', () => {
    it.each([403, 409, 412])('手动同步 GET 成功后写入返回 %i 不会授权目标', async status => {
        const { s3, data } = client([xml(404, 'NoSuchKey'), xml(status, status === 409 ? 'ConditionalRequestConflict' : 'Denied')]);
        expect(await s3.pull(target, undefined, true)).toEqual({ status: 'empty', etag: null });
        expect(data.size).toBe(0);
        const result = s3.push(target, snapshot, null, true);
        if (status === 403) await expect(result).rejects.toThrow('s3Forbidden');
        if (status !== 403) expect(await result).toEqual({ status: 'conflict' });
        await expect(s3.confirm(target)).rejects.toThrow('s3Unconfirmed');
        expect(data.size).toBe(0);
    });

    it('仅当前手动拉取验证的同一目标能确认一次', async () => {
        const { s3, data } = client([ok(), ok(), ok()]);
        const other = { ...target, bucket: 'other' };
        await s3.pull(target, undefined, true);
        await expect(s3.confirm(other)).rejects.toThrow('s3Unconfirmed');
        expect(data.size).toBe(0);
        await s3.pull(other, undefined, true);
        await expect(s3.confirm(target)).rejects.toThrow('s3Unconfirmed');
        await s3.confirm(other);
        await expect(s3.confirm(other)).rejects.toThrow('s3Unconfirmed');
        await expect(s3.pull(other)).resolves.toMatchObject({ status: 'ok' });
    });

    it.each(['test', 'pull', 'push'])('旧目标 %s 请求晚到不覆盖新测试授权', async operation => {
        let release!: (response: Response) => void;
        const waiting = new Promise<Response>(resolve => { release = resolve; });
        const { s3, data } = client([waiting, ok(), ok()]);
        const other = { ...target, bucket: 'other' };
        const actions = {
            test: () => s3.test(target, true),
            pull: () => s3.pull(target, undefined, true),
            push: () => s3.push(target, snapshot, null, true),
        };
        const pending = actions[operation as keyof typeof actions]();
        await s3.test(other, true);
        const trusted = data.get('s3TrustedDestination');
        release(ok());
        await pending;
        expect(data.get('s3TrustedDestination')).toBe(trusted);
        await expect(s3.confirm(target)).rejects.toThrow('s3Unconfirmed');
        await expect(s3.pull(other)).resolves.toMatchObject({ status: 'ok' });
    });

    it('导入的配置无法授权新地址，后台先查本机授权再读密钥，重启后仍认同一规范化目标', async () => {
        const { s3, data, calls, getSecret } = client([ok()]);
        await expect(s3.pull(target)).rejects.toMatchObject({ reason: 's3Unconfirmed' });
        expect(getSecret).not.toHaveBeenCalled();
        expect(calls).toHaveLength(0);
        await s3.test(target, true);
        expect(data.has('s3TrustedDestination')).toBe(true);
        const next = client([ok()], null, data);
        for (const patch of [
            { endpoint: 'https://different.test' }, { endpoint: 'https://storage.test/base' }, { bucket: 'other' },
            { region: 'other' }, { prefix: 'other' }, { addressStyle: 'virtual-hosted' as const },
        ]) {
            const config = { ...target, ...patch };
            await expect(next.s3.pull(config)).rejects.toMatchObject({ reason: 's3Unconfirmed' });
            await expect(next.s3.push(config, snapshot, null)).rejects.toMatchObject({ reason: 's3Unconfirmed' });
        }
        expect(next.getSecret).not.toHaveBeenCalled();
        expect(next.calls).toHaveLength(0);
        await next.s3.pull({ ...target, endpoint: 'https://STORAGE.TEST/', prefix: '/fanjiao-sync/' });
        expect(next.calls).toHaveLength(1);
    });

    it('连接测试仅信任有效快照或 NoSuchKey，损坏响应不改变原授权', async () => {
        const { s3, data } = client([xml(404, 'NoSuchKey'), new Response('<html>login</html>'),
            new Response('not JSON'), new Response(JSON.stringify(snapshot), { headers: { 'content-type': 'text/html' } }), ok()]);
        await s3.test(target, true);
        const trusted = data.get('s3TrustedDestination');
        expect(trusted).toBeDefined();
        const other = { ...target, bucket: 'other' };
        for (let i = 0; i < 3; i++) {
            await expect(s3.test(other, true)).rejects.toMatchObject({ reason: 'historyInvalid' });
            expect(data.get('s3TrustedDestination')).toEqual(trusted);
        }
        await s3.test(other, true);
        expect(data.get('s3TrustedDestination')).not.toEqual(trusted);
    });

    it('只发送强 ETag，区分 304、空对象和有效快照', async () => {
        const { s3, calls } = client([new Response(null, { status: 304 }), xml(404, 'NoSuchKey'), ok(), xml(404, 'NoSuchKey')]);
        expect(await s3.pull(target, '"v1"', true)).toEqual({ status: 'not-modified' });
        await s3.confirm(target);
        expect(calls[0].headers.get('if-none-match')).toBe('"v1"');
        expect(await s3.pull(target, 'W/"old"')).toEqual({ status: 'empty', etag: null });
        expect(calls[1].headers.has('if-none-match')).toBe(false);
        expect(await s3.pull({ ...target, prefix: '' }, undefined, true)).toEqual({ status: 'ok', payload: snapshot, etag: '"v1"' });
        expect(calls[2].url).toBe('https://storage.test/demo/history.json');
        await expect(s3.test(target, true)).resolves.toBeNull();
    });

    it.each([
        [404, 'NoSuchBucket', 's3BucketMissing'], [401, 'Unauthorized', 's3Unauthorized'], [403, 'AccessDenied', 's3Forbidden'],
        [403, 'SignatureDoesNotMatch', 's3Signature'], [301, 'Moved', 's3Redirect'], [307, 'Redirect', 's3Redirect'],
        [400, 'PermanentRedirect', 's3Redirect'], [404, 'NotFound', 's3Failed'],
    ] as const)('连接测试和拉取均报告 %s %s', async (status, code, reason) => {
        const { s3 } = client([xml(status, code), xml(status, code)]);
        await expect(s3.test(target, true)).rejects.toMatchObject({ reason });
        await expect(s3.pull(target, undefined, true)).rejects.toMatchObject({ reason });
    });

    it('签名错误丢弃 XML 中的凭据与签名内容，未配饭角签名也能通过 RPC 同步', async () => {
        const leak = '<AWSAccessKeyId>exampleKey</AWSAccessKeyId><SignatureProvided>SENSITIVE</SignatureProvided>'
            + '<StringToSign>secret-string</StringToSign><Message>exampleSecret</Message>';
        const { s3 } = client([new Response('<Code>SignatureDoesNotMatch</Code>' + leak, { status: 403 }), ok(), ok()]);
        const service = createFanjiaoService({ mediaUrl: path => path, s3 });
        try {
            expect(service.status().configured).toBe(false);
            const failure = await service.rpc('s3SyncTest', { config: target, authorize: true });
            expect(failure).toEqual({ ok: false, code: 'history-sync', reason: 's3Signature' });
            expect(JSON.stringify(failure)).not.toMatch(/exampleKey|SENSITIVE|secret-string|exampleSecret/);
            expect(await service.rpc('s3SyncPull', { config: target, authorize: 'true' })).toMatchObject({ reason: 's3Unconfirmed' });
            expect(await service.rpc('s3SyncPull', { config: target, authorize: true })).toMatchObject({ ok: true, data: { payload: snapshot } });
            expect(await service.rpc('s3SyncConfirm', { config: target })).toEqual({ ok: true, data: null });
            expect(await service.rpc('s3SyncPush', { config: target, payload: snapshot, expectedEtag: null })).toMatchObject({ ok: true });
        } finally {
            service.dispose();
        }
    });

    it('拒绝超限或损坏的响应', async () => {
        const { s3 } = client([new Response('bad'), new Response('x', { headers: { 'content-length': '16777217' } })]);
        await expect(s3.pull(target, undefined, true)).rejects.toMatchObject({ reason: 'historyInvalid' });
        await expect(s3.pull(target, undefined, true)).rejects.toMatchObject({ reason: 'historyTooLarge' });
    });

    it('首次创建用星号，更新用强标签，412 留给调度器处理', async () => {
        const { s3, calls } = client([xml(412, 'PreconditionFailed'), ok(), ok()]);
        expect(await s3.push(target, snapshot, null, true)).toEqual({ status: 'conflict' });
        expect(calls[0].headers.get('if-none-match')).toBe('*');
        expect(await s3.push(target, snapshot, '"old"', true)).toEqual({ status: 'ok', etag: '"v1"' });
        expect(calls[1].headers.get('if-match')).toBe('"old"');
        await s3.push(target, snapshot, 'W/"old"', true);
        expect(calls[2].headers.has('if-match')).toBe(false);
    });

    it.each([
        '<Error><Code>InvalidArgument</Code></Error>',
        '<Error><Code>InvalidArgument</Code><ArgumentName>other</ArgumentName><Key>If-Match/history.json</Key></Error>',
        '<Error><Code>InvalidArgument</Code><ArgumentName>other</ArgumentName><Message>If-Match</Message></Error>',
        '<Error><Code>InvalidRequest</Code><Resource>/If-None-Match/history.json</Resource></Error>',
        '<Error><Code>Other</Code><Message>If-Match</Message></Error>',
    ])('无关错误不触发无条件重试或缓存降级 %#', async text => {
        const { s3, calls, data } = client([new Response(text, { status: 400 }), ok()]);
        await expect(s3.push(target, snapshot, null, true)).rejects.toMatchObject({ reason: 's3Failed' });
        expect(calls).toHaveLength(1);
        expect(data.size).toBe(0);
        await s3.push(target, snapshot, '"v1"', true);
        expect(calls[1].headers.get('if-match')).toBe('"v1"');
    });

    it('409 只重试 ConditionalRequestConflict，成功上传后授权目标', async () => {
        const { s3, data } = client([xml(409, 'OperationAborted'), xml(409, 'ConditionalRequestConflict'), ok()]);
        await expect(s3.push(target, snapshot, null, true)).rejects.toMatchObject({ reason: 's3Failed' });
        expect(data.size).toBe(0);
        expect(await s3.push(target, snapshot, null, true)).toEqual({ status: 'conflict' });
        expect(data.size).toBe(0);
        expect(await s3.push(target, snapshot, '"v1"', true)).toEqual({ status: 'ok', etag: '"v1"' });
        expect(data.has('s3TrustedDestination')).toBe(true);
    });

    it.each([
        [501, 'Unavailable'], [400, '<Error><Code>NotImplemented</Code></Error>'],
        [400, '<Error><Code>InvalidHeader</Code><ArgumentName>If-Match</ArgumentName></Error>'],
        [400, '<Error><Code>InvalidArgument</Code><Message>Unsupported If-None-Match</Message></Error>'],
        [400, 'Unsupported If-Match'],
    ] as const)(
        '%s %s 降级一次，按服务和桶缓存', async (status, text) => {
            const { s3, calls } = client([new Response(text, { status }), ok(), ok(), ok()]);
            await s3.push(target, snapshot, null, true);
            await s3.push(target, snapshot, '"v1"', true);
            await s3.push({ ...target, bucket: 'other' }, snapshot, '"v1"', true);
            expect(calls.map(call => call.headers.get('if-match') ?? call.headers.get('if-none-match'))).toEqual(['*', null, null, '"v1"']);
        });
});
