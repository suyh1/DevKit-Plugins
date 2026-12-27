import FloatingDetails from 'devkit:FloatingDetails';
import { Copy, Download } from 'devkit:icons';
import { parseCsv } from 'devkit:practical';
import type { ReactNode } from 'react';
import type { TextDesk } from './tool-types';

export function reportRows(csv: string) {
  return csv ? parseCsv(csv, ',', true, Number.MAX_SAFE_INTEGER).slice(1) : [];
}

export function OutputActions({
  desk,
  label,
  download = '下载结果',
  children,
}: {
  desk: TextDesk;
  label: string;
  download?: string;
  children?: ReactNode;
}) {
  if (!desk.ready) return null;
  return (
    <div className="rp-line tr-actions">
      <button type="button" className="text-button" title="复制结果" onClick={() => desk.copy(desk.task.output)}>
        <Copy size={14} aria-hidden />
        {label}
      </button>
      <FloatingDetails className="tr-transfer" panelTitle="下载与发送">
        <summary>下载与发送</summary>
        <div className="rp-line">
          <button type="button" className="secondary-button" title="导出结果文件" onClick={desk.download}>
            <Download size={14} aria-hidden />
            {download}
          </button>
          {children}
          {desk.resultRouting}
        </div>
      </FloatingDetails>
    </div>
  );
}

export function SelectMode<T extends string>({
  choices,
  active,
  label,
  change,
  disabled,
}: {
  choices: readonly (readonly [T, ReactNode])[];
  active: T;
  label: string;
  change: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <nav className="tr-modes" aria-label={label}>
      {choices.map(([value, description]) => (
        <button
          className="text-button"
          type="button"
          key={value}
          aria-pressed={active === value}
          disabled={disabled}
          onClick={() => change(value)}
        >
          {description}
        </button>
      ))}
    </nav>
  );
}

import { useEffect, useState } from 'devkit:react';
import { Upload } from 'devkit:icons';
import type { TextRole } from './tool-types';

type SourceSide = 'input' | 'target';
type Entry = { title: string; meta?: ReactNode; pinned?: boolean };

export function useSources(desk: TextDesk, main: Entry, second?: Entry) {
  const { fileName, options: o } = desk.task;
  const [opened, setOpened] = useState<SourceSide>();
  useEffect(() => {
    if (!desk.ready) setOpened(undefined);
  }, [desk.ready]);
  function reveal(side: SourceSide, offset?: number) {
    setOpened(side);
    requestAnimationFrame(() => desk.focusDocument(side, offset));
  }
  function visible(side: SourceSide) {
    return !desk.ready || desk.maximized === side || opened === side;
  }
  function file(side: SourceSide, entry: Entry) {
    const name = side === 'input' ? fileName : o.targetFileName;
    return (
      <button
        type="button"
        key={side}
        className="report-card"
        aria-expanded={entry.pinned ? undefined : opened === side}
        onClick={() => (!entry.pinned && opened === side ? setOpened(undefined) : reveal(side))}
      >
        <Upload size={17} aria-hidden />
        <span>
          <strong title={name}>{name || entry.title}</strong>
          <small>
            {name ? entry.title : ''}
            {name && entry.meta ? ' · ' : ''}
            {entry.meta}
          </small>
        </span>
        <span>{entry.pinned ? '定位原文' : opened === side ? '收起' : '查看原文'}</span>
      </button>
    );
  }
  const strip = desk.ready && !desk.maximized && (
    <div className="tr-files">
      {file('input', main)}
      {second && file('target', second)}
    </div>
  );
  function onShow(role: TextRole) {
    if (role === 'output') return;
    if (desk.ready) setOpened(role);
  }
  return { strip, reveal, visible, onShow, hide: () => setOpened(undefined) };
}

export function DataActions({
  desk,
  label = '复制全部',
  exportLabel = '导出 CSV',
}: {
  desk: TextDesk;
  label?: string;
  exportLabel?: string;
}) {
  if (!desk.ready) return null;
  return (
    <div className="rp-line tr-actions">
      <button className="text-button" type="button" title="复制结果" onClick={() => desk.copy(desk.task.output)}>
        <Copy size={14} aria-hidden />
        {label}
      </button>
      <button className="secondary-button" type="button" title="导出结果文件" onClick={desk.download}>
        <Download size={14} aria-hidden />
        {exportLabel}
      </button>
      {desk.resultRouting}
    </div>
  );
}
