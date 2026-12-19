import { expect, it } from 'vitest';
import { analyze, profile as cpu, sourceMap } from './tool';

const map = JSON.stringify({ version: 3, file: 'app.js', sources: ['src/main.ts'], names: [], mappings: 'AAAA', sourcesContent: ['console.log(1);'] });
const profile = JSON.stringify({ nodes: [{ id: 1, callFrame: { functionName: 'main' }, children: [2] }, { id: 2, callFrame: { functionName: 'render' } }],
  samples: [1, 1, 2], timeDeltas: [1000, 500, 500] });
const bundle = (bytes: number) => JSON.stringify({ outputs: { 'app.js': { bytes, inputs: { 'node_modules/@kit/shared/x.js': { bytesInOutput: bytes } } } } });

it('maps stack frames and keeps unmapped frames in order', async () => {
  const result = await analyze('source-map', map, { target: 'at main (app.js:1:1)\nat other (lib.js:2:4)' });
  expect(result).toMatch(/src\/main.ts[\s\S]*console.log\(1\)[\s\S]*未匹配/);
  await expect(analyze('source-map', map, { target: '' })).rejects.toThrow('堆栈');
});

it('computes ranked self time and merges consecutive timeline samples', async () => {
  expect(await analyze('cpu-profile', profile, {})).toContain('main,1.5,75.00%');
  const timeline = await analyze('cpu-profile', profile, { mode: 'timeline' });
  expect(timeline).toContain('0,1.5,main,1');
  expect(timeline).toContain('1.5,0.5,main → render,2');
  await expect(analyze('cpu-profile', profile.replace('1000', '-1'), {})).rejects.toThrow('无效采样');
});

it('compares package sizes and lets a second large file override the text pane', async () => {
  expect(await analyze('bundle-size', bundle(100), { target: bundle(120) })).toContain('@kit/shared,100,120,20');
  const report = await analyze('bundle-size', '', { target: bundle(200), mode: 'output' },
    new File([bundle(100)], 'before.json'), new File([bundle(119)], 'after.json'));
  expect(report).toMatchObject({ rows: expect.stringContaining('app.js,100,119,19'), ext: 'csv' });
  const webpack = (size: number) => JSON.stringify({ modules: [{ name: './x.js', size }] });
  expect(await analyze('bundle-size', webpack(60), { target: webpack(64) })).toContain('项目源码,60,64,4');
  await expect(analyze('bundle-size', bundle(100), {})).rejects.toThrow('新版');
});

it('preserves full CSV beyond the 500-row preview, including quoted newlines', async () => {
  const source = map.replace('console.log(1);', 'first\\nsecond');
  const trace = new File(['app.js:1:1\n'.repeat(520)], 'stack.txt');
  const result = await analyze('source-map', '', {}, new File([source, ' '.repeat(2_000_000)], 'app.js.map'), trace);
  if (typeof result === 'string') throw Error('Expected a file report');
  expect(result.summary).toContain('500');
  expect(result.rows.match(/已定位/g)).toHaveLength(500);
  expect(result.data.match(/已定位/g)).toHaveLength(520);
});
it('bounds timeline output during encoding, aggregates descendants and rejects cycles',()=>{
 expect(()=>cpu(profile,{mode:'timeline'},40)).toThrow('报告超过');
 expect(cpu(profile,{})).toContain('main,1.5,75.00%,main,,2');
 const cycle=JSON.parse(profile); cycle.nodes[1].children=[1];
 expect(()=>cpu(JSON.stringify(cycle),{})).toThrow('循环');
});
it('shows path uncertainty and preserves repeated mapped excerpts',()=>{
 const result=sourceMap(map.replace('app.js','build/app.js'),{target:'other/app.js:1:1\nbuild/app.js:1:1'});
 expect(result.match(/核对路径/g)).toHaveLength(1);
 expect(result.match(/console.log/g)).toHaveLength(2);
});
it('rejects webpack output comparisons without an asset inventory',async()=>{
 const stats='{"modules":[]}';
 await expect(analyze('bundle-size',stats,{mode:'output',target:stats})).rejects.toThrow('assets');
});
it('merges timeline durations in microseconds before formatting decimal milliseconds',()=>{
 const data={nodes:[{id:1,callFrame:{functionName:'f'}}], samples:[1,1,1],timeDeltas:[100,200,50]};
 expect(cpu(JSON.stringify(data),{mode:'timeline'})).toContain('0,0.35,f,1');
});
