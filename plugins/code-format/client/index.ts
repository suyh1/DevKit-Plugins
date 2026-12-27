import { Formatter } from './Formatter';
import Changes from './Changes';
import type { Opt } from '../../../sdk/tool';

function frontendLanguage(name: string) {
  if (/^(?:[cm]?js|jsx|javascript)$/i.test(name)) return 'babel';
  if (/^(?:[cm]?ts|tsx|typescript)$/i.test(name)) return 'typescript';
  if (/^html?$/i.test(name)) return 'html';
  if (/^s?css$/i.test(name)) return name.toLowerCase();
}

export const tools = {
  'code-format': {
    directory: { section: 'code', position: 25, purpose: '整理 JS、TS 或样式文件' },
    formatSettings: true,
    Document: Formatter,
    Result: Changes,
    inputLimit: 200_000,
    fileOptions(fileName: string) {
      const language = frontendLanguage(fileName.match(/\.([a-z]+)$/i)?.[1] ?? '');
      if (language) return { language };
    },
    receive({ source, language, options }: { source: string; language: string; options: Opt }) {
      if (language === 'html' || (source === 'html' && options.mode === 'decode')) return { language: 'html' };
      if (language === 'css') return { language: options.language === 'scss' ? 'scss' : 'css' };
      return { language: frontendLanguage(language) ?? frontendLanguage(options.language) ?? 'babel' };
    },
    presentation(options: Opt) {
      const language =
        options.language === 'babel'
          ? 'javascript'
          : options.language === 'typescript'
            ? 'typescript'
            : ['css', 'scss'].includes(options.language)
              ? 'css'
              : options.language === 'html'
                ? 'html'
                : 'text';
      const extension =
        options.language === 'babel' ? 'jsx' : options.language === 'typescript' ? 'tsx' : options.language;
      const samples: Record<string, string> = {
        typescript: 'type User={name:string;active:boolean};const user:User={name:"Alice",active:true}',
        css: '.card{display:flex;gap:16px;color:#147d64}',
        scss: '$accent:#147d64;.card{color:$accent;&:hover{opacity:.8}}',
        html: '<main><h1>DevKit</h1><p>你好，开发者</p></main>',
      };
      return { preview: true, input: language, output: language, extension, sample: samples[options.language] };
    },
  },
};
