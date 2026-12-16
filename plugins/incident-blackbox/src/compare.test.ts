import { it,expect } from 'vitest';
import { compareVisible } from '../service/compare.mjs';
it('同主机按 ID 归并改名，旧数据缺失不推断停止，过滤来源',()=>{
 const base={host:{hostname:'A'},capturedAt:'2024-01-01T00:00:00Z',
  sections:{services:[{id:'1',name:'old',pid:2}],monitors:[{id:'1',name:'check',latencyMs:0}],containers:[{id:'2',name:'hidden'}]}};
 const next={...base,sections:{...base.sections,services:[{id:'1',name:'new',pid:3}],monitors:[]}};
 const grants=new Set(['services','monitors']);
 const out=compareVisible(base,next,grants);
 expect(out.rows).toHaveLength(2);
 expect(out.rows[0].reason).toBe('名称、PID');
 expect(out.rows[1].coverage).toBe('未知');
 expect(JSON.stringify(out)).not.toContain('hidden');
 expect(compareVisible(base,{...next,host:{hostname:'B'}},grants).rows).toHaveLength(3);
});
