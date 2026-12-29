import './search-provider';
import { describe, expect, it } from 'vitest';
import { inspectContent } from '@host/src/detection';
import { matchFiles } from '@host/src/task-discovery';
import { parseHttpConfig } from '@host/src/http-model';

const file = (name: string) => new File([], name);
const suggestion = (input: string, id: string) => inspectContent(input).suggestions.find(item => item.id === id);

describe('overview handoff', () => {
  it.each([
    ['基准.xlsx', '结果.XLSX', 'excel-compare'],
    ['A.JPG', 'B.png', 'pixel-diff'],
    ['同名.pdf', '同名.pdf', 'pdf-pages'],
  ])('groups %s with %s', (a, b, id) => {
    const pair = [file(a), file(b)];
    expect(matchFiles(pair)).toMatchObject({ kind: 'tool', id });
    expect(matchFiles(pair.slice(0, 1))).toBeUndefined();
    expect(matchFiles([...pair, file(a)])).toBeUndefined();
    expect(matchFiles([file(a), file('other.txt')])).toBeUndefined();
    expect(matchFiles([Object.defineProperty(file(a), 'webkitRelativePath', { value: 'dir/' + a }), file(b)])).toBeUndefined();
    expect(matchFiles([Object.defineProperty(file(a), 'size', { value: 160 * 1024 * 1024 }), file(b)])).toBeUndefined();
  });
  it('passes the selected calendar form and leaves a numeric schedule separate', () => {
    for (const [input, form] of [['0 30 9 ? * FRI#2', 'six'], ['0 0 12 LW * ? 2028', 'seven']]) {
      expect(suggestion(input, 'quartz-preview')).toMatchObject({ input, options: { form } });
      expect(suggestion(input, 'cron-jobs')).toBeUndefined();
    }
    expect(suggestion('0 2 * * *', 'cron')).toMatchObject({ input: '0 2 * * *' });
    expect(suggestion('0 2 * * *', 'cron-jobs')).toMatchObject({ workspaceInput: '0 2 * * *' });
    expect(suggestion('0 2 * * *', 'quartz-preview')).toBeUndefined();
  });
  it.each([['编码', 'encode'], ['解码', 'decode']])('selects a Protobuf message mode for %s', (term, mode) => {
    expect(suggestion('Protobuf 消息' + term, 'proto-diff')).toMatchObject({ options: { mode } });
  });
  it('offers JPEG cleanup without accepting a path as a File or an image as text', () => {
    expect(suggestion('照片.JPEG', 'jpeg-privacy')).toMatchObject({ kind: 'tool' });
    expect(suggestion('照片.JPEG', 'jpeg-privacy')).not.toHaveProperty('input');
    expect(suggestion('照片.png', 'jpeg-privacy')).toBeUndefined();
  });
  it.each([
    ['审计日志', 'audit-release', 'audit'],
    ['复核发布单', 'audit-release', 'pending'],
    ['撤回上次文件改名', 'batch-rename', 'receipts'],
  ])('selects a view without a write for %s', (input, id, resourceId) => {
    expect(suggestion(input, id)).toMatchObject({ kind: 'workspace', resourceId });
    expect(suggestion(input, id)).not.toHaveProperty('workspaceInput');
  });
  it('prepares a literal cURL draft only when it can preserve the whole request', () => {
    const item = suggestion('curl -H "Content-Type: application/json" -d \'{"a":1}\' https://example.test/demo', 'http');
    if (item?.kind !== 'workspace' || !item.httpDraft) throw Error('Missing draft');
    expect(parseHttpConfig(item.httpDraft.config)).toMatchObject({
      method: 'POST', url: 'https://example.test/demo', body: '{"a":1}', headers: { 'Content-Type': 'application/json' },
    });
    for (const args of ['-d @secret', '-d password=private', '-H "Authorization: Bearer secret"', '--insecure', '-X GET -d 1', '--url $URL', '| other']) {
      expect(suggestion('curl https://example.test ' + args, 'http')).not.toHaveProperty('httpDraft');
    }
  });
});
