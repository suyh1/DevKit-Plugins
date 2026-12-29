import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { arrange, parsePages } from './tool';
import { changeOrder, previewOrder } from './order';
it('reopens three interleaved static pages in order and rejects duplicates, forms and out-of-range pages', async () => {
  const src = await PDFDocument.create();
  src.addPage([160, 200]);
  src.addPage([100, 300]);
  const file = new File([await src.save()], '中文.pdf');
  const result = await arrange(file, file, 'A:2,B:1@90,A:1');
  const output = await PDFDocument.load(await result.blob.arrayBuffer());
  expect(output.getPages().map((p) => [p.getWidth(), p.getRotation().angle])).toEqual([
    [100, 0],
    [160, 90],
    [160, 0],
  ]);
  expect(() => parsePages('A:1-2,A:1', 2, 0)).toThrow(/重复/);
  expect(() => parsePages('B:1', 2, 0)).toThrow(/越界/);
  src.getForm().createCheckBox('active');
  await expect(arrange(new File([await src.save()], 'form.pdf'), undefined, '')).rejects.toThrow(/表单/);
});
it('rejects syntax and duplicate pages before either PDF is read', async () => {
  const invalid = new File(['bad'], 'bad.pdf');
  await expect(arrange(invalid, invalid, 'B:3,B:3')).rejects.toThrow('重复');
  await expect(arrange(invalid, invalid, 'A:abc')).rejects.toThrow('格式');
});

it('moves between files and rotates only the selected target before regeneration', () => {
  const original = parsePages('A:1-4,B:4-1@90', 4, 4);
  const moved = changeOrder(original, 4, -1);
  expect(moved).toEqual({ selected: 3, pages: 'A:1-3,B:4@90,A:4,B:3-1@90' });
  const changed = changeOrder(parsePages(moved.pages, 4, 4), moved.selected, 'rotate');
  expect(changed.pages).toBe('A:1-3,B:4@180,A:4,B:3-1@90');
  expect(original[4].angle).toBe(90);
  expect(changeOrder(parsePages(moved.pages, 4, 4), 3, 1).pages).toBe('A:1-4,B:4-1@90');
});

it('only previews actual output pages from an older result without source counts', async () => {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < 3; i++) pdf.addPage([120, 180]);
  const input = new File([await pdf.save()], 'original.pdf');
  const result = await arrange(input, undefined, 'A:2,A:1@90');
  const rows = JSON.parse(result.rows);
  expect(previewOrder('A:2,A:1@90', undefined, rows, true)).toEqual([
    { file: 'A', page: 2, angle: 0 },
    { file: 'A', page: 1, angle: 90 },
  ]);
  expect(previewOrder('A:3', undefined, rows, false)).toEqual([]);
  expect(previewOrder('A:2,A:1@90', undefined, rows, false)).toEqual([]);
  expect(previewOrder('A:3', result.counts, rows, false)).toEqual([{ file: 'A', page: 3, angle: 0 }]);
});

it('combines both inputs only by explicit request, including after swapping files', async () => {
  const make = async (width: number) => {
    const doc = await PDFDocument.create();
    doc.addPage([width, 120]);
    return new File([await doc.save()], '同名.pdf');
  };
  const [a, b] = await Promise.all([make(100), make(200)]);
  const result = await arrange(b, a, 'A:*,B:*');
  const doc = await PDFDocument.load(await result.blob.arrayBuffer());
  expect(doc.getPages().map(page => page.getWidth())).toEqual([200, 100]);
  expect(parsePages('', 1, 1)).toEqual([{ file: 'A', page: 1, angle: 0 }]);
  expect(() => parsePages('A:*,B:*', 1, 0)).toThrow('选择 PDF B');
  expect(() => parsePages('A:*,B:*', 150, 101)).toThrow('250');
});
