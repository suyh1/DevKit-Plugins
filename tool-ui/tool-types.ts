import type { ComponentType, ReactNode } from 'react';
import type { FileReport, Opt } from '../sdk/tool';

export type FileDesk<Details = unknown> = {
  file?: File;
  right?: File;
  choices: string[];
  columnNames: string[];
  options: Opt;
  option(key: string, value: string): void;
  text(key: string, label: string, example?: string): ReactNode;
  select(key: string, label: string, values: string[], fallback: string): ReactNode;
  report?: FileReport & { details?: Details };
  images?: {
    details?: Details;
    summary: string;
    files: { name: string; blob: Blob }[];
    text?: string;
    selected?: number;
  };
  selected?: number;
  selectResult?(index: number): void;
  busy: boolean;
  error: string;
  saveMessage: string;
  headingActions?: ReactNode;
  pick(file?: File, other?: boolean): void;
  run(): void;
  cancel(): void;
  download(): void;
  copy(): void;
  onOpen?(id: string): void;
};

// Older hosts can pass these smaller props without knowing about a desk.
export type FileControls = Pick<
  FileDesk,
  'file' | 'choices' | 'columnNames' | 'options' | 'option' | 'text' | 'select'
>;
export type ReportData = { text: string; source: string; options: Opt };

export type TextRole = 'input' | 'output' | 'target';
type Task = {
  id: string;
  input: string;
  output: string;
  options: Opt;
  fileName?: string;
  encoding?: string;
  revision?: number;
  status: string;
  error?: string;
};
export type TextDesk = {
  Frame: ComponentType<{
    children: ReactNode;
    inputLabel?: string;
    outputLabel: string;
    settings?: ReactNode;
    commands?: ReactNode;
    inputExtra?: ReactNode;
    extra?: ReactNode;
    second?: string;
    secondAccept?: string;
    accept?: string;
    allowLayout?: boolean;
    inlineRun?: boolean;
    inlineSample?: boolean;
    runFirst?: boolean;
    showRouting?: boolean;
    recipes?: boolean;
    hidePrevious?: boolean;
    undoInMenu?: boolean;
    footer?: ReactNode;
    help?: ReactNode;
    problem?: ReactNode;
    description?: ReactNode;
    onShow?: (side: TextRole) => boolean | void;
  }>;
  Code: ComponentType<{
    side: TextRole;
    title: ReactNode;
    language?: string;
    highlight?: number;
    marks?: { from: number; to: number; active?: boolean; empty?: boolean }[];
    highlightEnd?: number;
    onCursor?: (from: number, to: number, line: number) => void;
    actions?: ReactNode;
    label?: string;
    placeholder?: string;
    hidden?: boolean;
    footer?: ReactNode;
    copyLabel?: string;
    heading?: ReactNode;
    body?: ReactNode;
    subtitle?: ReactNode;
    regionName?: string;
    hideTools?: boolean;
    readOnly?: boolean;
    value?: string;
    onChange?: (value: string) => void;
    extraClass?: string;
    preserveLineEndings?: boolean;
  }>;
  Pair: ComponentType<{
    children: ReactNode;
    single?: boolean;
    initialRatio?: number;
    minWidth?: number;
    className?: string;
  }>;
  task: Task;
  ready: boolean;
  busy: boolean;
  narrow: boolean;
  width: number;
  maximized?: TextRole;
  copy(text: string): Promise<void>;
  edit(patch: Partial<Task>, run?: boolean): void;
  option(patch: Opt, run?: boolean): void;
  focusDocument(role: TextRole, offset?: number): void;
  options: ReactNode;
  openInput?(): void;
  onSample?(): void;
  renderOptions?(fields: string[]): ReactNode;
  largeReport?: ReactNode;
  run?: ReactNode;
  status?: ReactNode;
  resultRouting?: ReactNode;
  routes?: Array<{ id: string; name: string; send(): void }>;
  download(): void;
  onNotice(message: string, kind?: 'info' | 'error' | 'success'): void;
};

// Optional workbench props and entry points. The host supplies enabled
// workspaces from this package only. Opening one carries no task data.
export type WorkbenchProps = {
  task: Task;
  initialImage?: File;
  headingActions?: ReactNode;
  relatedWorkspaces?: Array<{ id: string; name: string; open(): void }>;
  onEdit(patch: Partial<Task>): void;
  onRun(): void;
  onCancel(): void;
  onNotice(message: string, kind?: 'info' | 'error' | 'success'): void;
};

export type ToolClientViews<Details = unknown> = {
  Document?: ComponentType<TextDesk>;
  file?: { Workbench?: ComponentType<FileDesk<Details>> };
  Workbench?: ComponentType<WorkbenchProps>;
  inlineControls?: boolean;
  directory?: { section: string; position?: number; purpose?: string };
};
