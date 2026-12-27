import { afterEach, expect, it, vi } from 'vitest';
import { fileWorker, reusableFileWorker } from '../../tool-ui/LocalFiles';

vi.mock('devkit:icons', () => ({}));
vi.mock('devkit:react', () => ({}));
vi.mock('devkit:Motion', () => ({}));
vi.mock('devkit:files', () => ({}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('transfers the validated bitmap, reuses only a healthy idle worker and stops it on abort, timeout or disposal', async () => {
  vi.useFakeTimers();
  const workers: Stub[] = [];
  class Stub {
    postMessage = vi.fn();
    terminate = vi.fn();
    onmessage!: (event: { data: { report?: unknown; error?: string; progress?: string } }) => void;
    constructor() { workers.push(this); }
  }
  vi.stubGlobal('Worker', Stub);
  const pool = reusableFileWorker(20000);
  const bitmap = {};
  const onProgress = vi.fn();
  const start = (url = 'ocr-v1', signal = new AbortController().signal) =>
    fileWorker({ id: 'screenshot-ocr' }, { slot: { bitmap }, options: {}, signal, assetUrl: () => url, pool, onProgress });
  const initial = start();
  expect(workers[0].postMessage).toHaveBeenCalledWith(expect.objectContaining({ bitmap }), [bitmap]);
  workers[0].onmessage({ data: { progress: '正在识别…' } });
  expect(onProgress).toHaveBeenCalledWith('正在识别…');
  workers[0].onmessage({ data: { report: { text: '一' } } });
  await expect(initial).resolves.toEqual({ text: '一' });
  const controller = new AbortController();
  const next = start('ocr-v1', controller.signal);
  expect(workers).toHaveLength(1);
  controller.abort();
  await expect(next).rejects.toThrow('取消');
  expect(workers[0].terminate).toHaveBeenCalledOnce();
  const retry = start();
  workers[1].onmessage({ data: { report: { text: '二' } } });
  await retry;
  vi.advanceTimersByTime(20000);
  expect(workers[1].terminate).toHaveBeenCalledOnce();
  const timeout = start();
  vi.advanceTimersByTime(90000);
  await expect(timeout).rejects.toThrow('90 秒');
  expect(workers[2].terminate).toHaveBeenCalledOnce();
  const faulty = start();
  workers[3].onmessage({ data: { error: '模型损坏' } });
  await expect(faulty).rejects.toThrow('模型损坏');
  expect(workers[3].terminate).toHaveBeenCalledOnce();
  const pending = start('ocr-v2');
  pool.dispose();
  await expect(pending).rejects.toThrow('取消');
  expect(workers[4].terminate).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
