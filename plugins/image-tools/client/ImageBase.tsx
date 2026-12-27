import { useEffect, useState } from 'devkit:react';
import type { ReactNode } from 'react';
import { copyText } from 'devkit:motion-primitives';
import { MotionButton } from 'devkit:Motion';
import { FileImage, Upload, X, Download } from 'devkit:icons';
import { TextInput } from 'devkit:TextControl';
import SegmentedControl from 'devkit:SegmentedControl';
import meta from '../plugin.json';
import type { FileDesk } from '../../../tool-ui/tool-types';
import { bytes, dimensions, type Dimensions } from './image-view';

type Field = {
  key: string;
  label: string;
  default: string;
  min?: number;
  max?: number;
  entries?: [string, string][];
  hideWhen?: { key: string; value: string };
};
export function definition(id: string) {
  const tool = meta.desktop.find((item) => item.id === id)!;
  return { ...tool, fields: tool.fields as Field[] };
}
type Tool = ReturnType<typeof definition>;
export type Raster = { source: Blob; url: string; size?: Dimensions; error?: string };
export function useRaster(source?: Blob) {
  const [asset, setAsset] = useState<Raster>();
  useEffect(() => {
    if (!source) {
      setAsset(undefined);
      return;
    }
    if (source instanceof File && source.size > 64 * 1024 * 1024) {
      setAsset({ source, url: '', error: '图片不得超过 64 MiB。' });
      return;
    }
    const url = URL.createObjectURL(source);
    const image = new Image();
    image.onload = () => {
      const { naturalWidth: width, naturalHeight: height } = image;
      if (!width || !height || width * height > 24_000_000)
        setAsset({ source, url: '', error: '单幅图片上限为 2400 万像素。' });
      else setAsset({ source, url, size: { width, height } });
    };
    image.onerror = () => setAsset({ source, url: '', error: '无法解码图片，请确认文件格式和内容完整。' });
    image.src = url;
    return () => {
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [source]);
  return asset?.source === source ? asset : undefined;
}

export function Source({
  desk,
  asset,
  label,
  other,
  pair,
  accept = 'image/*',
}: {
  desk: FileDesk;
  asset?: Raster;
  label: string;
  other?: boolean;
  pair?: boolean;
  accept?: string;
}) {
  const { pick, busy } = desk;
  const file = other ? desk.right : desk.file;
  const [hover, over] = useState(false);
  return (
    <div className={'file-source im-source' + (file ? ' im-loaded' : '')} data-drag={hover || undefined}>
      <label
        className="im-pick"
        onDragOver={(event) => {
          event.preventDefault();
          over(!busy);
        }}
        onDragLeave={() => over(false)}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          over(false);
          const [one, two] = Array.from(event.dataTransfer.files);
          if (!busy && one) {
            pick(one, other);
            if (pair && !other && two) pick(two, true);
          }
        }}
      >
        <input
          type="file"
          disabled={busy}
          aria-label={label}
          accept={accept}
          multiple={!!pair && !other}
          onChange={(event) => {
            const [one, two] = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            if (one) {
              pick(one, other);
              if (pair && !other && two) pick(two, true);
            }
          }}
        />
        {file ? (
          <>
            {asset?.url ? <img src={asset.url} alt="" /> : <FileImage size={24} aria-hidden />}
            <div className="im-file-info">
              <span className="file-name" title={file.name}>
                {file.name}
              </span>
              <small>
                {label}
                {asset?.size ? ' · ' + dimensions(asset.size) : ''} · {bytes(file.size)}
              </small>
            </div>
            <span className="im-change">更换</span>
          </>
        ) : (
          <>
            <Upload size={19} aria-hidden />
            <strong>{label}</strong>
            <small>选择或拖入{pair && !other ? '一张或两张图片' : '图片'} · 每张最多 64 MiB</small>
          </>
        )}
      </label>
      {file && (
        <button
          type="button"
          className="icon-button"
          disabled={busy}
          onClick={(event) => {
            const input = event.currentTarget.parentElement?.querySelector('input');
            pick(undefined, other);
            requestAnimationFrame(() => input?.focus());
          }}
          aria-label={'移除' + label}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function Guide({ tool, desk, children }: { tool: Tool; desk: FileDesk; children?: ReactNode }) {
  return (
    <>
      <details
        className="file-guide im-guide"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.stopPropagation();
            event.preventDefault();
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }
        }}
      >
        <summary>说明</summary>
        <div className="file-description">
          {tool.description}
          {children}
          <p>每张图片最多 64 MiB、2400 万像素，文件只在本机处理。</p>
        </div>
      </details>
      {desk.headingActions}
    </>
  );
}

export function Messages({ desk, error }: { desk: FileDesk; error?: string }) {
  const problem = desk.error || error;
  if (problem)
    return (
      <p className="file-error im-message" role="alert">
        {problem}
      </p>
    );
  if (desk.saveMessage)
    return (
      <p className="im-message" role="status">
        {desk.saveMessage}
      </p>
    );
  return null;
}

export function Execute({ desk, tool, disabled }: { desk: FileDesk; tool: Tool; disabled?: boolean }) {
  return (
    <div className="file-run-actions im-row">
      <MotionButton
        className="run-button"
        busy={desk.busy}
        disabled={desk.busy || !desk.file || disabled}
        onClick={desk.run}
      >
        {desk.busy ? '处理中…' : tool.action}
      </MotionButton>
      {desk.busy && (
        <button className="text-button" onClick={desk.cancel}>
          取消
        </button>
      )}
    </div>
  );
}

export function SaveImage({
  desk,
  children,
  disabled = false,
}: {
  desk: FileDesk;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      className="im-save"
      disabled={disabled || desk.busy || !desk.images?.files[desk.selected ?? 0]}
      onClick={desk.download}
    >
      <Download size={15} />
      {children}
    </button>
  );
}

export function Format({ field, desk, value }: { field: Field; desk: FileDesk; value: string }) {
  const choices = field.entries ?? [];
  const change = (v: string) => desk.option(field.key, v);
  return choices.length <= 3 ? (
    <div className="file-format">
      <SegmentedControl
        label={field.label}
        value={value}
        options={choices.map(([value, label]) => ({ value, label }))}
        disabled={desk.busy}
        onChange={change}
      />
    </div>
  ) : (
    <select aria-label={field.label} disabled={desk.busy} value={value} onChange={(e) => change(e.target.value)}>
      {choices.map(([key, label]) => (
        <option value={key} key={key}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function rangeField(desk: FileDesk, field: Field, step = 1) {
  const { key, label, min = 0, max = 1 } = field;
  const value = desk.options[key] ?? field.default;
  const valid =
    value.trim() !== '' &&
    +value >= min &&
    +value <= max &&
    Number.isInteger(Number((Number(value) / step).toFixed(8)));
  const control = (
    <div className="im-row im-range">
      <label>
        <span>{label}</span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          disabled={desk.busy}
          value={valid ? value : field.default}
          onChange={(e) => desk.option(key, step === 1 ? e.target.value : Number(e.target.value).toFixed(2))}
        />
      </label>
      <TextInput
        aria-label={label + '数值'}
        type="number"
        min={min}
        max={max}
        step={step}
        aria-invalid={!valid}
        value={value}
        disabled={desk.busy}
        onChange={(e) => desk.option(key, e.target.value)}
      />
      {!valid && (
        <span role="alert">
          范围 {min}–{max}，步进 {step}
        </span>
      )}
    </div>
  );
  return { valid, value, control };
}

export function CopyInfo({ label, content }: { label: string; content: string }) {
  const [receipt, setReceipt] = useState<{ content: string; ok: boolean }>();
  async function copy() {
    try {
      await copyText(content);
      setReceipt({ content, ok: true });
    } catch {
      setReceipt({ content, ok: false });
    }
  }
  return (
    <div className="im-row im-copy">
      <button className="text-button" onClick={copy}>
        {label}
      </button>
      {receipt?.content === content && (
        <small role={receipt.ok ? 'status' : 'alert'}>{receipt.ok ? '已复制' : '复制失败，请手动选择'}</small>
      )}
    </div>
  );
}
