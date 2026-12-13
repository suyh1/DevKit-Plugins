
export function Fields({options:o,select,text,choices:sheetNames}) {
  return (<>
                {sheetNames.length > 0 && select('sheet', '查看数据表', sheetNames, o.sheet || sheetNames[0])}
                {text('query', '行内容筛选（可选）', '关键词')}
                {text('offset', '起始行偏移', '0')}
                {text('limit', '每批行数（最多 5000）', '500')}
              </>);
}
