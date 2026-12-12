import { format } from 'prettier/standalone';
import * as babel from 'prettier/plugins/babel';
import * as estree from 'prettier/plugins/estree';
import * as html from 'prettier/plugins/html';
import * as postcss from 'prettier/plugins/postcss';
import * as typescript from 'prettier/plugins/typescript';
import { register, type Opt } from '../../sdk/tool';

const parsers = new Map([
  ['babel', [babel, estree]],
  ['typescript', [typescript, estree]],
  ['css', [postcss]],
  ['scss', [postcss]],
  ['html', [html]],
]);

export async function formatCode(input: string, options: Opt) {
  if (input.length > 200_000) throw Error('代码格式化最多支持 200,000 字符。');
  const parser = options.language || 'babel';
  const plugins = parsers.get(parser);
  if (!plugins) throw Error('请选择支持的代码语言。');
  return format(input, {
    parser, plugins,
    tabWidth: options.indent === '4' ? 4 : 2,
    singleQuote: options.quotes !== 'double',
    printWidth: 100,
    embeddedLanguageFormatting: 'off',
  });
}

register(['code-format'], ({ input, options }) => formatCode(input, options));
