import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { arrange, parsePages } from './tool';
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
it('rejects syntax and duplicate pages before either PDF is read',async()=>{
 const invalid=new File(['bad'],'bad.pdf');
 await expect(arrange(invalid,invalid,'B:3,B:3')).rejects.toThrow('重复');
 await expect(arrange(invalid,invalid,'A:abc')).rejects.toThrow('格式');
});
