import {Fields} from './fields';
import FaviconPreview from './FaviconPreview';
export const tools={
 'pixel-diff':{file:{image:true,compare:true,Fields,title:'待比较的截图',source:'原图',second:'对照图',
   hint:'选择或拖入两张图片，每张最多 64 MiB。',empty:'选择两张截图后可查看对照和像素差异。',
   secondCaption:'第二张截图',resultImage:'不同像素热图'}},
 'favicon-kit':{file:{image:true,source:'图标母图',Header:FaviconPreview,download:'下载图标 ZIP',
   Fields:({text})=>text('name','应用名称','应用')}}
};
