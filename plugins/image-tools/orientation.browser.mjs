// Explicit browser integration check. Supply a Playwright browser to run in isolation.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
export async function verifyOrientations(browser){
 const {outputFiles}=await build({entryPoints:['plugins/image-tools/jpeg-privacy.ts'],bundle:true,format:'iife',globalName:'privacy',write:false});
 const p=await browser.newPage();
 try{
   await p.addScriptTag({content:outputFiles[0].text});
   const result=await p.evaluate(async()=>{
     const canvas=new OffscreenCanvas(80,40),ctx=canvas.getContext('2d');
     for(const [i,c] of ['#ff0000','#00ff00','#0000ff','#ffffff'].entries()){
      ctx.fillStyle=c;ctx.fillRect(i%2*40,Math.floor(i/2)*20,40,20);
     }
     const arr=new Uint8Array(await (await canvas.convertToBlob({type:'image/jpeg',quality:1})).arrayBuffer());
     const results=[];
     for(let o=1;o<=8;o++){
       const exif=new Uint8Array([255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,o,0,0,0,0,0,0,0]);
       const src=new File([arr.slice(0,2),exif,arr.slice(2)],'input.jpg',{type:'image/jpeg'});
       const before=new Uint8Array(await src.arrayBuffer());
       const report=await privacy.cleanJpeg(src,95);
       const after=new Uint8Array(await src.arrayBuffer());
       if(before.some((n,i)=>n!==after[i]))throw Error('Source image changed');
       const image=await createImageBitmap(report.files[0].blob);
       const w=image.width,h=image.height,copy=new OffscreenCanvas(w,h).getContext('2d');
       copy.drawImage(image,0,0);image.close();
       const sample=[0,1,2,3].map(i=>{
         const [r,g,b]=copy.getImageData((.25+.5*(i%2))*w,(.25+.5*Math.floor(i/2))*h,1,1).data;
         return Math.min(r,g,b)>200?'W':r>200?'R':g>200?'G':'B';
       }).join('');
       results.push(sample);
     }
     return results;
   });
   assert.deepEqual(result,['RGBW','GRWB','WBGR','BWRG','RBGW','BRWG','WGBR','GWRB']);
   return result;
 }finally{await p.close()}
}
