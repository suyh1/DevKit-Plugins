import type { FileControls } from '../../../tool-ui/tool-types';
import {parseColumns,encodeColumns} from '../columns';
import {useState} from 'devkit:react';
export function Fields({options:o,option,text,columnNames}: FileControls) {
  const [columnFilter, setColumnFilter] = useState('');
  const selectedColumns = parseColumns(o.columns,columnNames);
  const needle = columnFilter.trim().toLocaleLowerCase();
  const visibleColumns = needle?columnNames.filter(name => name.toLocaleLowerCase().includes(needle)):columnNames;
  return (<>
                {text('columns', '导出列（默认全部）', 'id,name')}
                {text('offset', '起始行偏移', '0')}
                {text('limit', '读取行数', '按单元格上限自动读取')}
                {columnNames.length > 0 && <details className="parquet-columns">
                  <summary>读取字段 · {selectedColumns.length} / {columnNames.length} 列</summary>
                  <label>查找列名<input type="search" value={columnFilter} onChange={e => setColumnFilter(e.target.value)} /></label>
                  <label>选择导出列 · {selectedColumns.length} / {columnNames.length}
                    <select multiple value={selectedColumns} onChange={e => {
                      const shown=new Set(visibleColumns);
                      const next = new Set(selectedColumns.filter(name => !shown.has(name)));
                      for (const opt of e.target.selectedOptions) next.add(opt.value);
                      option('columns', encodeColumns(columnNames.filter(name => next.has(name))));
                    }}>
                      {visibleColumns.map(name => <option key={name}>{name}</option>)}
                    </select>
                  </label>
                  <button type="button" className="text-button" onClick={()=>option('columns','')}>恢复全部列</button>
                  <small>再次读取后应用选列。未指定字段时读取全部列。</small>
                  {!visibleColumns.length && <small>无匹配列名</small>}
                </details>}
              </>);
}
