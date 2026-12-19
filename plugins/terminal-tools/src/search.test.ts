import {expect, it} from 'vitest';
import {findLines,stepLine,cachedSearch,cellRange} from './search';

it('只查当前缓冲区，大小写无关，特殊字符按原文匹配', () => {
  const hits=findLines(['one [ERR]','two err','three [err] [err]'],'[err]');
  expect(hits).toEqual([{row:0,column:4,length:5},{row:2,column:6,length:5}]);
  expect(findLines(['另一个会话'],'[err]')).toEqual([]);
  expect(findLines(['原样 .* 文字'],'.*')).toEqual([{row:0,column:3,length:2}]);
  expect(findLines(['abc'],'')).toEqual([]);
});

it('从首行和末行双向循环，滚动更新后只使用最新结果',()=>{
  const found=findLines(Array.from({length:10000},(_,n)=>n%3?'':'ready'),'READY');
  expect(stepLine(found,-1,1)).toBe(0);
  expect(stepLine(found,0,-1)).toBe(found.length-1);
  expect(stepLine(found,9999,1)).toBe(0);
  expect(stepLine([],0,-1)).toBe(-1);
  expect(stepLine(found.slice(1,4),9999,-1)).toBe(2);
});

it('重用未变的匹配并根据宽字符与组合字符换算实际列',()=>{
  const lookup = cachedSearch();
  const rows = ['甲乙e\u0301 app','no'];
  const first = lookup(rows,'app');
  expect(cellRange(rows[0],first[0])).toEqual({column:6,length:3});
  expect(lookup([...rows],'app')).toBe(first);
  expect(lookup([...rows,'app'],'app')).toHaveLength(2);
  expect(lookup(['app','no'],'app')).toEqual([{row:0,column:0,length:3}]);
  expect(lookup(['app','no'],'missing')).toHaveLength(0);
});
