import './workspace.css';
import BoardThumbnail from './BoardThumbnail';
import type { ReactNode } from 'react';
import { OptionalPanel } from 'devkit:v1/forms';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import { TextInput } from 'devkit:v1/TextControl';
import { useCallback, useEffect, useLayoutEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { collab, useLive, useCollabList, useOperation, type PageProps } from 'devkit:v1/collaboration';
import {
  compactStroke,
  mergeBoard,
  type BoardEdit,
  drawMark,
  prepareScreenshot,
  type Board,
  type BoardInfo,
  type Brush,
  type Point,
} from './board-canvas';
import { ResourceLink, openWorkspaceLink, useWorkspaceResource } from 'devkit:v1/navigation';
import { useConfirmation } from 'devkit:v1/Confirmation';
import {
  ArrowUpRight,
  Pencil,
  Square,
  Circle,
  Type,
  PanelsTopLeft,
  ImagePlus,
  Plus,
  FolderOpen,
  ChevronDown,
  Download,
  Scan,
  Undo2,
  Image as ImageIcon,
  Search,
} from 'lucide-react';
import { saveBlob } from 'devkit:v1/files';

const brushIcons = { pen: Pencil, rect: Square, ellipse: Circle, arrow: ArrowUpRight, text: Type };
const inks = [
  ['#25436c', '深蓝'],
  ['#2278de', '蓝'],
  ['#dc384b', '红'],
  ['#ee931f', '橙'],
  ['#189361', '绿'],
];
const tools: Record<Brush['tool'], string> = {
  pen: '画笔',
  rect: '矩形',
  ellipse: '椭圆',
  arrow: '箭头',
  text: '文字',
};
const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : undefined;

function BoardName({ name }: { name: string }) {
  // Keep distinguishing suffixes visible, including complete user-perceived characters.
  const characters = segmenter ? Array.from(segmenter.segment(name), part => part.segment) : Array.from(name);
  return (
    <strong title={name}>
      {characters.length > 6 && <span>{characters.slice(0, -6).join('')}</span>}
      <span>{characters.slice(-6).join('')}</span>
    </strong>
  );
}

type BoardUpdate = { id: string; revision: number; updatedAt: number };

function useBoardUpdates(visible: boolean, boards?: BoardInfo[]) {
  const [times, setTimes] = useState<Map<string, BoardUpdate>>();
  const revisions = visible && boards?.map(board => board.id + ':' + board.revision).join(',');
  useEffect(() => {
    let current = true;
    setTimes(undefined);
    if (!revisions) return;
    void collab<{ updates?: BoardUpdate[] }>('whiteboard', 'list', { view: 'updates' })
      .then(({ updates }) => {
        if (current && updates?.length) setTimes(new Map(updates.map(item => [item.id, item])));
      })
      .catch(() => { /* The original creation time remains available offline. */ });
    return () => { current = false; };
  }, [revisions]);
  return times;
}

function BoardTime({ board, update }: { board: BoardInfo; update?: BoardUpdate }) {
  const updated = update?.revision === board.revision ? update?.updatedAt : undefined;
  const stamp = updated ?? board.created;
  if (stamp == null) return <span> · 更新时间未知</span>;
  const date = new Date(stamp);
  if (!Number.isFinite(date.valueOf())) return <span> · 更新时间未知</span>;
  const changed = updated != null && updated !== board.created;
  const title = updated == null
    ? '当前版本的更新时间未知，仅显示创建时间'
    : '新建、重命名、添加或移除标注后更新';
  return (
    <time dateTime={date.toISOString()} title={title}>
      {changed ? '更新于' : '创建于'} {date.toLocaleString()}
    </time>
  );
}

export function ScreenshotBoard({ active, edit }: PageProps) {
  const list = useCollabList<BoardInfo>('whiteboard', active);
  const resource = useWorkspaceResource('whiteboard');
  const library = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const anchor = useRef({ index: 0, scroll: 0 });
  const goToTitle = useRef('');
  const libraryButton = useRef<HTMLButtonElement>(null);
  const fallbackFocus = useRef(false);
  const previousSelection = useRef<string | undefined>(undefined);
  const selected = list.value?.some((row) => row.id === resource) ? resource : undefined;
  function enterBoard(id: string) {
    goToTitle.current = id;
    anchor.current.index = Math.max(0, list.value?.findIndex((row) => row.id === id) ?? 0);
    setLibraryOpen(false);
    openWorkspaceLink('whiteboard', id);
  }
  const [aspect, setAspect] = useState('landscape');
  const previewId = useId();
  const blankSize =
    aspect === 'portrait'
      ? { width: 800, height: 1280 }
      : aspect === 'square'
        ? { width: 1024, height: 1024 }
        : { width: 1280, height: 800 };
  const [libraryOpen, setLibraryOpen] = useState(false);
  const updates = useBoardUpdates(active && (!selected || libraryOpen), list.value);
  const [title, setTitle] = useState(''),
    [query, setQuery] = useState('');
  const picker = useRef<HTMLInputElement>(null),
    op = useOperation();
  const matches = list.value?.filter((board) => board.name.toLowerCase().includes(query.toLowerCase()));
  useLayoutEffect(() => {
    const position = list.value?.findIndex((board) => board.id === selected) ?? -1;
    if (position >= 0) anchor.current.index = position;
  }, [selected, list.value]);
  useLayoutEffect(() => {
    if (!active) return;
    if (libraryOpen && !selected) {
      setLibraryOpen(false);
      return;
    }
    if (selected) fallbackFocus.current = false;
    else if (previousSelection.current) fallbackFocus.current = true;
    let target: HTMLElement | null | undefined;
    if (libraryOpen) {
      const index = library.current?.querySelector<HTMLElement>('.board-rows');
      if (index) index.scrollTop = anchor.current.scroll;
      target =
        Array.from(index?.querySelectorAll<HTMLButtonElement>('[data-board-id]') || []).find(
          (el) => el.dataset.boardId === selected,
        ) ||
        index?.querySelector('button') ||
        library.current?.querySelector('input');
    } else if (!selected && fallbackFocus.current) {
      const index = library.current?.querySelector<HTMLElement>('.board-rows');
      if (index) index.scrollTop = anchor.current.scroll;
      const rows = index?.querySelectorAll<HTMLButtonElement>('[data-board-id]');
      target = rows?.length
        ? rows[Math.min(rows.length - 1, anchor.current.index)]
        : root.current?.querySelector('.board-index input, .board-drop-start, .board-waiting');
    } else if (selected && goToTitle.current === selected) {
      target = root.current?.querySelector('.board-name h2');
    }
    previousSelection.current = selected;
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      if (!target.isConnected) return;
      target.focus({ preventScroll: true });
      if (!selected) fallbackFocus.current = false;
      target.scrollIntoView({ block: 'nearest' });
      if (!libraryOpen && goToTitle.current === selected) goToTitle.current = '';
    });
    return () => cancelAnimationFrame(frame);
  }, [active, selected, resource, libraryOpen, list.value?.length]);
  function create(file?: File) {
    if (!edit) return;
    void op.run(async () => {
      const image = file ? await prepareScreenshot(file) : blankSize;
      const board = await collab<BoardInfo>('whiteboard', 'create', {
        ...image,
        name: title.trim() || file?.name || '未命名白板',
      });
      setTitle('');
      await list.refresh();
      enterBoard(board.id);
    });
  }
  const libraryToggle = (
    <div className="board-library-bar">
      <button
        ref={libraryButton}
        aria-expanded={libraryOpen}
        aria-controls={libraryOpen ? 'board-library-panel' : undefined}
        onClick={() => setLibraryOpen(!libraryOpen)}
      >
        <FolderOpen size={16} />
        画板库 <span className="collab-count">{list.value?.length ?? 0}</span>
        <ChevronDown size={14} />
      </button>
    </div>
  );
  const creation = (
    <div className="board-create">
      <h2 className="section-title">
        <PanelsTopLeft />
        {selected ? '新建画板' : '画板库'}
      </h2>
      <button className="file-pick-button board-drop-start" disabled={op.busy} onClick={() => picker.current?.click()}>
        <ImagePlus size={24} />
        <strong>从截图新建</strong>
        <small>选择、拖入或粘贴 PNG、JPEG、WebP · 最大 24 MiB</small>
      </button>
      <label>
        画板名称（可选）
        <TextInput
          aria-label="新画板名称"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={100}
          placeholder="默认使用截图文件名或未命名白板"
        />
      </label>
      <details className="board-blank-options">
        <summary>新建空白画板</summary>
        <label className="board-ratio">
          空白画板比例
          <select
            aria-label="空白画板比例"
            aria-describedby={previewId}
            value={aspect}
            onChange={(e) => setAspect(e.target.value)}
          >
            <option value="landscape">横屏</option>
            <option value="square">方形</option>
            <option value="portrait">竖屏</option>
          </select>
          <span className="board-size-preview" id={previewId}>
            <i aria-hidden="true" style={{ aspectRatio: blankSize.width / blankSize.height }} />
            {blankSize.width} × {blankSize.height} 像素
          </span>
        </label>
        <button disabled={op.busy} onClick={() => create()}>
          <Plus size={17} />
          创建空白画板
        </button>
      </details>
      <input
        ref={picker}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          if (e.target.files?.[0]) create(e.target.files[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
  return (
    <div
      ref={root}
      className="board-layout"
      data-library={libraryOpen || undefined}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files[0]) create(e.dataTransfer.files[0]);
      }}
      onPaste={(e) => {
        if (e.clipboardData.files[0]) {
          e.preventDefault();
          create(e.clipboardData.files[0]);
        }
      }}
    >
      {(op.message || list.error) && (
        <div role="status" className="board-feedback">
          {list.error || op.message}
          {list.error && (
            <button className="secondary-button" onClick={() => void list.refresh()}>
              重新读取画板
            </button>
          )}
        </div>
      )}
      {((!selected && (edit || !!list.value?.length)) || libraryOpen) && (
        <OptionalPanel open={libraryOpen} title="画板列表" close={() => setLibraryOpen(false)}>
          <aside
            ref={library}
            id="board-library-panel"
            className="board-library"
            onKeyDown={(event) => {
              if (libraryOpen && event.key === 'Escape' && !event.defaultPrevented) {
                event.preventDefault();
                setLibraryOpen(false);
                requestAnimationFrame(() => libraryButton.current?.focus());
              }
            }}
          >
            {!!list.value?.length && (
              <div className="board-index">
                <h2>
                  已有画板{' '}
                  <small>
                    {matches?.length} / {list.value.length}
                  </small>
                </h2>
                <label className="collab-search">
                  <Search size={16} />
                  <TextInput
                    aria-label="查找白板"
                    placeholder="查找白板"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <div
                  className="board-rows"
                  onScroll={(event) => {
                    anchor.current.scroll = event.currentTarget.scrollTop;
                  }}
                >
                  {matches?.map((b) => (
                    <button
                      className="collab-record"
                      aria-pressed={b.id === selected}
                      data-board-id={b.id}
                      key={b.id}
                      onClick={() => enterBoard(b.id)}
                    >
                      <BoardThumbnail board={b} active={active} />
                      <BoardName name={b.name} />
                      <small>
                        {b.image ? '截图' : b.width === b.height ? '方形' : b.width > b.height ? '横屏' : '竖屏'} · {b.width}{' '}
                        × {b.height} · {b.count ?? 0} 个标注
                        <BoardTime board={b} update={updates?.get(b.id)} />
                      </small>
                    </button>
                  ))}
                </div>
                {!!list.value?.length && !matches?.length && (
                  <p className="collab-muted" role="status">
                    没有匹配的画板。
                  </p>
                )}
              </div>
            )}
            {edit &&
              (selected ? (
                <details className="board-add">
                  <summary>新建画板</summary>
                  {creation}
                </details>
              ) : (
                creation
              ))}
          </aside>
        </OptionalPanel>
      )}
      {selected ? (
        <BoardEditor
          key={selected}
          libraryToggle={libraryToggle}
          name={list.value?.find((b) => b.id === selected)?.name}
          id={selected}
          active={active}
          edit={edit}
          refreshList={list.refresh}
        />
      ) : (
        !edit &&
        !list.error &&
        !list.value?.length && (
          <div tabIndex={-1} className="board-waiting">
            <ImageIcon size={36} />
            <strong>{list.value ? '等待共享画板' : '正在读取画板…'}</strong>
          </div>
        )
      )}
    </div>
  );
}
function brushBounds(brush: Brush): [number, number, number, number] {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const [x, y] of brush.points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  const pad = brush.width + 2 + (brush.tool === 'arrow' ? Math.max(12, brush.width * 4) : 0);
  return [left - pad, top - pad, right - left + pad * 2, bottom - top + pad * 2];
}
function BoardEditor({
  id,
  name,
  active,
  edit,
  refreshList,
  libraryToggle,
}: PageProps & { libraryToggle: ReactNode; id: string; name?: string; refreshList: () => Promise<void> }) {
  const cache = useRef<Board | undefined>(undefined);
  const load = useCallback(async () => {
    const prior = cache.current;
    const result = await collab<Board | BoardEdit | null>('whiteboard', 'read', {
      id,
      revision: prior?.revision,
      delta: true,
    });
    const board = mergeBoard(prior, result);
    if (board && (!cache.current || board.revision >= cache.current.revision)) cache.current = board;
    return cache.current;
  }, [id]);
  const live = useLive(active, load, 850),
    board = live.value;
  const [image, setImage] = useState<HTMLImageElement>(),
    [imageError, setImageError] = useState('');
  const [tool, setTool] = useState<Brush['tool']>('pen'),
    [color, setColor] = useState('#dc384b'),
    [width, setWidth] = useState(4),
    [text, setText] = useState('');
  const [preview, setPreview] = useState<Brush & { committedId?: string }>(),
    [history, setHistory] = useState<string[]>([]),
    [zoom, setZoom] = useState(false);
  const [recordPreference, setRecordPreference] = useState<boolean>();
  const [wide, setWide] = useState(false);
  const frameHost = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!frameHost.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWide(entry.contentRect.width >= 1060);
    });
    observer.observe(frameHost.current);
    return () => observer.disconnect();
  }, []);
  const recordsOpen = !!board?.marks.length && (recordPreference ?? wide);
  useEffect(() => setRecordPreference(undefined), [wide]);
  const [logOpen, setLogOpen] = useState(false);
  const [recordLimit, setRecordLimit] = useState(100);
  const [logLimit, setLogLimit] = useState(100);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(refreshTimer.current), [id, active]);
  const frame = useRef<number | null>(null);
  const committed = useRef<HTMLCanvasElement | null>(null);
  const previousBounds = useRef<[number, number, number, number] | null>(null);
  const repaint = useRef<() => void>(() => {});
  function cancelFrame() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    comparison.current = null;
  }
  function schedulePreview() {
    if (frame.current === null)
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        if (comparison.current !== null) {
          setSplit(comparison.current);
          comparison.current = null;
        } else repaint.current();
      });
  }
  useLayoutEffect(() => {
    if (!edit || !active) {
      stroke.current = null;
      setPreview(undefined);
    }
    return cancelFrame;
  }, [active, edit]);
  const recordButton = useRef<HTMLButtonElement>(null),
    records = useRef<HTMLElement>(null);
  const openedByKeyboard = useRef(false);
  const olderEntry = useRef<'marks' | number | null>(null);
  useLayoutEffect(() => {
    const requested = olderEntry.current;
    olderEntry.current = null;
    if (requested === null) return;
    const row =
      requested === 'marks'
        ? records.current?.querySelector<HTMLButtonElement>('button[data-mark]')
        : records.current?.querySelectorAll<HTMLElement>('.board-log-list .collab-log')[requested];
    row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
  }, [recordLimit, logLimit]);
  const [selectedMark, setSelectedMark] = useState('');
  const [compare, setCompare] = useState(false),
    [split, setSplit] = useState(50);
  const [decodeAttempt, setDecodeAttempt] = useState(0);
  const comparePointer = useRef<number | null>(null);
  const comparison = useRef<number | null>(null);
  function queueSplit(value: number) {
    comparison.current = value;
    schedulePreview();
  }
  const [rename, setRename] = useState<string>();
  const textField = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null),
    stroke = useRef<{ pointer: number; brush: Brush } | null>(null);
  const confirm = useConfirmation(),
    op = useOperation();
  const logAfterErase = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (logAfterErase.current === null || op.busy) return;
    const index = logAfterErase.current;
    logAfterErase.current = null;
    if (!records.current || !recordsOpen || !logOpen || document.activeElement !== document.body) return;
    const entries = records.current.querySelectorAll<HTMLElement>('.board-log-list .collab-log');
    entries[Math.min(index, entries.length - 1)]?.focus();
  }, [op.busy, recordsOpen, logOpen, board?.revision]);
  useEffect(() => {
    if (!active || !board?.image || image) return;
    let alive = true;
    void collab<string>('whiteboard', 'image', { id })
      .then(async (data) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        if (alive) {
          setImage(img);
          setImageError('');
        }
      })
      .catch((e) => {
        if (alive) setImageError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [id, board?.image, active, image, decodeAttempt]);
  function drawBoard(ctx: CanvasRenderingContext2D, board: Board, image?: HTMLImageElement) {
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, board.width, board.height);
    if (image) ctx.drawImage(image, 0, 0);
    for (const mark of board.marks) drawMark(ctx, mark);
  }
  useLayoutEffect(() => {
    committed.current = null;
    repaint.current = () => {};
    previousBounds.current = null;
    if (!active || !board) return;
    const ctx = canvas.current?.getContext('2d', { willReadFrequently: true });
    if (ctx) drawBoard(ctx, board, image);
  }, [active, board, image]);
  useLayoutEffect(() => {
    if (!active || !board || !canvas.current) return;
    const surface = canvas.current;
    const ctx = surface.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    // Keep the committed pixels only while a temporary overlay is visible.
    // The visible canvas remains the authoritative composite for pixel reads.
    if (!preview && !compare && !selectedMark) {
      if (committed.current) ctx.drawImage(committed.current, 0, 0);
      committed.current = null;
      previousBounds.current = null;
      repaint.current = () => {};
      return;
    }
    if (!committed.current) {
      const copy = document.createElement('canvas');
      copy.width = board.width;
      copy.height = board.height;
      const context = copy.getContext('2d', { willReadFrequently: true });
      if (!context) return;
      context.drawImage(surface, 0, 0);
      committed.current = copy;
    }
    const base = committed.current;
    const selected = board.marks.find((mark) => mark.id === selectedMark);
    const pending = preview && !board.marks.some((mark) => mark.id === preview.committedId) ? preview : undefined;
    repaint.current = () => {
      const bounds = previousBounds.current;
      if (bounds) ctx.drawImage(base, ...bounds, ...bounds);
      const brush = stroke.current?.brush ?? pending;
      previousBounds.current =
        compare || selected || brush?.tool === 'text'
          ? [0, 0, board.width, board.height]
          : brush
            ? brushBounds(brush)
            : null;
      if (brush) drawMark(ctx, brush);
      if (compare && image) {
        const edge = Math.round((board.width * split) / 100);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, edge, board.height);
        ctx.clip();
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, edge, board.height);
        ctx.drawImage(image, 0, 0);
        ctx.restore();
        ctx.fillStyle = '#147d64';
        ctx.fillRect(edge, 0, 2, board.height);
      }
      if (selected?.points.length) {
        let left = Infinity,
          top = Infinity,
          right = -Infinity,
          bottom = -Infinity;
        for (const [x, y] of selected.points) {
          left = Math.min(left, x);
          top = Math.min(top, y);
          right = Math.max(right, x);
          bottom = Math.max(bottom, y);
        }
        ctx.save();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fff';
        const frame = [left - 5, top - 5, Math.max(10, right - left + 10), Math.max(10, bottom - top + 10)] as const;
        ctx.strokeRect(...frame);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#132639';
        ctx.setLineDash([5, 4]);
        ctx.strokeRect(...frame);
        ctx.restore();
      }
    };
    repaint.current();
  }, [active, board, image, preview, compare, split, selectedMark]);
  function point(e: PointerEvent<HTMLCanvasElement>): Point {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(board!.width, Math.round(((e.clientX - r.left) * board!.width) / r.width))),
      Math.max(0, Math.min(board!.height, Math.round(((e.clientY - r.top) * board!.height) / r.height))),
    ];
  }
  function begin(e: PointerEvent<HTMLCanvasElement>) {
    if (compare && board && e.button === 0) {
      comparePointer.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
      setSplit((point(e)[0] / board.width) * 100);
      return;
    }
    if (edit && tool === 'text' && !text.trim() && e.button === 0) {
      textField.current?.focus();
      return;
    }
    if (
      !edit ||
      op.busy ||
      !board ||
      (board.image && !image) ||
      stroke.current ||
      e.button !== 0 ||
      (tool === 'text' && !text.trim())
    )
      return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = point(e);
    const brush = { tool, color, width, text, points: tool === 'pen' || tool === 'text' ? [p] : [p, p] };
    stroke.current = { pointer: e.pointerId, brush: { ...brush, points: [...brush.points] } };
    setPreview(brush);
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    if (comparePointer.current === e.pointerId && board) {
      queueSplit((point(e)[0] / board.width) * 100);
      return;
    }
    const current = stroke.current;
    if (current?.pointer !== e.pointerId) return;
    const brush = current.brush,
      p = point(e);
    if (brush.tool === 'text') return;
    if (brush.tool === 'pen') {
      const last = brush.points.at(-1)!;
      if (last[0] === p[0] && last[1] === p[1]) return;
      brush.points.push(p);
      if (brush.points.length > 1024) brush.points = compactStroke(brush.points);
    } else brush.points[1] = p;
    schedulePreview();
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (comparePointer.current === e.pointerId) {
      cancelFrame();
      comparePointer.current = null;
      if (board) setSplit((point(e)[0] / board.width) * 100);
      return;
    }
    if (stroke.current?.pointer !== e.pointerId) return;
    move(e);
    const mark = stroke.current.brush;
    cancelFrame();
    stroke.current = null;
    setPreview(mark);
    void op.run(async () => {
      try {
        const result = await collab<{ markId: string }>('whiteboard', 'mark', { id, mark });
        setPreview({ ...mark, committedId: result.markId });
        setHistory((h) => [...h, result.markId]);
        setSelectedMark('');
        clearTimeout(refreshTimer.current);
        refreshTimer.current = setTimeout(() => {
          void refreshList();
        }, 750);
        await live.refresh();
      } finally {
        setPreview(undefined);
      }
    });
  }
  useLayoutEffect(() => {
    if (!recordsOpen || !openedByKeyboard.current) return;
    openedByKeyboard.current = false;
    const row =
      records.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]') ||
      records.current?.querySelector<HTMLButtonElement>('button[data-mark]');
    row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
  }, [recordsOpen]);
  useLayoutEffect(() => {
    const surface = canvas.current,
      viewport = surface?.parentElement;
    const item = board?.marks.find((mark) => mark.id === selectedMark);
    if (!surface || !viewport || !item?.points.length || !zoom) return;
    const [l, t, w, h] = brushBounds(item);
    const x = l + w / 2,
      y = t + h / 2;
    viewport.scrollLeft = (x * surface.clientWidth) / surface.width - viewport.clientWidth / 2;
    viewport.scrollTop = (y * surface.clientHeight) / surface.height - viewport.clientHeight / 2;
  }, [selectedMark, zoom, board?.id]);
  function closeRecords() {
    setRecordPreference(false);
    canvas.current?.focus({ preventScroll: true });
  }
  function locate(id: string) {
    if (compare) setCompare(false);
    setSelectedMark(id);
    if (!wide) closeRecords();
  }
  const undo = useMemo(() => {
    const ids = new Set(board?.marks.map((m) => m.id));
    for (let i = history.length - 1; i >= 0; i--) if (ids.has(history[i])) return history[i];
  }, [history, board]);
  const ready = board && (!board.image || image);
  const boardFile = board?.name.toLowerCase().endsWith('.png') ? board.name : (board?.name ?? '画板') + '.png';
  return (
    <section className="collab-detail board-editor" ref={frameHost} data-sidebar={wide && recordsOpen}>
      <div className="collab-bar">
        {libraryToggle}
        <div className="board-name">
          <h2 tabIndex={-1} title={board?.name || name}>
            {board?.name || name || '画板'}
          </h2>
          {board && (
            <FloatingDetails className="board-manage" panelTitle={board.name}>
              <summary aria-label="协作与管理画板">
                <ChevronDown size={15} />
              </summary>
              <div className="board-board-actions">
                <strong>{board.name}</strong>
                <small>
                  {board.width} × {board.height} px · v{board.revision}
                </small>
                <ResourceLink page="whiteboard" id={board.id} compact />
                {edit && (
                  <>
                    {rename === undefined ? (
                      <button onClick={() => setRename(board.name)}>重命名</button>
                    ) : (
                      <>
                        <TextInput
                          autoFocus
                          aria-label="画板名称"
                          value={rename}
                          onChange={(e) => setRename(e.target.value)}
                          maxLength={100}
                        />
                        <button
                          onClick={() =>
                            void op.run(async () => {
                              await collab('whiteboard', 'rename', { id, revision: board.revision, name: rename });
                              setRename(undefined);
                              await live.refresh();
                              await refreshList();
                            })
                          }
                        >
                          保存名称
                        </button>
                        <button onClick={() => setRename(undefined)}>取消</button>
                      </>
                    )}
                    <button
                      className="board-delete"
                      disabled={op.busy}
                      onClick={() =>
                        void op.run(async () => {
                          if (
                            !(await confirm({
                              title: '删除整张白板？',
                              detail: (
                                <span className="board-removal">
                                  <strong>{board.name}</strong>整张画板的截图及 {board.marks.length}{' '}
                                  个标注将从所有设备同步移除。
                                </span>
                              ),
                              confirm: '删除白板',
                            }))
                          )
                            return;
                          await collab('whiteboard', 'remove', { id, revision: board.revision });
                          await refreshList();
                          openWorkspaceLink('whiteboard');
                        })
                      }
                    >
                      删除白板
                    </button>
                  </>
                )}
              </div>
            </FloatingDetails>
          )}
        </div>
        <div className="collab-actions">
          {!!board?.marks.length && (
            <button
              ref={recordButton}
              aria-expanded={recordsOpen}
              onClick={(e) => {
                openedByKeyboard.current = e.detail === 0 && !recordsOpen;
                recordsOpen ? closeRecords() : setRecordPreference(true);
              }}
            >
              标注记录 · {board.marks.length}
            </button>
          )}
          {image && (
            <button aria-pressed={compare} disabled={!!preview} onClick={() => setCompare(!compare)}>
              原图对照
            </button>
          )}
          <button aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
            <Scan size={16} />
            {zoom ? '适应宽度' : '原始尺寸'}
          </button>
          {board && <span className="board-revision">{live.error ? '同步中断 · 本地已载入版本' : op.busy ? '同步中' : '已同步'} · v{board.revision}</span>}
          <button
            className="primary-button"
            disabled={!ready || !!preview || op.busy}
            title={board ? '导出为 ' + boardFile + ' · 版本 ' + board.revision : '导出 PNG'}
            onClick={() =>
              void op.run(async () => {
                if (!board || (board.image && !image)) throw new Error('截图尚未加载，请稍后导出。');
                const output = document.createElement('canvas');
                output.width = board.width;
                output.height = board.height;
                const ctx = output.getContext('2d');
                if (!ctx) throw new Error('无法创建用于导出的画布。');
                drawBoard(ctx, board, image);
                const blob = await new Promise<Blob>((resolve, reject) =>
                  output.toBlob((b) => (b ? resolve(b) : reject(new Error('导出失败。'))), 'image/png'),
                );
                const saved = await saveBlob(blob, boardFile);
                return saved ? saved + ' · 导出版本 ' + board.revision : saved;
              })
            }
          >
            <Download size={16} />
            导出带标注 PNG{board && ' · v' + board.revision}
          </button>
        </div>
      </div>
      {(op.message || live.error || imageError) && (
        <p role="status">
          {live.error || imageError || op.message}
          {live.error && (
            <button className="secondary-button" onClick={() => void live.refresh()}>
              重新读取画板内容
            </button>
          )}
        </p>
      )}

      {compare && (
        <label className="board-comparison">
          原图 / 标注
          <input
            type="range"
            min={0}
            max={100}
            aria-label="原图对照分界"
            value={split}
            onChange={(e) => queueSplit(Number(e.target.value))}
          />
          <output>{Math.round(split)}%</output>
        </label>
      )}
      {imageError && (
        <button
          onClick={() => {
            setImageError('');
            setDecodeAttempt((n) => n + 1);
          }}
        >
          重试读取截图
        </button>
      )}
      {edit && tool === 'text' && (
        <label className="brush-options">
          标注文字
          <TextInput
            ref={textField}
            autoFocus
            aria-label="标注文字"
            placeholder="输入文字，再点画布定位"
            maxLength={240}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
      )}
      {edit && (
        <div className="board-tools" inert={compare} role="group" aria-label="绘图工具">
          <div className="board-instruments">
            {(Object.keys(tools) as Brush['tool'][]).map((t) => {
              const Icon = brushIcons[t];
              return (
                <button
                  className="board-tool"
                  key={t}
                  aria-label={tools[t]}
                  title={tools[t]}
                  aria-pressed={tool === t}
                  onClick={() => setTool(t)}
                >
                  <Icon size={17} />
                  <span>{tools[t]}</span>
                </button>
              );
            })}
          </div>
          <div className="board-inks">
            {inks.map(([ink, label]) => (
              <button
                key={ink}
                type="button"
                title={label}
                aria-label={label + '色画笔'}
                aria-pressed={color === ink}
                style={{ backgroundColor: ink }}
                onClick={() => setColor(ink)}
              />
            ))}
            <input
              type="color"
              aria-label="标注颜色"
              value={color}
              title={'自选颜色 · ' + color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
          <select aria-label="线宽" value={width} onChange={(e) => setWidth(Number(e.target.value))}>
            {[2, 4, 8].map((n) => (
              <option value={n} key={n}>
                {n} px
              </option>
            ))}
          </select>
          <button
            className="board-undo"
            title="撤销我的上一笔"
            aria-label="撤销我的上一笔"
            disabled={!undo || op.busy}
            onClick={() =>
              void op.run(async () => {
                await collab('whiteboard', 'erase', { id, markId: undo });
                if (selectedMark === undo) setSelectedMark('');
                await live.refresh();
                await refreshList();
              })
            }
          >
            <Undo2 size={17} />
            <span>撤销我的上一笔</span>
          </button>
        </div>
      )}
      <div className="board-stage">
        {board && (
          <div className={'collab-canvas' + (zoom ? ' native' : '')}>
            <canvas
              className={board.image && !image && !imageError ? 'image-loading' : undefined}
              aria-busy={!!board.image && !image && !imageError}
              tabIndex={0}
              ref={canvas}
              width={board.width}
              height={board.height}
              aria-label="共享标注画布"
              style={{ touchAction: edit || compare ? 'none' : 'auto' }}
              onPointerDown={begin}
              onPointerMove={move}
              onPointerUp={finish}
              onPointerCancel={() => {
                cancelFrame();
                comparePointer.current = null;
                stroke.current = null;
                setPreview(undefined);
              }}
            />
          </div>
        )}
        {recordsOpen && board && (
          <aside
            className="board-records"
            aria-label="标注记录"
            ref={records}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                closeRecords();
              }
            }}
          >
            <header>
              <strong>标注记录 · {board.marks.length}</strong>
              <button onClick={closeRecords} aria-label="关闭标注记录">
                关闭
              </button>
            </header>
            {board.marks.length > recordLimit && (
              <button
                onClick={() => {
                  olderEntry.current = 'marks';
                  setRecordLimit((n) => n + 100);
                }}
              >
                显示更早的标注（已显示 {recordLimit} / {board.marks.length}）
              </button>
            )}
            {board.marks.slice(-recordLimit).map((mark, index) => {
              const Icon = brushIcons[mark.tool];
              return (
                <button
                  key={mark.id}
                  data-mark={mark.id}
                  aria-pressed={selectedMark === mark.id}
                  onClick={() => locate(mark.id)}
                >
                  <Icon size={16} style={{ color: mark.color }} />
                  <span>
                    <strong>
                      {Math.max(0, board.marks.length - recordLimit) + index + 1} · {mark.author}
                    </strong>
                    <small>
                      {tools[mark.tool]} · {mark.width} px
                    </small>
                    {mark.text && <span>{mark.text}</span>}
                  </span>
                </button>
              );
            })}
            {selectedMark && <button onClick={() => locate('')}>取消定位</button>}
            <FloatingDetails panelTitle="标注记录" className="board-log" onToggle={(e) => setLogOpen(e.currentTarget.open)}>
              <summary>查看全部</summary>
              <div className="board-log-list">
                {logOpen &&
                  board.marks
                    .slice(-logLimit)
                    .reverse()
                    .map((mark, index) => (
                      <div className="collab-log" key={mark.id} tabIndex={-1}>
                        <div>
                          <strong>{mark.author}</strong> · {tools[mark.tool]}
                        </div>
                        {mark.text && <p>{mark.text}</p>}
                        {edit && (
                          <button
                            className="text-button"
                            disabled={op.busy}
                            onClick={() =>
                              void op.run(async () => {
                                await collab('whiteboard', 'erase', { id, markId: mark.id });
                                logAfterErase.current = index;
                                if (selectedMark === mark.id) setSelectedMark('');
                                await live.refresh();
                                await refreshList();
                                if (board.marks.length === 1) canvas.current?.focus({ preventScroll: true });
                              })
                            }
                          >
                            移除此标注
                          </button>
                        )}
                      </div>
                    ))}
                {logOpen && board.marks.length > logLimit && (
                  <button
                    onClick={() => {
                      olderEntry.current = logLimit;
                      setLogLimit((n) => n + 100);
                    }}
                  >
                    继续显示更早记录
                  </button>
                )}
              </div>
            </FloatingDetails>
          </aside>
        )}
      </div>
      {board && (
        <footer className="board-info">
          <span>
            {board.width} × {board.height} px · {board.marks.length} 个标注
          </span>
          <span role="status">
            {live.error ? '同步中断' : op.busy ? '正在同步…' : imageError ? '读取截图失败' : '已同步 · v' + board.revision}
          </span>
        </footer>
      )}
    </section>
  );
}

export default ScreenshotBoard;
