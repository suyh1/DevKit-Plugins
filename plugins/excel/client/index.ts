import {Fields} from './fields';
export const tools={'excel-inspect':{file:{accept:'.xlsx',table:true,ResultFields:Fields,
  onPick:()=>({sheet:''}),exportSuffix:(o,names)=>o.sheet||names[0]}}};
