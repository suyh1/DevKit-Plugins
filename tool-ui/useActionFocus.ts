import { useLayoutEffect, useRef } from 'react';

/** Restore focus after the operation unlocks its control. Keep any newer user focus. */
export function useActionFocus(locked: boolean) {
  const pending = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const target = pending.current;
    if (!target || locked) return;
    pending.current = null;
    const doc = target.ownerDocument;
    if (target.isConnected && doc.activeElement === doc.body && !target.matches(':disabled')) {
      target.focus({ preventScroll: true });
    }
  });
  return (target: Element | null = document.activeElement) => {
    pending.current = target instanceof HTMLElement ? target : null;
  };
}
