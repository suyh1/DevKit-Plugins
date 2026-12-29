import { useRef, useState } from 'react';
import { Copy } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { Modal } from 'devkit:v1/forms';
import { copyText } from 'devkit:v1/clipboard';
import type { CronJob } from './cron-view';

export type Snippets = {
  unavailable?: Record<string, string>;
  [key: string]: string | Record<string, string> | undefined;
};

const targets = [
  { label: 'crontab', value: 'cron', files: [['linuxCron', 'Linux crontab']] },
  {
    label: 'systemd',
    value: 'systemd',
    files: [
      ['systemdService', '服务 · .service'],
      ['systemdTimer', '计时器 · .timer'],
    ],
  },
  { label: 'Windows', value: 'win', files: [['windowsSchtasks', '任务计划 · schtasks']] },
  { label: 'macOS', value: 'mac', files: [['macosLaunchd', 'launchd · .plist']] },
];

export default function ScheduleSnippets({ job, values, close }: { job: CronJob; values: Snippets; close: () => void }) {
  const [platform, select] = useState('cron');
  const current = targets.find((option) => option.value === platform)!;
  const [status, setStatus] = useState('');
  const version = useRef(0);
  async function copy(text: string, name: string) {
    const epoch = ++version.current;
    try {
      await copyText(text);
      if (epoch === version.current) setStatus('已复制 ' + current.label + ' · ' + name);
    } catch (error) {
      if (epoch === version.current) setStatus((error as Error).message);
    }
  }
  return (
    <Modal
      title="四平台系统级定时任务片段"
      closeLabel="关闭"
      close={close}
      wide
      className="cron-export"
      footer={
        <footer>
          <span role="status">{status}</span>
          <button type="button" className="secondary-button" onClick={close}>
            关闭
          </button>
        </footer>
      }
    >
      <strong>
        {job.name} · {job.project || job.schedule}
      </strong>
      <SegmentedControl
        label="系统片段平台"
        options={targets}
        value={platform}
        onChange={(v) => {
          version.current++;
          select(v);
          setStatus('');
        }}
      />
      {current.files.map(([key, name]) => {
        const value = values[key];
        const reason = values.unavailable?.[key];
        // Older services returned prose in the same field as executable text.
        const text = values.unavailable && !reason && typeof value === 'string' ? value : '';
        return (
          <section key={key}>
            <div className="ops-toolbar">
              <strong>{name}</strong>
              {text && (
                <button type="button" className="secondary-button" onClick={() => void copy(text, name)}>
                  <Copy size={14} />
                  复制{name}
                </button>
              )}
            </div>
            {text ? (
              <pre tabIndex={0} className="ops-pre">
                {text}
              </pre>
            ) : (
              <p role="status">{reason || '主机未提供可核对的配置，请更新主机插件后重试。'}</p>
            )}
          </section>
        );
      })}
    </Modal>
  );
}
