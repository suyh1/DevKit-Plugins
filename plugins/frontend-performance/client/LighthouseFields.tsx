import type { FileControls } from '../../../tool-ui/tool-types';
export function LighthouseFields({options,option}: FileControls) {
 return <div className="lighthouse-budgets">
 {Object.entries({lcp:'LCP（毫秒）',cls:'CLS（无量纲）',tbt:'TBT（毫秒）',size:'传输体积（字节）'}).map(([id,name])=>
 <details key={id} data-budget={!!(options[id]||options[id+'Delta'])}><summary>{name} · {options[id]||options[id+'Delta']?'已设置':'未设预算'}</summary>
 {['','Delta'].map(suffix=><label key={suffix}>{suffix?'允许增加':'绝对预算'}
 <input type="number" step="any" min="0" value={options[id+suffix]??''} onChange={e=>option(id+suffix,e.target.value)}/></label>)}</details>)}
 </div>;
}
