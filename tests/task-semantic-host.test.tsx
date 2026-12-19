import './search-provider';
import { afterEach, expect, it, vi } from 'vitest';
import { taskActions } from '@host/src/task-discovery';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('coalesces identical requests and releases stalled requests for retry', async () => {
  vi.useFakeTimers();
  const instances: WorkerStub[] = [];
  class WorkerStub {
    postMessage = vi.fn();
    terminate = vi.fn();
    onmessage?: (event: { data: { id: number; scores?: number[]; selected?: number } }) => void;
    constructor() { instances.push(this); }
  }
  vi.stubGlobal('Worker', WorkerStub);
  vi.stubGlobal('document', { baseURI: 'https://test.invalid/' });
  const { getTaskSemanticScores, setSearchWorker } = await import('@host/src/task-semantic');
  expect(await getTaskSemanticScores('{"port":9020}')).toBeUndefined();
  expect(await getTaskSemanticScores('图片体积太大')).toBeUndefined();
  expect(instances).toHaveLength(0);
  setSearchWorker('https://test.invalid/official-plugins/assets/task-search/worker.js?v=1');
  const first = getTaskSemanticScores('图片体积太大');
  expect(getTaskSemanticScores('图片体积太大')).toBe(first);
  vi.advanceTimersByTime(45_000);
  expect(await first).toBeUndefined();
  expect(instances[0].terminate).toHaveBeenCalledOnce();
  expect(await getTaskSemanticScores('图片体积太大')).toBeUndefined();
  const retry = getTaskSemanticScores('图片体积太大', true);
  const next = instances[1];
  const scores = taskActions.map(() => 0.5);
  next.onmessage?.({ data: { id: next.postMessage.mock.calls.at(-1)![0].id, scores } });
  expect(await retry).toEqual(scores);
  expect(await getTaskSemanticScores('图片体积太大')).toEqual(scores);
  expect(next.postMessage).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(90_000);
  expect(next.terminate).toHaveBeenCalledOnce();
  const pending = getTaskSemanticScores('查下哪个程序占用了端口');
  setSearchWorker('');
  expect(await pending).toBeUndefined();
  expect(await getTaskSemanticScores('图片体积太大')).toBeUndefined();
  expect(instances[2].terminate).toHaveBeenCalledOnce();
  setSearchWorker('https://test.invalid/official-plugins/assets/task-search/worker.js?v=2');
  const refreshed = getTaskSemanticScores('图片体积太大');
  expect(instances).toHaveLength(4);
  const latest = instances[3];
  expect(latest.postMessage.mock.calls[0][0].actions.length).toBe(taskActions.length);
  latest.onmessage?.({ data: { id: latest.postMessage.mock.calls[1][0].id, selected: 2 } });
  expect(await refreshed).toEqual({ selected: 2 });
  const invalid = getTaskSemanticScores('想知道哪个程序占用了网络端口');
  latest.onmessage?.({ data: { id: latest.postMessage.mock.calls.at(-1)![0].id, selected: taskActions.length } });
  expect(await invalid).toBeUndefined();
  setSearchWorker('');
});

it('ships every phrase in the current desktop catalog', async () => {
  const { readFile } = await import('node:fs/promises');
  const vectors = JSON.parse(await readFile(new URL('../plugins/task-search/assets/action-vectors.json', import.meta.url), 'utf8'));
  const phrases = new Set(taskActions.flatMap(action => [action.title, ...action.examples]));
  expect([...phrases].filter(phrase => !Object.hasOwn(vectors, phrase))).toEqual([]);
});

it('runs one query and only its latest successor, settling stale and cancelled requests', async () => {
  vi.useFakeTimers();
  const postMessage = vi.fn();
  let respond: (data: { id: number; selected: number }) => void;
  vi.stubGlobal('Worker', class {
    constructor() { respond = data => this.onmessage({ data }); }
    postMessage = postMessage;
    onmessage!: (event: { data: { id: number; selected: number } }) => void;
    terminate = vi.fn();
  });
  vi.stubGlobal('document', {});
  const { getTaskSemanticScores: lookup, setSearchWorker } = await import('@host/src/task-semantic');
  setSearchWorker('https://test.invalid/worker.js');
  try {
    const first = lookup('图片体积太大');
    const stale = lookup('图片体积太大怎么');
    const latest = lookup('图片体积太大怎么办');
    expect(await stale).toBeUndefined();
    expect(lookup('图片体积太大怎么办')).toBe(latest);
    expect(postMessage.mock.calls).toHaveLength(2);
    respond!({ id: postMessage.mock.calls[1][0].id, selected: 1 });
    expect(await first).toEqual({ selected: 1 });
    expect(postMessage.mock.calls[2][0].query).toBe('图片体积太大怎么办');
    const obsolete = lookup('图片体积太大怎么');
    expect(await lookup('图片体积太大')).toEqual({ selected: 1 });
    expect(await obsolete).toBeUndefined();
    const pending = lookup('查下哪个程序占用了端口');
    setSearchWorker('');
    expect(await latest).toBeUndefined();
    expect(await pending).toBeUndefined();
    expect(postMessage).toHaveBeenCalledTimes(3);
  } finally {
    setSearchWorker('');
  }
});
