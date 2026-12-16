import {it,expect} from 'vitest';
import actions from '../service/actions.json';
it('没有稳定主体时不提供核准或跨插件复核动作',()=>{
 const names=Object.keys(actions['workspaces/audit-release']).flatMap(x=>x.split(' '));
 expect(names).not.toContain('approve');
 expect(names).not.toContain('review');
 expect(names).toContain('upsert');
});
