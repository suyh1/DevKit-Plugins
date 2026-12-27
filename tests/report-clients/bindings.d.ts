// Public bindings used by these tools. The isolated type check must also run
// on checkouts without a host repository or a desktop runtime.
declare module 'devkit:react' {
  export { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
}
declare module 'devkit:icons' {
  export { ArrowRight, Copy, Download, Upload, X } from 'lucide-react';
}
declare module 'devkit:files' {
  export function saveText(
    text: string,
    name: string,
    notify?: (message: string, kind: 'success' | 'info') => void,
  ): Promise<string>;
}
declare module 'devkit:practical' {
  export function parseCsv(
    value: string,
    delimiter: string,
    preserveBlankRecords?: boolean,
    maxRows?: number,
  ): string[][];
}
declare module 'devkit:motion-primitives' {
  export function copyText(text: string): Promise<void>;
}
declare module 'devkit:TextControl' {
  export const TextInput: React.ComponentType<React.ComponentPropsWithRef<'input'> & { embedded?: boolean }>;
}
declare module 'devkit:Motion' {
  export const MotionButton: React.ComponentType<React.ButtonHTMLAttributes<HTMLButtonElement>>;
  export const MotionDetails: React.ComponentType<React.DetailsHTMLAttributes<HTMLDetailsElement>>;
}
declare module 'devkit:FloatingDetails' {
  const FloatingDetails: React.ComponentType<
    React.DetailsHTMLAttributes<HTMLDetailsElement> & { panelTitle?: string }
  >;
  export default FloatingDetails;
}
