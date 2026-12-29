const fixtureItems = require('./fixture-items.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {dialog}=require('electron');
const {setTimeout:delay}=require('node:timers/promises');

module.exports=async function catalog({w,js,wait,card,request,snapshot,fixtures,output,id}) {
  const before=await snapshot();
  const root='.official-plugin-page:not([hidden])';
  const query=s=>'document.querySelector('+JSON.stringify(root+' '+s)+')';
  const row=query('[data-plugin-id="'+id+'"]');
  const select=name=>query('select[aria-label="'+name+'"]');
  const option=name=>select(name)+'?.selectedOptions[0]?.textContent';
  async function choose(name,value){
    const el=select(name);
    await wait(el+'?.querySelector('+JSON.stringify('option[value="'+value+'"]')+')','missing '+name+' '+value);
    await js('{const el='+el+';el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));void 0}');
    await wait(el+'?.value==='+JSON.stringify(value),'selection '+name);
  }
  const favorite=card(id)+'.querySelector(".card-star[aria-label*=收藏]")';
  await wait(favorite,'favorite');
  await js(favorite+'.click()');
  await wait(favorite+'.getAttribute("aria-label").includes("取消收藏")','favorite state');
  await js('document.querySelector(".sidebar-workspace [title=官方插件]").click()');
  await wait(query('.official-plugin-toolbar'),'open catalog');
  await js('Array.from('+query('.official-plugin-toolbar')+'.querySelectorAll("button")).find(b=>b.textContent.trim()==="本机已安装").click()');
  await wait(row,'local record');
  await choose('插件分类','trial.repeat');
  await choose('插件领域','text');
  await choose('目录语言','en');
  await wait(row+'?.innerText.includes("Repeat text")','English name');
  assert.equal(await js(option('插件领域')),'Text');
  assert.match(await js(option('插件分类')),/Repeat/);
  const split=path.join(fixtures,'split');
  const [patch]=fixtureItems(JSON.parse(fs.readFileSync(path.join(split,'plugin-catalog-v3.json'))));
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(split,patch.filename)]});
  const preview=await request('preview-import');
  assert.equal(await request('import',{...preview,confirmSchedule:true}),id);
  await wait(option('插件分类')+'?.includes("Write / Review")','split alias');
  assert.equal(await js(select('插件分类')+'.value'),'trial.repeat');
  assert.equal(await js('document.querySelectorAll('+JSON.stringify(root+' [data-plugin-id]')+').length'),1);
  const current=await snapshot();
  assert.equal(current.revisions[id],patch.sha256);
  assert.deepEqual(current.registry.sharing,before.registry.sharing);
  assert.deepEqual(current.registry.tools,before.registry.tools);
  const size=w.getSize(),min=w.getMinimumSize();
  const widths=[];
  try {
    w.setMinimumSize(320,480);
    w.webContents.debugger.attach('1.3');
    for(const width of [1360,390]) {
      w.setContentSize(width,840);
      await w.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:840,deviceScaleFactor:1,mobile:false});
      await delay(450);
      await wait('Array.from(document.querySelectorAll(".official-plugin-page:not([hidden]) .segmented-control")).every(group=>{const pill=group.querySelector(".motion-pill"),active=group.querySelector("button[aria-pressed=true]");if(!active||!pill||!group.clientWidth)return true;const p=pill.getBoundingClientRect(),a=active.getBoundingClientRect();return Math.abs(p.width-a.width)<2&&Math.abs(p.left-a.left)<2;})','aligned filter and source controls');
      await js(row+'.scrollIntoView({block:"nearest"})');
      await delay(150);
      const metrics=await js('(()=>{const page=document.querySelector('+JSON.stringify(root)+'), card='+row+'; return {width:innerWidth,overflow:Math.max(page.scrollWidth-page.clientWidth,card.scrollWidth-card.clientWidth),controls:card.querySelectorAll("button").length}})()');
      assert.equal(metrics.width,width);
      assert.ok(metrics.controls && metrics.overflow<=1,JSON.stringify(metrics));
      assert.ok(await js('(()=>{const row='+row+',meta=row.querySelector(".catalog-metadata"),search=document.querySelector(".official-plugin-filters input");return search.getBoundingClientRect().width>=Math.min(180,search.parentElement.clientWidth) && meta.nextElementSibling.getBoundingClientRect().top>=meta.getBoundingClientRect().bottom+2;})()'),'search width and metadata spacing');
      widths.push(metrics);
      fs.writeFileSync(path.join(output,'catalog-'+width+'.png'),(await w.webContents.capturePage()).toPNG());
    }
  } finally {
    if(w.webContents.debugger.isAttached()) {
      await w.webContents.debugger.sendCommand('Emulation.clearDeviceMetricsOverride');
      w.webContents.debugger.detach();
    }
    w.setSize(...size);
    w.setMinimumSize(...min);
  }
  await choose('目录语言','zh');
  await wait(option('插件分类')+'?.includes("写入 / 检查")','Chinese names');
  await request('rollback',current.plugins.find(p=>p.id===id));
  await wait(option('插件分类')+'?.includes("复写")','rollback label');
  assert.equal((await snapshot()).revisions[id],before.revisions[id]);
  await js(query('[aria-label="返回上一页"]')+'.click()');
  await wait('document.querySelector(".overview-workspace:not([hidden])")','overview');
  await wait(favorite+'.getAttribute("aria-label").includes("取消收藏")','favorite retained');
  await js(favorite+'.click()');
  return {id,split:patch.sha256,rollback:before.revisions[id],favorite:true,permissions:true,widths};
};
