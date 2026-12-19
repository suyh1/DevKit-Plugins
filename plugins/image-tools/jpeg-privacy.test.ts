import {expect,it} from 'vitest';
import {jpegInfo, removeEncoderMetadata} from './jpeg-privacy';
function sample(o:number){
 const bytes=new Uint8Array([255,216,255,225,0,52,69,120,105,102,0,0,73,73,42,0,8,0,0,0,2,0,
 18,1,3,0,1,0,0,0,o,0,0,0,37,136,4,0,1,0,0,0,8,0,0,0,2,0,0,0,0,0,0,0,0,0,
 255,192,0,8,8,0,13,0,7,1,255,218,0,2,255,217]);
 return bytes;
}
it('读取方向 1–8、位置标记与缩略图，不修改输入',()=>{
 for(let o=1;o<=8;o++){
  const src=sample(o),before=src.slice();
  expect(jpegInfo(src.buffer)).toEqual({orientation:o,width:7,height:13,tags:['EXIF','GPS','缩略图目录']});
  expect(src).toEqual(before);
 }
 const truncated=sample(1).slice(0,-1),copy=truncated.slice();
 expect(()=>jpegInfo(truncated.buffer)).toThrow(/结束标记/);
 expect(truncated).toEqual(copy);
 expect(()=>jpegInfo(sample(9).buffer)).toThrow(/方向/);
 expect(()=>jpegInfo(sample(1).slice(0,12).buffer)).toThrow(/长度/);
});
it('compacts only encoder-owned spans and rechecks the exact output slice',()=>{
 const sampleBytes=sample(1), length=removeEncoderMetadata(sampleBytes.buffer);
 expect(length).toBeLessThan(sampleBytes.length);
 expect(jpegInfo(sampleBytes.buffer,length)).toEqual({orientation:1,width:7,height:13,tags:[]});
});
