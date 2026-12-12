import { expect, it } from 'vitest';
import { formatCode } from './tool';

it.each([
  ['babel', 'const x={name:"你好"}', "name: '你好'"],
  ['babel', 'const App=()=> <div>{1+2}</div>', '<div>{1 + 2}</div>'],
  ['typescript', 'type User={id:number;name:string}', 'id: number;'],
  ['typescript', 'const App=(n:number)=> <div>{n}</div>', '(n: number) => <div>{n}</div>'],
  ['html', '<main><h1>Hello</h1><p>Hi</p></main>', '\n  <h1>Hello</h1>'],
  ['css', '.card{display:flex;color:red}', 'display: flex;'],
  ['scss', '$x:red;.a{color:$x;&:hover{opacity:.5}}', '&:hover'],
])('formats %s with stable output', async (language, input, expected) => {
  const output = await formatCode(input, { language });
  expect(output).toContain(expected);
  expect(await formatCode(output, { language })).toBe(output);
});

it('respects indentation and JS quotes, without executing input or reformatting embedded languages', async () => {
  const source = 'function f(){throw new Error("stop")}f()';
  expect(await formatCode(source, {})).toContain("\n  throw new Error('stop');");
  expect(await formatCode(source, { indent: '4', quotes: 'double' })).toContain('\n    throw new Error("stop");');
  const html = '<script>const x={a:1}</script><style>.a{color:red}</style>';
  const output = await formatCode(html, { language: 'html' });
  expect(output).toContain('const x={a:1}');
  expect(output).toContain('.a{color:red}');
});

it('enforces the character limit and reports unsupported languages and syntax errors', async () => {
  const input = 'const x=1'.padEnd(200_000);
  expect(await formatCode(input, {})).toBe('const x = 1;\n');
  await expect(formatCode(input + ' ', {})).rejects.toThrow('200,000');
  await expect(formatCode('{}', { language: 'json' })).rejects.toThrow('语言');
  await expect(formatCode('const =', {})).rejects.toThrow(/1:7/);
});
