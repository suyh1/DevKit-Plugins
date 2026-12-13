import {Fields} from './fields';
export const tools={'sqlite-inspect':{file:{accept:'.sqlite,.sqlite3,.db,.db3',table:true,ResultFields:Fields,
  onPick:()=>({sheet:'',offset:'0'}),exportSuffix:(o,names)=>o.sheet||names[0]}}};
