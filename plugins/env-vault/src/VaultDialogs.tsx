import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { useState, useMemo } from 'react';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import { differences, envLabel, maskedValue, type EnvRevisionDetail, type EnvSet } from './vault-model';

export function ExportDialog({
  current,
  canReveal,
  busy,
  close,
  save,
}: {
  current: EnvSet;
  canReveal: boolean;
  busy: boolean;
  close: () => void;
  save: (format: 'json' | 'env', includeSecrets: boolean) => Promise<void>;
}) {
  const [format, setFormat] = useState<'env' | 'json'>('env');
  const [secrets, include] = useState(false);
  const count = current.entries.filter((entry) => entry.secret).length;
  return (
    <Modal
      title="导出已保存的配置"
      description={current.name + ' · ' + envLabel(current.env)}
      close={close}
      busy={busy}
      closeLabel="关闭导出"
      footer={
        <footer className="pc-form-footer">
          <ModalCancel />
          <button className="run-button" disabled={busy} onClick={() => void save(format, canReveal && secrets)}>
            导出 {format === 'env' ? '.env' : 'JSON'}
          </button>
        </footer>
      }
    >
      <div className="vault-dialog">
        <label className="ops-field">
          文件格式
          <select disabled={busy} value={format} onChange={(e) => setFormat(e.target.value === 'env' ? 'env' : 'json')}>
            <option value="env">.env</option>
            <option value="json">JSON</option>
          </select>
        </label>
        <span>
          主机保存于 {new Date(current.updatedAt).toLocaleString('zh-CN', { hour12: false })} · {current.entries.length} 个变量
        </span>
        {count > 0 && (
          <>
            {canReveal && (
              <label className="ops-check-row">
                <input type="checkbox" disabled={busy} checked={secrets} onChange={(e) => include(e.target.checked)} />
                导出包含明文密钥
              </label>
            )}
            <span role="status">
              {canReveal && secrets ? count + ' 项敏感值将以明文写入文件，请妥善保管。' : count + ' 项敏感值在文件中显示为 ***。'}
            </span>
          </>
        )}
        <strong>仅导出主机上已保存的版本，不包含未保存的草稿。</strong>
      </div>
    </Modal>
  );
}

export function Comparison({ id, sets, current, close }: { id: string; sets: EnvSet[]; current: EnvSet; close: () => void }) {
  const [comparison, filter] = useState('全部');
  const [compareId, choose] = useState(id);
  const [key, show] = useState<string | null>(null);
  const target = sets.find((set) => set.id === compareId);
  const rows = useMemo(() => (target ? differences(current.entries, target.entries) : []), [current, target]);
  const compared = rows.filter((row) => comparison === '全部' || row.status === comparison);
  return (
    <Modal
      title="环境差异对比"
      description="使用主机已保存的版本，敏感值保持掩码。"
      closeLabel="关闭环境差异对比"
      close={close}
      wide
    >
      <div className="vault-dialog">
        <div className="ops-form-grid">
          <label className="ops-field">
            对比目标配置集
            <select
              value={compareId}
              onChange={(e) => {
                choose(e.target.value);
                show(null);
              }}
            >
              {sets
                .filter((set) => set.id !== current.id)
                .map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.name} · {envLabel(set.env)}
                  </option>
                ))}
            </select>
          </label>
          <label className="ops-field">
            差异类型
            <select
              value={comparison}
              onChange={(e) => {
                filter(e.target.value);
                show(null);
              }}
            >
              {['全部', '仅当前集', '仅对比集', '不同', '一致', '已掩码'].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="vault-compare" key={compareId + '-' + comparison}>
          <div className="vault-pair">
            <strong>
              当前 · {current.name} / {envLabel(current.env)}
            </strong>
            {target && (
              <strong>
                对比 · {target.name} / {envLabel(target.env)}
              </strong>
            )}
          </div>
          {compared.length ? (
            compared.map((row) => (
              <div key={row.key}>
                <button
                  type="button"
                  className="vault-summary"
                  aria-expanded={key === row.key}
                  onClick={() => show(key === row.key ? null : row.key)}
                >
                  {key === row.key ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <code>{row.key}</code>
                  <span
                    className="ops-badge"
                    data-tone={row.status === '一致' ? 'ok' : row.status === '已掩码' ? undefined : 'warn'}
                  >
                    {row.status}
                  </span>
                </button>
                {key === row.key && (
                  <div className="vault-pair">
                    <code>{row.a}</code>
                    <code>{row.b}</code>
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="ops-empty">没有匹配的变量。</div>
          )}
        </div>
      </div>
    </Modal>
  );
}

export type HistoryList = { setId: string; version: string; revisions: EnvRevisionDetail[] };
export function HistoryDialog({
  list,
  current,
  canEdit,
  canReveal,
  busy,
  restore,
  close,
}: {
  list: HistoryList;
  current: EnvSet;
  canEdit: boolean;
  canReveal: boolean;
  busy: boolean;
  restore: (rev: EnvRevisionDetail) => Promise<void>;
  close: () => void;
}) {
  const [revision, expand] = useState<string | null>(null);
  return (
    <Modal
      title="版本历史"
      description={current.name + ' · ' + envLabel(current.env)}
      closeLabel="关闭版本历史"
      close={close}
      busy={busy}
      wide
    >
      {canEdit && !list.version && <p role="alert">请升级 DevKit 主机后再恢复历史版本。</p>}
      {list.revisions.length ? (
        <div className="vault-history">
          {list.revisions.map((rev) => {
            const key = rev.id || rev.at,
              open = key === revision;
            const restricted = !canReveal && [...current.entries, ...rev.entries].some((entry) => entry.secret);
            return (
              <div key={key}>
                <button className="vault-summary" aria-expanded={open} onClick={() => expand(open ? null : key)}>
                  {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <span>
                    <strong>{new Date(rev.at).toLocaleString('zh-CN', { hour12: false })}</strong> · {rev.by}
                  </span>
                  <span>{rev.count} 项变量</span>
                </button>
                {open && (
                  <div className="vault-details">
                    <div className="ops-toolbar">
                      <span>{restricted && canEdit ? '恢复此版本需要敏感值查看权限。' : '敏感值已掩码'}</span>
                      {canEdit && (
                        <button
                          className="secondary-button"
                          disabled={busy || !list.version || !rev.id || restricted}
                          onClick={() => void restore(rev)}
                        >
                          <RotateCcw size={14} />
                          恢复此版本
                        </button>
                      )}
                    </div>
                    {rev.entries.map((entry, i) => (
                      <div className="vault-snapshot" key={i}>
                        <code>{entry.key}</code>
                        <code>{maskedValue(entry)}</code>
                        {entry.note && <span>{entry.note}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="ops-empty">暂无历史版本快照。</div>
      )}
    </Modal>
  );
}
