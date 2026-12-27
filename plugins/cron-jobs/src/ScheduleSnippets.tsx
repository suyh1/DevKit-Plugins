import { useState } from 'react';
import { Copy } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { Modal } from 'devkit:v1/forms';
import { copyText } from 'devkit:v1/clipboard';
import type { CronJob } from './cron-view';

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

export default function ScheduleSnippets({
  job,
  values,
  close,
}: {
  job: CronJob;
  values: Record<string, string>;
  close: () => void;
}) {
  const [platform, select] = useState('cron');
  const current = targets.find((option) => option.value === platform)!;
  const [status, setStatus] = useState('');
  async function copy(key: string, name: string) {
    try {
      await copyText(values[key]);
      setStatus('已复制 ' + current.label + ' · ' + name);
    } catch (error) {
      setStatus((error as Error).message);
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
          select(v);
          setStatus('');
        }}
      />
      {current.files.map(([key, name]) => (
        <section key={key}>
          <div className="ops-toolbar">
            <strong>{name}</strong>
            <button type="button" disabled={!values[key]} className="secondary-button" onClick={() => void copy(key, name)}>
              <Copy size={14} />
              复制
            </button>
          </div>
          <pre tabIndex={0} className="ops-pre">
            {values[key] || '无可用片段'}
          </pre>
        </section>
      ))}
    </Modal>
  );
}
