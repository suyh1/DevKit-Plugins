import { Specimen } from './Specimen';
import { Fields, Preview } from './fields';
export const tools = {
  'font-inspect': {
    directory: { section: 'images', position: 60, purpose: '检查 TTF、OTF 或 WOFF 字体' },
    file: { Workbench: Specimen, accept: '.ttf,.otf,.woff,.woff2,.ttc', Fields, Preview, live: ['previewText'] },
  },
};
