// Read marker types only. Never surface coordinates or serial numbers.
export function jpegInfo(bytes:ArrayBuffer, n=bytes.byteLength) {
  const v=new DataView(bytes,0,n);
  if(n<4||v.getUint16(0)!==0xffd8)throw Error('请选择有效的 JPEG 图片。');
  const tags=new Set<string>();
  let orientation=1,width=0,height=0;
  function exif(start:number,end:number){
    tags.add('EXIF');
    const little=v.getUint16(start)===0x4949;
    const check=(pos:number,size:number)=>{
      if(pos<start||pos+size>end)throw Error('EXIF 目录损坏，请换用原始文件。');
    };
    const num=(pos:number)=>{check(pos,4);return v.getUint32(pos,little)};
    const short=(pos:number)=>{check(pos,2);return v.getUint16(pos,little)};
    if((!little&&short(start)!==0x4d4d)||short(start+2)!==42)throw Error('EXIF 字节序或标记无效。');
    const offset=start+num(start+4), count=short(offset);
    check(offset+2,count*12+4);
    for(let j=0;j<count;j++){
      const pos=offset+2+j*12, tag=short(pos);
      if(tag===0x112){
        orientation=short(pos+8);
        if(short(pos+2)!==3||num(pos+4)!==1||orientation<1||orientation>8)throw Error('无法可靠读取图片方向。');
      }
      if(tag===0x8825)tags.add('GPS');
      if([0x10f,0x110,0x8769].includes(tag))tags.add('相机信息');
    }
    if(num(offset+2+count*12))tags.add('缩略图目录');
  }
  for(let pos=2;pos<n;){
    if(v.getUint8(pos++)!==255)throw Error('JPEG 段标记损坏。');
    while(pos<n&&v.getUint8(pos)===255)pos++;
    if(pos+3>n)break;
    const marker=v.getUint8(pos++),len=v.getUint16(pos),start=pos+2,end=pos+len;
    if(len<2||end>n)throw Error('JPEG 段长度损坏。');
    if(marker===0xda&&width&&height) {
      if(width*height>24_000_000)throw Error('单幅图片上限为 2400 万像素。');
      let tail=n-2;
      while(tail>=end&&v.getUint16(tail)!==0xffd9)tail--;
      if(tail<end)throw Error('JPEG 缺少结束标记，请使用完整原图。');
      return {tags:[...tags],orientation,width,height};
    }
    if([0xc0,0xc1,0xc2].includes(marker)&&len>=8){
      height=v.getUint16(start+1);width=v.getUint16(start+3);
    }
    if(marker===0xe1&&len>=16&&v.getUint32(start)===0x45786966&&v.getUint16(start+4)===0)exif(start+6,end);
    else if(marker===0xe0&&len>=16&&v.getUint32(start)===0x4a464946){
      if(v.getUint8(start+12)&&v.getUint8(start+13))tags.add('JFIF 缩略图');
    }else if(marker===0xfe)tags.add('注释');
    else if(marker>=0xe0&&marker<=0xef)tags.add('其他 APP'+(marker-0xe0)+' 段');
    pos=end;
  }
  throw Error('JPEG 格式不受支持或文件不完整。');
}
// Some browser encoders add an sRGB ICC envelope. Strip nonessential APP/COM
// segments from the newly encoded bytes, never from the user's input.
export function removeEncoderMetadata(bytes:ArrayBuffer) {
  const v=new DataView(bytes), data=new Uint8Array(bytes);
  let kept=2;
  let p=2;
  while(p+4<=bytes.byteLength&&v.getUint8(p)===255){
    const tag=v.getUint8(p+1);
    if(tag===0xda){
      data.copyWithin(kept,p);
      return kept+data.length-p;
    }
    const end=p+2+v.getUint16(p+2);
    if(end<=p+3||end>bytes.byteLength)break;
    if((tag<0xe0||tag>0xef)&&tag!==0xfe){ data.copyWithin(kept,p,end);kept+=end-p; }
    p=end;
  }
  throw Error('编码结果无效，未导出。');
}
export async function cleanJpeg(file:File,quality:number) {
  if(file.size>64*1024*1024)throw Error('图片不得超过 64 MiB。');
  if(!Number.isInteger(quality)||quality<1||quality>100)throw Error('请填写 1 至 100 的整数质量值。');
  const src=jpegInfo(await file.arrayBuffer());
  const width=src.orientation>4?src.height:src.width, height=src.orientation>4?src.width:src.height;
  // The platform applies EXIF's mirror/rotation matrix exactly once before drawing.
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  const canvas=new OffscreenCanvas(width,height);
  try {
    if(bitmap.width!==width||bitmap.height!==height)throw Error('解码方向不一致，请核对原图。');
    canvas.getContext('2d')!.drawImage(bitmap,0,0);
  }finally{bitmap.close()}
  const encoded=await canvas.convertToBlob({type:'image/jpeg',quality:quality/100});
  const bytes=await encoded.arrayBuffer(),length=removeEncoderMetadata(bytes);
  const check=jpegInfo(bytes,length);
  const blob=new Blob([new Uint8Array(bytes,0,length)],{type:'image/jpeg'});
  if(check.orientation!==1||check.width!==width||check.height!==height||check.tags.length)
    throw Error('复查发现额外标记或尺寸不一致。未导出副本，请更换编码质量后重试。');
  return {
    summary:'原图方向 '+src.orientation+' · '+(src.tags.join('、')||'未发现已识别的隐私标记')+
      '。已按方向重编码并复查副本头部，未发现上述标记。尺寸 '+width+' × '+height+'。不检查画面内容或隐写。',
    files:[{name:file.name.replace(/\.[^.]+$/,'')+'-已清理.jpg',blob}]
  };
}
