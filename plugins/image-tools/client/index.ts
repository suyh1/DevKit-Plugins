import { PrivateJpeg } from './PrivateJpeg';
import { IconPackage } from './IconPackage';
import { Difference } from './Difference';
import { Compression } from './Compression';
import { JpegCheck } from './JpegCheck';
import { Fields } from './fields';
import FaviconPreview from './FaviconPreview';
export const tools = {
  'jpeg-privacy': {
    directory: { section: 'images', position: 40, purpose: '清理 JPEG 元数据' },
    file: {
      Workbench: PrivateJpeg,
      image: true,
      accept: '.jpg,.jpeg',
      source: '原始 JPEG',
      title: 'JPEG 隐私清理',
      Header: JpegCheck,
      hint: '按方向重编码可能影响画质与色彩。仅处理元数据，请另行遮挡画面中的文字或人脸。请另存副本。',
      download: '另存清理副本',
    },
  },
  'image-compress': {
    directory: { section: 'images', position: 10, purpose: '对照 PNG 或 JPEG 的压缩结果' },
    file: {
      Workbench: Compression,
      image: true,
      compare: true,
      title: '压缩图片',
      source: '原始图片',
      hint: '压缩后选择导出版本。拖动分界线或用方向键在同一缩放比例下对照。',
      secondCaption: '选中版本',
      download: '下载所选版本',
    },
  },
  'pixel-diff': {
    directory: { section: 'images', position: 20, purpose: '逐像素对比两张图片' },
    file: {
      Workbench: Difference,
      image: true,
      compare: true,
      Fields,
      title: '待比较的截图',
      source: '原图',
      second: '对照图',
      hint: '选择或拖入两张图片，每张最多 64 MiB。',
      empty: '选择两张截图后可查看对照和像素差异。',
      secondCaption: '第二张截图',
      resultImage: '不同像素热图',
    },
  },
  'favicon-kit': {
    directory: { section: 'images', position: 30, purpose: '从 PNG 等母图生成图标包' },
    file: {
      Workbench: IconPackage,
      image: true,
      source: '图标母图',
      Header: FaviconPreview,
      download: '下载图标 ZIP',
      Fields: ({ text }) => text('name', '应用名称', '应用'),
    },
  },
};
