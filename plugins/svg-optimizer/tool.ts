import { optimize } from 'svgo/browser';
import { register } from '../../sdk/tool';
export async function optimizeSvg(input: string) {
  if (!/<svg[\s>]/i.test(input)) throw Error('需要有效 SVG 文档');
  return optimize(input, {
    multipass: true,
    plugins: [
      'removeDoctype',
      'removeXMLProcInst',
      'removeComments',
      'cleanupAttrs',
      'cleanupNumericValues',
      'convertColors',
      'convertPathData',
      'convertTransform',
      'sortAttrs',
    ],
  }).data;
}

register(['svg-optimize'], ({ input }) => optimizeSvg(input));
