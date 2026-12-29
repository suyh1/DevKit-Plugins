import { useEffect, useId, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { opsRequest } from 'devkit:v1/operations';

type Port = { path: string; manufacturer?: string };

export default function SerialDevice({
  active,
  path,
  change,
}: {
  active: boolean;
  path: string;
  change: (path: string) => void;
}) {
  const list = useId();
  const [ports, setPorts] = useState<Port[]>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!active) return;
    let live = true;
    setError('');
    setPorts(undefined);
    void opsRequest<{ ports: Port[] }>('protocol-lab', 'list-serial-ports')
      .then((result) => {
        if (live) setPorts(result.ports);
      })
      .catch((reason) => {
        if (live) setError(reason?.message || '读取串口设备失败。');
      });
    return () => {
      live = false;
    };
  }, [active, refresh]);

  return (
    <div className="full ops-field protocol-serial-device">
      <label htmlFor={list + '-path'}>运行 DevKit 的主机上的串口设备</label>
      <div>
        <input
          id={list + '-path'}
          list={list}
          value={path}
          title={path}
          aria-describedby={list + '-status'}
          onChange={(event) => change(event.target.value)}
          onBlur={(event) => {
            event.target.scrollLeft = event.target.scrollWidth;
          }}
          placeholder="COM3 / /dev/ttyUSB0 / /dev/cu.usbserial-*"
        />
        <button
          className="secondary-button"
          type="button"
          aria-label="刷新串口设备"
          onClick={() => setRefresh((count) => count + 1)}
        >
          <RefreshCw size={15} />
          刷新
        </button>
      </div>
      <datalist id={list}>
        {ports?.map((port) => (
          <option key={port.path} value={port.path}>
            {port.manufacturer}
          </option>
        ))}
      </datalist>
      {path.length > 36 && <code>{path}</code>}
      <span id={list + '-status'} role={error ? 'alert' : 'status'}>
        {error ||
          (ports === undefined
            ? '正在读取串口设备…'
            : ports.length
              ? '已发现 ' + ports.length + ' 个串口'
              : '运行主机未检测到串口。请检查主机驱动与设备连接后刷新，也可手填路径并保存端点。')}
      </span>
    </div>
  );
}
