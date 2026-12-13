import {useState} from 'devkit:react';
export function Fields({options:o,option,text,columnNames}) {
  const [columnFilter, setColumnFilter] = useState('');
  const selectedColumns = o.columns?.trim() ? o.columns.split(',').map(name => name.trim()) : columnNames;
  const visibleColumns = columnNames.filter(name => name.toLocaleLowerCase().includes(columnFilter.trim().toLocaleLowerCase()));
  return (<>
                {text('columns', '导出列（默认全部）', 'id,name')}
                {text('offset', '起始行偏移', '0')}
                {text('limit', '读取行数', '按单元格上限自动读取')}
                {columnNames.length > 0 && <>
                  <label>查找列名<input type="search" value={columnFilter} onChange={e => setColumnFilter(e.target.value)} /></label>
                  <label>选择导出列 · {selectedColumns.length} / {columnNames.length}
                    <select multiple value={selectedColumns} onChange={e => {
                      const next = new Set(selectedColumns.filter(name => !visibleColumns.includes(name)));
                      for (const opt of e.target.selectedOptions) next.add(opt.value);
                      option('columns', columnNames.filter(name => next.has(name)).join(','));
                    }}>
                      {visibleColumns.map(name => <option key={name}>{name}</option>)}
                    </select>
                  </label>
                  {!visibleColumns.length && <small>无匹配列名</small>}
                </>}
              </>);
}
