import type { FoliumClientApi, FoliumLabel, FoliumSettingsSectionDef } from '@folia/folium';
import type { FanjiaoRequest, S3Config } from '../contracts';
import { SyncError } from '../historySyncCodec';
import type { FanjiaoHistory } from './history';
import { createFanjiaoHistorySync } from './historySync';

// 设置和命令由 Folium 托管。客户端只订阅密钥变动，不读取密钥值。
const label = (cn: string, tw: string, en: string, id: string, vi: string): FoliumLabel =>
    ({ 'zh-CN': cn, 'zh-TW': tw, en, in: id, vi });

const section: FoliumSettingsSectionDef = {
    id: 's3-sync',
    label: label('听剧记录 S3 同步', '聽劇記錄 S3 同步', 'S3 listening history sync', 'Sinkronisasi riwayat S3', 'Đồng bộ lịch sử nghe qua S3'),
    settings: [
        { key: 's3Enabled', type: 'boolean', defaultValue: false,
            label: label('自动同步', '自動同步', 'Automatic sync', 'Sinkronisasi otomatis', 'Tự động đồng bộ') },
        { key: 's3Endpoint', type: 'text', defaultValue: '',
            label: label('服务地址', '服務位址', 'Endpoint URL', 'URL endpoint', 'URL điểm cuối') },
        { key: 's3Bucket', type: 'text', defaultValue: '',
            label: label('存储桶', '儲存貯體', 'Bucket', 'Bucket', 'Bucket') },
        { key: 's3Region', type: 'text', defaultValue: 'auto',
            label: label('区域', '區域', 'Region', 'Wilayah', 'Khu vực') },
        { key: 's3Prefix', type: 'text', defaultValue: 'fanjiao-sync',
            label: label('对象前缀', '物件前綴', 'Object prefix', 'Awalan objek', 'Tiền tố đối tượng') },
        { key: 's3AddressStyle', type: 'select', defaultValue: 'auto',
            label: label('寻址方式', '定址方式', 'Addressing style', 'Gaya alamat', 'Kiểu địa chỉ'),
            options: [
                { value: 'auto', label: label('自动', '自動', 'Automatic', 'Otomatis', 'Tự động') },
                { value: 'path', label: label('路径', '路徑', 'Path', 'Jalur', 'Đường dẫn') },
                { value: 'virtual-hosted', label: label('虚拟主机', '虛擬主機', 'Virtual-hosted', 'Host virtual', 'Máy chủ ảo') },
            ] },
        { key: 's3AccessKeyId', type: 'secret',
            label: label('访问密钥 ID', '存取金鑰 ID', 'Access key ID', 'ID kunci akses', 'ID khóa truy cập') },
        { key: 's3SecretAccessKey', type: 'secret',
            label: label('访问密钥 Secret', '存取金鑰 Secret', 'Secret access key', 'Kunci akses rahasia', 'Khóa truy cập bí mật') },
        { key: 's3SessionToken', type: 'secret',
            label: label('会话令牌（可选）', '工作階段權杖（選填）', 'Session token (optional)', 'Token sesi (opsional)', 'Mã phiên (tùy chọn)') },
    ],
};

export function registerHistoryCommands(folium: FoliumClientApi, history: FanjiaoHistory, request: FanjiaoRequest) {
    const handle = folium.registries.settingsSections.register(section);
    const { settings } = handle;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const toast = (key: string, type: 'info' | 'success' | 'error') => {
        if (!signal.aborted) folium.ui.toast(folium.i18n.text(key), { type });
    };
    const sync = createFanjiaoHistorySync(history, request, (key, manual) => {
        if (key === 's3Unconfirmed') return toast(key, 'info');
        if (!manual) return folium.log.warn('[Fanjiao] S3 sync failed', key);
        if (key === 's3Current') return toast(key, 'info');
        toast(key, key === 's3Synced' ? 'success' : 'error');
    });
    const config = (): S3Config | undefined => {
        const values = settings.get() as {
            s3Endpoint: string; s3Bucket: string; s3Region: string; s3Prefix: string; s3AddressStyle: S3Config['addressStyle'];
        };
        if (!values.s3Endpoint || !values.s3Bucket) return undefined;
        return {
            endpoint: values.s3Endpoint, bucket: values.s3Bucket, region: values.s3Region,
            prefix: values.s3Prefix, addressStyle: values.s3AddressStyle,
        };
    };
    let testSeq = 0;
    const configure = (credentialsChanged = false) => {
        ++testSeq;
        sync.configure(config(), settings.get().s3Enabled === true, credentialsChanged);
    };
    const offSettings = settings.onChange(() => configure());
    const offSecrets = typeof window === 'undefined' ? undefined : folium.secrets.subscribe(() => configure(true));
    configure();

    const command = (id: string, title: FoliumLabel, run: () => Promise<void>) => folium.registries.commands.register({
        id, label: title,
        async run() {
            if (signal.aborted) return;
            try {
                await run();
            } catch (error) {
                toast(error instanceof SyncError ? error.reason : 'historyOperationFailed', 'error');
            }
        },
    });
    const commands = [
        command('test-s3-sync', label('测试饭角 S3 连接', '測試飯角 S3 連線', 'Test Fanjiao S3 connection',
            'Uji koneksi S3 Fanjiao', 'Kiểm tra kết nối S3 của Fanjiao'), async () => {
            const target = config();
            if (!target) throw new SyncError('s3Missing');
            const seq = ++testSeq;
            const current = () => seq === testSeq && !signal.aborted && JSON.stringify(config()) === JSON.stringify(target);
            try {
                await request('s3SyncTest', { config: target, authorize: true });
            } catch (error) {
                if (current()) throw error;
                return;
            }
            if (!current()) return;
            sync.tested(target);
            toast('s3Connected', 'success');
        }),
        command('sync-history-now', label('立即同步饭角听剧记录', '立即同步飯角聽劇記錄', 'Sync Fanjiao listening history now',
            'Sinkronkan riwayat Fanjiao sekarang', 'Đồng bộ lịch sử nghe Fanjiao ngay'), sync.syncNow),
    ];

    return () => {
        lifetime.abort();
        sync.stop();
        offSettings();
        offSecrets?.();
        for (const item of commands) item.unregister();
        handle.unregister();
    };
}
