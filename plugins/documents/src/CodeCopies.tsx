import { type RefObject, useLayoutEffect, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy } from 'lucide-react';
import { copyText } from 'devkit:v1/clipboard';

// Keep the copy outside <code>. Syntax highlighting can replace its contents
// without changing the original selection or including UI text in a copy.
export function CodeCopies({ root, html }: { root: RefObject<HTMLDivElement | null>; html: string }) {
  const [blocks, setBlocks] = useState<{ pre: HTMLElement; value: string }[]>([]);
  useLayoutEffect(() => {
    setBlocks(
      Array.from(root.current?.querySelectorAll('pre > code') ?? [], (code) => ({
        pre: code.parentElement!,
        value: (code.textContent ?? '').replace(/\n$/, ''),
      })),
    );
  }, [root, html]);
  return blocks.map(({ pre, value }, index) =>
    createPortal(<CopySample value={value} index={index + 1} />, pre, String(index)),
  );
}

function CopySample({ value, index }: { value: string; index: number }) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const id = setTimeout(() => setStatus(''), 2500);
    return () => clearTimeout(id);
  }, [status]);
  const label = '复制第 ' + index + ' 个示例';
  return (
    <button
      className="icon-button kb-copy-sample"
      type="button"
      title={status || label}
      aria-label={label}
      onClick={() =>
        void copyText(value).then(
          () => setStatus('已复制'),
          () => setStatus('请选中代码手动复制'),
        )
      }
    >
      {status === '已复制' ? <Check size={16} /> : <Copy size={16} />}
      <span role="status">{status}</span>
    </button>
  );
}
