import { useEffect,useState } from 'devkit:react';
import { jpegInfo } from '../jpeg-privacy';
export function JpegCheck({file}) {
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let current=true;
    setMessage('');
    if(file && file.size<=64*1024*1024)void file.arrayBuffer().then(bytes=>{
      if(!current)return;
      const info=jpegInfo(bytes);
      setMessage('原图 '+info.width+' × '+info.height+' · 方向 '+info.orientation+' · '+(info.tags.join('、')||'头部未发现已识别隐私标记'));
    }).catch(err=>{if(current)setMessage(err.message)});
    return ()=>{current=false};
  },[file]);
  return message?<p className="jpeg-inspection" role="status">{message}</p>:null;
}
