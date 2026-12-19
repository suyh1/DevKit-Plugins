import {expect,it} from 'vitest';
import pixelmatch from 'pixelmatch';
import {compareBands} from './tool';
it('matches full pixelmatch across band boundaries, alpha and AA',()=>{
 const w=12,h=21;
 for(const aa of [true,false]) for(const transparent of [true,false]){
  const a=new Uint8ClampedArray(w*h*4).fill(255),b=a.slice();
  for(let j=0;j<w*h;j++) {
   const x=j%w;
   for(const r of [a,b])r.fill(x<4?0:x===4?128:255,4*j,4*j+3);
   if(j%7===0 || x===4)b[j*4]=32;
   if(transparent&&j%11===0)b[j*4+3]=70;
  }
  const expected=new Uint8ClampedArray(a.length),actual=expected.slice();
  const count=pixelmatch(a,b,expected,w,h,{threshold:.1,includeAA:aa});
  const src=(data:Uint8ClampedArray)=>({getImageData:(_x:number,y:number,_w:number,n:number)=>({data:data.slice(y*w*4,(y+n)*w*4)} as ImageData)});
  const dest={createImageData:(_:number,n:number)=>({data:new Uint8ClampedArray(n*w*4)}),
    putImageData:({data}:ImageData,_x:number,y:number,_dx:number,top:number,_dw:number,n:number)=>
      actual.set(data.subarray(top*w*4,(top+n)*w*4),(y+top)*w*4)};
  expect(compareBands(src(a),src(b),dest as any,w,h,.1,aa,5)).toBe(count);
  expect(actual).toEqual(expected);
 }
});
