import { expect, it } from 'vitest';
import JSZip from 'jszip';
import { threads, gc, maven } from './tool';
import { inspectJar } from './jar';

it('groups matching stacks and resolves lock owners across records', () => {
  const worker = 'java.lang.Thread.State: BLOCKED\n\tat demo.Worker.run(Worker.java:12)\n\t- waiting to lock <0x01>';
  const report = threads('"one" #1\n' + worker + '\n"two" #2\n' + worker + '\n"owner" #3\njava.lang.Thread.State: RUNNABLE\n\t- locked <0x01>');
  expect(report).toContain('BLOCKED,2,"one\ntwo",0x01 → owner');
  expect(() => threads('no dump')).toThrow('线程');
});

it('normalizes classic and unified logs into millisecond percentiles', () => {
  const report = gc('[1.2s][gc] GC(2) Pause Young 12M->3M(64M) 17.2ms\n2.04: [Full GC 4M->2M(32M), 0.002 secs]');
  expect(report).toContain('17.2,12M->3M(64M),最长');
  expect(report).toContain('P50,2');
  expect(report).toContain('P95,17.2');
  expect(() => gc('GC')).toThrow('持续时间');
});

it('keeps the Maven parent chain when filtering a tree', () => {
  const report = maven('[INFO] demo:app:jar:1.0\n[INFO] +- org.demo:api:jar:2.0:compile\n[INFO] |  \\- org.demo:core:jar:3.0:compile', { query: 'core' });
  expect(report).toContain('demo:app:jar:1.0 → org.demo:api:jar:2.0:compile → org.demo:core:jar:3.0:compile');
  expect(report.split('\r\n')).toHaveLength(2);
});

it('reads a folded manifest without opening nested libraries and counts duplicate resource names', async () => {
  const archive = new JSZip();
  archive.file('META-INF/MANIFEST.MF', 'Main-Class: demo.\r\n App\r\n');
  archive.file('WEB-INF/lib/dep.jar', 'not really a jar');
  archive.file('dir/a.txt', 'one');
  archive.file('other/a.txt', 'two');
  const file = new File([await archive.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })], 'app.war');
  const report = await inspectJar(file);
  expect(report.summary).toContain('Main-Class: demo.App');
  expect(report.rows).toContain('嵌套依赖');
  expect(report.rows).toMatch(/dir\/a\.txt,3,\d+,[\da-f]{8},资源,2/);
  await expect(inspectJar(new File(['bad'], 'bad.jar'))).rejects.toThrow();
});
it('reports invalid pauses and missing dependency ancestry',()=>{
 expect(gc('Pause Young 2ms\nPause Young invalid\nPause Old 5..1ms')).toContain('2 行');
 expect(maven('[INFO] |  +- example:core:jar:1.0',{})).toContain('上级未提供');
});
it('does not put a giant manifest in the summary',async()=>{
 const archive=new JSZip();archive.file('META-INF/MANIFEST.MF','Class-Path: '+'jar '.repeat(5000));
 const report=await inspectJar(new File([await archive.generateAsync({type:'uint8array'})],'large.jar'));
 expect(report.summary).toContain('4096');
 expect(report.summary.length).toBeLessThan(4500);
});

it('extracts only main attributes, preserving duplicate names and the archive export',async()=>{
 const zip=new JSZip();
 zip.file('META-INF/MANIFEST.MF','Manifest-Version: 1.0\r\nMain-Class: sample.\r\n App\r\n\r\nName: ignored\r\nMain-Class: bogus.Main\r\n');
 zip.file('a/part-0.json','{}');
 zip.file('b/part-0.json','{}');
 zip.file('lib/demo.jar','opaque');
 const result=await inspectJar(new File([await zip.generateAsync({type:'uint8array'})],'sample.jar'));
 expect(result.details).toMatchObject({main:'sample.App',version:'1.0',nested:1,duplicates:1,truncated:false});
 expect(result.rows).toContain('a/part-0.json,2,2,a3a6bf43,资源,2');
 expect(result.rows.split('\r\n')).toHaveLength(5);
});
