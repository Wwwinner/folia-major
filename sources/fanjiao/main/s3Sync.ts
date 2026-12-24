import { createHash, createHmac } from 'node:crypto';
import type { FoliumSecretAccess, FoliumStorage } from '@folia/folium';
import type { FanjiaoResponses, S3Config } from '../contracts';
import { MAX_HISTORY_BYTES, parseSyncPayload, SyncError, type FanjiaoHistorySyncPayload } from '../historySyncCodec';

// 主进程只访问一个历史对象，不跟随重定向，也不向调用方转发响应正文或请求头。
const TRUSTED_DESTINATION = 's3TrustedDestination';
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest();
const awsUriEncode = (part: string) => encodeURIComponent(part).replace(/[!'()*]/g,
    char => '%' + char.charCodeAt(0).toString(16).toUpperCase());
const unsafe = (text: string) => Array.from(text).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);
const strong = (etag: unknown): etag is string => typeof etag === 'string' && /^"[!#-~]{1,1024}"$/.test(etag);

function target(config: S3Config) {
    const { endpoint, bucket, region = 'auto', prefix = 'fanjiao-sync', addressStyle = 'auto' } = config;
    if (typeof endpoint !== 'string' || typeof bucket !== 'string' || typeof region !== 'string' || typeof prefix !== 'string'
        || !/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,61}[a-zA-Z0-9]$/.test(bucket) || bucket.includes('..')
        || !/^[a-zA-Z0-9-]{1,64}$/.test(region || 'auto') || !['auto', 'path', 'virtual-hosted'].includes(addressStyle)
        || endpoint.length > 4096 || unsafe(endpoint) || unsafe(prefix) || /[\\?#]/.test(endpoint) || prefix.includes('\\')) {
        throw new SyncError('s3Invalid');
    }
    const match = /^https?:\/\/([^/@\s]+)(\/.*)?$/i.exec(endpoint);
    if (!match) throw new SyncError('s3Invalid');
    const url = new URL(endpoint);
    const base = (match[2] || '').replace(/\/+$/, '').split('/').slice(1).map(decodeURIComponent);
    const parts = prefix.trim().split('/').filter(Boolean);
    if (url.port === '0' || [...base, ...parts].some(part => part === '.' || part === '..' || unsafe(part) || /[\\/]/.test(part))
        || Buffer.byteLength([...parts, 'history.json'].join('/')) > 1024) throw new SyncError('s3Invalid');
    const prefixed = url.hostname.startsWith(bucket.toLowerCase() + '.');
    const virtual = addressStyle === 'virtual-hosted' || (addressStyle === 'auto' && prefixed);
    if (virtual && !prefixed) {
        if (url.hostname.startsWith('[')) throw new SyncError('s3Invalid');
        url.hostname = bucket + '.' + url.hostname;
    }
    const path = [...base, ...(virtual ? [] : [bucket]), ...parts, 'history.json'];
    const uri = '/' + path.map(awsUriEncode).join('/');
    return { uri, host: url.host, url: url.origin + uri, region: region || 'auto',
        trustKey: JSON.stringify([url.origin, base, bucket, region || 'auto', parts, addressStyle, virtual]),
        cacheKey: JSON.stringify([url.origin, base, bucket, virtual]) };
}

interface Credentials {
    accessKeyId: string;
    secretAccessKey: string;
    sessionToken?: string;
}

// Host 由 fetch 按 URL 自动填充，签名也使用 URL 归一化后的非默认端口。
function sign(destination: ReturnType<typeof target>, credentials: Credentials, method: string,
    extra: Record<string, string>, body: string, now: Date) {
    const date = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const day = date.slice(0, 8);
    const { region, host, uri } = destination;
    const hash = sha256(body);
    const headers: Record<string, string> = { ...extra, 'x-amz-date': date, 'x-amz-content-sha256': hash };
    if (credentials.sessionToken) headers['x-amz-security-token'] = credentials.sessionToken;
    const canonical: Record<string, string> = { ...headers, host };
    const names = Object.keys(canonical).sort();
    const signed = names.join(';');
    const lines = names.map(name => name + ':' + canonical[name] + '\n').join('');
    const request = [method, uri, '', lines, signed, hash].join('\n');
    const scope = day + '/' + region + '/s3/aws4_request';
    const toSign = ['AWS4-HMAC-SHA256', date, scope, sha256(request)].join('\n');
    const key = hmac(hmac(hmac(hmac('AWS4' + credentials.secretAccessKey, day), region), 's3'), 'aws4_request');
    headers.authorization = 'AWS4-HMAC-SHA256 Credential=' + credentials.accessKeyId + '/' + scope
        + ', SignedHeaders=' + signed + ', Signature=' + hmac(key, toSign).toString('hex');
    return headers;
}

function parseS3Error(status: number, code: string) {
    if (code === 'SignatureDoesNotMatch') return new SyncError('s3Signature');
    if (code === 'NoSuchBucket') return new SyncError('s3BucketMissing');
    if (status === 301 || status === 307 || code === 'PermanentRedirect') return new SyncError('s3Redirect');
    if (status === 401 || code === 'InvalidAccessKeyId') return new SyncError('s3Unauthorized');
    if (status === 403) return new SyncError('s3Forbidden');
    return new SyncError('s3Failed');
}

export function parseHistoryJson(json: string) {
    try {
        return parseSyncPayload(JSON.parse(json.replace(/^\uFEFF/, '')));
    } catch (error) {
        if (error instanceof SyncError) throw error;
        throw new SyncError('historyInvalid');
    }
}

async function readBody(response: Response) {
    if (Number(response.headers.get('content-length')) > MAX_HISTORY_BYTES) {
        await response.body?.cancel();
        throw new SyncError('historyTooLarge');
    }
    if (!response.body) return '';
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
        const chunk = await reader.read();
        if (chunk.done) return Buffer.concat(chunks).toString('utf8');
        length += chunk.value.byteLength;
        if (length > MAX_HISTORY_BYTES) {
            await reader.cancel();
            throw new SyncError('historyTooLarge');
        }
        chunks.push(chunk.value);
    }
}

const codeOf = (text: string) => /<Code>([^<]*)<\/Code>/i.exec(text)?.[1].trim() ?? '';

// 对象键或资源路径也可能叫 If-Match，只根据服务器指明的参数或错误消息降级。
function rejectsCondition(status: number, text: string) {
    const code = codeOf(text);
    if (status === 501 || code === 'NotImplemented') return true;
    if (status !== 400 || !['InvalidArgument', 'InvalidRequest', 'InvalidHeader', ''].includes(code)) return false;
    const argument = /<ArgumentName>([^<]*)<\/ArgumentName>/i.exec(text);
    if (argument) return /^If-(?:None-)?Match$/i.test(argument[1].trim());
    const message = /<Message>([^<]*)<\/Message>/i.exec(text)?.[1] ?? (text.includes('<') ? '' : text);
    return /\bIf-(?:None-)?Match\b/i.test(message);
}

export function createS3Sync(secrets: Pick<FoliumSecretAccess, 'get'>, storage: Pick<FoliumStorage, 'get' | 'set'>,
    fetchImpl: typeof fetch = fetch) {
    const unconditional = new Set<string>();
    const lifetime = new AbortController();
    let latestAuthSeq = 0;
    let verifiedPull: { seq: number; trustKey: string } | undefined;
    const beginAuthorization = () => {
        verifiedPull = undefined;
        return ++latestAuthSeq;
    };
    async function request(destination: ReturnType<typeof target>, authorize: boolean, condition?: string | null, body?: string) {
        // 外观配置能覆盖设置，不能替用户授权向新地址发送签名或历史。
        if (!authorize && await storage.get(TRUSTED_DESTINATION) !== destination.trustKey) {
            throw new SyncError('s3Unconfirmed');
        }
        const [accessKeyId, secretAccessKey, sessionToken] = await Promise.all(
            ['s3AccessKeyId', 's3SecretAccessKey', 's3SessionToken'].map(key => secrets.get(key)),
        );
        if (!accessKeyId || !secretAccessKey) throw new SyncError('s3Missing');
        if (!/^[\x21-\x7e]+$/.test(accessKeyId) || /[,/]/.test(accessKeyId)
            || (sessionToken && !/^[\x21-\x7e]+$/.test(sessionToken))) throw new SyncError('s3Invalid');
        const credentials = { accessKeyId, secretAccessKey, sessionToken: sessionToken || undefined };
        const put = body !== undefined;
        const method = put ? 'PUT' : 'GET';
        const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(25_000)]);
        const send = async (conditional: boolean) => {
            const extra: Record<string, string> = {};
            if (put) extra['content-type'] = 'application/json';
            if (conditional && strong(condition)) extra[put ? 'if-match' : 'if-none-match'] = condition;
            if (conditional && put && condition === null) extra['if-none-match'] = '*';
            const headers = sign(destination, credentials, method, extra, body ?? '', new Date());
            const response = await fetchImpl(destination.url, {
                method, headers, body, signal, redirect: 'manual', credentials: 'omit', cache: 'no-store',
            });
            const text = await readBody(response);
            const etag = response.headers.get('etag');
            const html = /^text\/html\b/i.test(response.headers.get('content-type') ?? '');
            return { status: response.status, text, html, etag: strong(etag) ? etag : null };
        };
        const conditional = !put || (!unconditional.has(destination.cacheKey) && (condition === null || strong(condition)));
        const result = await send(conditional);
        if (put && conditional && rejectsCondition(result.status, result.text)) {
            unconditional.add(destination.cacheKey);
            return send(false);
        }
        return result;
    }

    function readResult(result: Awaited<ReturnType<typeof request>>, lastEtag?: string): FanjiaoResponses['s3SyncPull'] {
        if (result.status === 200) {
            if (result.html) throw new SyncError('historyInvalid');
            return { status: 'ok', payload: parseHistoryJson(result.text), etag: result.etag };
        }
        if (result.status === 304 && strong(lastEtag)) return { status: 'not-modified' };
        const code = codeOf(result.text);
        if (result.status === 404 && code === 'NoSuchKey') return { status: 'empty', etag: null };
        throw parseS3Error(result.status, code);
    }

    return {
        async test(config: S3Config, authorize = false): Promise<null> {
            const seq = authorize ? beginAuthorization() : undefined;
            const destination = target(config);
            readResult(await request(destination, authorize));
            if (seq === latestAuthSeq) await storage.set(TRUSTED_DESTINATION, destination.trustKey);
            return null;
        },
        async pull(config: S3Config, lastEtag?: string, authorize = false) {
            const seq = authorize ? beginAuthorization() : undefined;
            const destination = target(config);
            const result = readResult(await request(destination, authorize, lastEtag), lastEtag);
            if (seq === latestAuthSeq) verifiedPull = { seq, trustKey: destination.trustKey };
            return result;
        },
        async confirm(config: S3Config) {
            const { trustKey } = target(config);
            if (verifiedPull?.seq !== latestAuthSeq || verifiedPull.trustKey !== trustKey) throw new SyncError('s3Unconfirmed');
            verifiedPull = undefined;
            await storage.set(TRUSTED_DESTINATION, trustKey);
            return null;
        },
        async push(config: S3Config, payload: FanjiaoHistorySyncPayload, expectedEtag?: string | null,
            authorize = false): Promise<FanjiaoResponses['s3SyncPush']> {
            const seq = authorize ? beginAuthorization() : undefined;
            const destination = target(config);
            const result = await request(destination, authorize, expectedEtag, JSON.stringify(payload));
            const code = codeOf(result.text);
            const conflict = result.status === 412 || (result.status === 409 && code === 'ConditionalRequestConflict');
            if (conflict) return { status: 'conflict' };
            if (result.status < 200 || result.status >= 300) throw parseS3Error(result.status, code);
            if (seq === latestAuthSeq) await storage.set(TRUSTED_DESTINATION, destination.trustKey);
            return { status: 'ok', etag: result.etag };
        },
        dispose: () => lifetime.abort(),
    };
}
