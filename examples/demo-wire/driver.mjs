import { PassThrough } from 'node:stream';

export const sessionKind = 'terminal';

export function openSession() {
  const stream = new PassThrough();
  return { client: stream, stream, dispose: () => stream.destroy() };
}
