const assert=require('node:assert/strict');
const path=require('node:path');
const {dialog}=require('electron');

module.exports=async({js,wait,request,snapshot,events,fixtures,card,find,capture})=>{
  const dir=path.join(fixtures,'namesakes');
  const {plugins}=require(path.join(dir,'official-plugins.json'));
  const tool=id=>'suyh1/'+id+'/tools/mirror';
  const panel=id=>'suyh1/'+id+'/workspaces/mirror';
  const favorite=id=>card(id)+'?.querySelector(".card-star.is-favorite")';
  const install=async p=>{
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(dir,p.filename)]});
    assert.equal(await request('import',await request('preview-import')),p.id);
    assert.equal((await snapshot()).revisions[p.id],p.sha256);
    events.push({id:p.id,sha256:p.sha256});
  };
  const home=async()=>{
    await js('document.querySelector(".sidebar .brand").click()');
    await wait('document.querySelector(".overview-workspace:not([hidden])")','home');
  };
  const [a,b]=plugins;
  await install(a);
  await wait(card('mirror'),'original short route');
  await js(card('mirror')+'.querySelector(".card-star[aria-label^=收藏]").click()');
  await wait(favorite('mirror'),'original star');
  await install(b);
  await wait(favorite(tool(a.id)),'migrated star');
  assert.ok(!await js('Boolean('+favorite(tool(b.id))+')'));
  const {registry}=await snapshot();
  assert.ok(!registry.tools.mirror&&!registry.workspaces.mirror);
  for(const p of plugins){
    const id=tool(p.id),page=panel(p.id),label=p.id.split('-').at(-1);
    assert.equal(registry.tools[id],p.id);
    assert.equal(registry.workspaces[page],p.id);
    assert.equal(registry.sharing[page].guide.summary,label+' 说明');
    await wait(card(id),'missing '+id);
    await js(card(id)+'.querySelector(\'.card-star[title="新建独立任务"]\').click()');
    const sample='[...document.querySelectorAll(".task-pane:not([hidden]) .editor-footer button")].find(b=>b.textContent.trim()==="示例")';
    await wait(sample,'sample '+id);
    await js(sample+'.click()');
    await wait(find('.run-button:enabled'),'run '+id);
    await js(find('.run-button')+'.click()');
    const result=label+' hello';
    await wait(find('.output-card')+'?.innerText.includes('+JSON.stringify(result)+')','wrong result '+id);
    await capture(label+'-tool');
    await home();
    await js('location.hash='+JSON.stringify('#'+page));
    await wait('[...document.querySelectorAll("[data-test-repeat] h1")].some(el=>el.checkVisibility()&&el.textContent==='+JSON.stringify(label+' 工作区')+')','deep link '+page);
    await capture(label+'-panel');
    await home();
    events.push({id,page,result,guide:registry.sharing[page].guide.summary});
  }
  await request('disable',a.id);
  await wait('!'+card(tool(a.id))+'&&'+card(tool(b.id)),'disable');
  assert.ok(!(await snapshot()).registry.tools.mirror);
  await request('enable',a.id);
  await wait(favorite(tool(a.id)),'star after enable');
  await request('uninstall',a.id);
  await wait('!'+card(tool(a.id))+'&&'+card(tool(b.id)),'uninstall');
  assert.ok(!await js('Boolean('+favorite(tool(b.id))+')'));
  assert.ok(!(await snapshot()).registry.tools.mirror);
  await install(a);
  await wait(favorite(tool(a.id)),'star after reversed import');
  await request('uninstall',b.id);
  await wait(favorite('mirror'),'original short route restored');
  await request('uninstall',a.id);
  assert.deepEqual((await snapshot()).revisions,{});
  events.push({disabled:true,reversed:true,uninstalled:true,starRestored:true});
};
