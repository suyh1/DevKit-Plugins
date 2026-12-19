import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {descriptors} from '../scripts/descriptors.mjs';
import {validateTokens,validateLayout,validateDeclaration} from '../sdk/plugin-contract-v2.mjs';

const specs=await descriptors();
const ids=['minimal','organic','editorial','brutalist','soft','glass','gradient','retro','nord','cyber','sunset'];
const themes=specs.filter(p=>p.kind==='theme');
const palette=(p,mode)=>JSON.parse(readFileSync(new URL('../plugins/'+p.id+'/'+p.contributes.themes[0][mode],import.meta.url)));
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const mix=(accent,muted)=>rgb(accent).map((n,i)=>Math.round(n*.85+rgb(muted)[i]*.15)).join(',');
test('All migrated palettes retain AA contrast, light/dark previews and distinct focus colors',()=>{
  const focus=new Set([mix('#20599a','#495b70'),mix('#9cc7ff','#b9c6d6')]);
  for(const id of ids) {
    const p=themes.find(p=>p.primaryEntry==='themes/'+id);
    assert.ok(p,id);
    for(const mode of ['light','dark']) {
      const t=validateTokens(palette(p,mode));
      for(const key of ['focus','disabled','selection','warning','error','chart','terminal-text','terminal-bg'])
        assert.match(t[key],/^#[a-f0-9]{6}$/i);
      focus.add(mix(t.accent,t.muted));
      const signature={soft:['panel-radius','22px'],glass:['finish','translucent'],gradient:['finish','blend'],retro:['finish','double']}[id];
      if(signature) assert.equal(t[signature[0]],signature[1]);
    }
  }
  assert.equal(focus.size,24);
});
test('Readable status, terminal and focus tokens distinguish disabled from secondary actions', () => {
  const luminance = hex => rgb(hex).map(n => n/255).map(n => n < .04045 ? n/12.92 : ((n + .055)/1.055)**2.4)
    .reduce((sum, value, i) => sum + value * [.2126,.7152,.0722][i], 0);
  const contrast = (a,b) => (Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
  for (const spec of themes) for (const mode of ['dark','light']) {
    const colors = palette(spec, mode);
    for (const [fg,bg,ratio] of [['terminal-text','terminal-bg',7],['disabled','surface',3],['warning','surface',4.5],
      ['error','surface',4.5],['focus','surface',3],['subtle','surface',4.5],['subtle','soft',4.5],
      ['accent','tint',4.5],['syntax-type','surface',4.5],['syntax-key','surface',4.5]]) {
      assert.ok(contrast(colors[fg],colors[bg])>=ratio, spec.id + ' ' + mode + ' ' + fg);
    }
    assert.notEqual(colors.disabled, colors.muted);
    assert.notEqual(colors.warning, colors.error);
    assert.notEqual(colors.accent, colors.error);
  }
});
test('Reject malicious visual resources, missing zones and broken palette pairs',()=>{
  const t=palette(themes[0],'light');
  for (const patch of [{text:t.bg},{bg:'url(https://example.invalid)'},{'z-index':'9999'},{'panel-radius':'25px'},{finish:'url(x)'},{accent:'red;display:none'}])
    assert.throws(()=>validateTokens({...t,...patch}));
  for(const patch of [{light:'../secret.json'},{id:'default'},{surfaces:['root']}]) {
    const p=structuredClone(themes[0]);Object.assign(p.contributes.themes[0],patch);
    assert.throws(()=>validateDeclaration(p));
  }
  assert.throws(()=>validateLayout({slot:'root'},{component:'sidebar'}));
  assert.throws(()=>validateLayout({slot:'overview.widgets'},{component:'recent',limit:999}));
  assert.throws(()=>validateLayout({slot:'shell.navigation'},{component:'sidebar',html:'bad'}));
});

test('The eight declarative UI extensions do not request unrelated data', () => {
  const expected = {
    'ui-accent-card': ['card', 'accent'], 'ui-favorites-widget': ['toolLinks', 'favorites', 'favorites', 6],
    'ui-recent-widget': ['toolLinks', 'history', 'history', 4], 'ui-right-frame': ['frame','right'],
    'ui-roomy-navigation': ['navigation','spacious'], 'ui-side-navigation': ['navigation','compact'],
    'ui-stack-overview': ['overview','stack'], 'ui-tab-counter': ['counter','opened'],
  };
  for (const [id, [component, variant, read, limit]] of Object.entries(expected)) {
    const spec = specs.find(p => p.id === id);
    assert.equal(spec.contributes.ui.length, 1);
    const [entry] = spec.contributes.ui;
    const layout = JSON.parse(readFileSync(new URL('../plugins/'+id+'/'+entry.layout,import.meta.url)));
    assert.deepEqual([layout.component, layout.variant, entry.read, layout.limit], [component,variant,read,limit]);
  }
});
test('all six public slots have real packages and mandatory typed mounts',()=>{
  const seen=new Set();
  for(const spec of specs.filter(p=>p.kind==='ui')){
    for(const ui of spec.contributes.ui) {
      seen.add(ui.slot);
      const value=JSON.parse(readFileSync(new URL('../plugins/'+spec.id+'/'+ui.layout,import.meta.url)));
      assert.equal(validateLayout(ui,value),value);
      for(const more of [{children:[]},{children:[...value.children,'script']},{html:'<script>'},{variant:'unknown'},{onClick:'exec'}])
        assert.throws(()=>validateLayout(ui,{...value,...more}));
      if(ui.read){
        assert.throws(()=>validateLayout({...ui,read:undefined},value));
        for(const limit of [0,9,2.5])assert.throws(()=>validateLayout(ui,{...value,limit}));
      }
      assert.throws(()=>validateDeclaration({...spec,platforms:['all'],contributes:{ui:[{...ui,mode:ui.mode==='append'?'replace':'append'}]}}));
    }
  }
  assert.deepEqual(seen,new Set(['shell.layout','shell.navigation','overview.layout','overview.widgets','tool.card','shell.status']));
});
