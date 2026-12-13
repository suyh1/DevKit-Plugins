import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pack} from '../sdk/package.mjs';
import {themePreview} from '../sdk/plugin-contract-v2.mjs';
import {packageUrl} from './descriptors.mjs';

// Dedicated folder. Never add the probes to the original eleven-theme matrix.
export async function createThemeFixtures(destination,seal) {
  await samples(destination,seal,false);
  await samples(destination,seal,true);
}

async function samples(destination,seal,collision) {
  const dir=path.join(destination,collision?'theme-access':'theme-pair');
  await mkdir(dir);
  const plugins=[];
  for(const [name,day,night,accent] of [
    ['雨后青苔','#edf8f3','#122923','#195943'],
    ['深海夜航','#eaf3ff','#111d32','#274374'],
    ...(collision ? [['访客专用','#fff4e8','#1f1a14','#4f2a10']] : []),
  ]) {
    const id='palette-'+randomUUID().replaceAll('-','');
    const webOnly=collision && plugins.length===2;
    const local=webOnly?'browser':collision?'lake':id;
    const entry={id:local,name:collision && !webOnly?'湖畔':name,tokensVersion:1,light:'tokens/day.json',dark:'tokens/night.json',
      surfaces:webOnly?['portal']:['desktop','portal','transfer']};
    const light={bg:day,surface:'#ffffff',line:'#cad5d1',text:'#111d23',muted:'#394752',accent,
      'accent-ink':'#ffffff','syntax-key':accent,error:'#98282b',chart:accent,'terminal-bg':day,'terminal-text':'#111d23'};
    const dark={bg:night,surface:'#1d2934',line:'#42515f',text:'#f3f9fd',muted:'#ced7e0',accent:day,
      'accent-ink':night,'syntax-key':day,error:'#ffaaad',chart:day,'terminal-bg':night,'terminal-text':'#f3f9fd'};
    const manifest={id,logicalId:id,publisher:'suyh1',format:2,version:'1.0.0',kind:'theme',capability:'theme-v1',apiVersion:1,
      platforms:['all'],name,nameEn:'Palette '+plugins.length,description:'为窗口提供明暗两种配色。',icon:'palette',
      category:'experience.theme',categoryName:'外观主题',categoryEn:'Themes',taxonomyVersion:'1.0',domains:['devkit'],
      outcome:'切换配色',primaryEntry:'themes/'+local,contributes:{themes:[entry]},
      translations:{categories:{'experience.theme':['外观主题','Themes']},domains:{devkit:['DevKit','DevKit']},'entry-groups':{themes:['主题','Themes']}},
      themePreviews:[{id:local,light:themePreview(light),dark:themePreview(dark)}]};
    const archive=await pack(dir,manifest,{[entry.light]:JSON.stringify(light),[entry.dark]:JSON.stringify(dark)});
    plugins.push({...manifest,...archive,url:packageUrl(undefined,archive.filename)});
  }
  await writeFile(path.join(dir,'official-plugins.json'),JSON.stringify(seal({schema:2,plugins})));
}
