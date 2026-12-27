import MockDocument from './MockDocument';
import Preview from './Preview';
import type { Opt } from '../../../sdk/tool';

export const tools = {
  'mock-data': {
    directory: { section: 'format', position: 90, purpose: '从字段规则生成 JSON 或 CSV' },
    Document: MockDocument,
    Result: Preview,
    presentation(options: Opt) {
      return { input: 'json', output: options.format === 'csv' ? 'text' : 'json', extension: options.format === 'csv' ? 'csv' : 'json', preview: true, sample: options.source === 'schema' ? '{"type":"object","properties":{"id":{"type":"integer","minimum":1,"maximum":10000},"email":{"type":"string","format":"email"},"active":{"type":"boolean"}},"required":["id","email"]}' : undefined };
    },
    result(options: Opt) {
      return { table: options.format === 'csv' ? ',' : undefined,
        note: ['种子 ' + options.seed, options.count + ' 条', options.format.toUpperCase()].join(' · ') };
    },
  },
};
