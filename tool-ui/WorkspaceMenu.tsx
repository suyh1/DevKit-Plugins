import { useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import './WorkspaceMenu.css';

type Choice = { label: string; icon?: ReactNode; danger?: boolean; run: () => void; disabled?: boolean };

// Keep the trigger and popover together in the plugin surface, including
// inside a scrollable card. The host provides the popover polyfill.
export default function WorkspaceMenu({
  label,
  title,
  items,
  disabled,
  icon,
}: {
  label: string;
  title?: string;
  items: Choice[];
  disabled?: boolean;
  icon?: ReactNode;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, toggle] = useState(false);
  function buttons() {
    return [...(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
  }
  function close() {
    menu.current?.hidePopover?.();
    trigger.current?.focus({ preventScroll: true });
  }
  function show(last = false) {
    const panel = menu.current,
      opener = trigger.current;
    if (!panel || !opener || disabled) return;
    const box = opener.getBoundingClientRect();
    panel.showPopover();
    const { width, height } = panel.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(innerWidth - width - 8, box.right - width)) + 'px';
    panel.style.top = Math.max(8, box.bottom + height + 12 > innerHeight ? box.top - height - 5 : box.bottom + 5) + 'px';
    buttons()
      .at(last ? -1 : 0)
      ?.focus({ preventScroll: true });
  }
  return (
    <div className="ops-choice">
      <button
        type="button"
        ref={trigger}
        className="secondary-button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={id}
        aria-haspopup="menu"
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            show(event.key === 'ArrowUp');
          }
        }}
        onClick={() => (menu.current?.matches(':popover-open') ? close() : show())}
      >
        {icon}
        {label}
        <ChevronDown size={14} />
      </button>
      <div
        className="ops-choice-menu"
        popover="auto"
        role="menu"
        aria-label={label}
        id={id}
        ref={menu}
        onToggle={(event) => toggle(event.currentTarget.matches(':popover-open'))}
        onKeyDown={(event) => {
          const { key } = event;
          if (key === 'Tab') {
            close();
            return;
          }
          if (!['ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape'].includes(key)) return;
          event.preventDefault();
          event.stopPropagation();
          if (key === 'Escape') return close();
          const rows = buttons(),
            i = rows.indexOf(document.activeElement as HTMLButtonElement);
          rows[
            key === 'Home' ? 0 : key === 'End' ? rows.length - 1 : (i + (key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length
          ]?.focus();
        }}
      >
        {title && <strong role="presentation">{title}</strong>}
        {items.map((item) => (
          <button
            key={item.label}
            tabIndex={-1}
            disabled={item.disabled}
            data-danger={item.danger}
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              item.run();
            }}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}
