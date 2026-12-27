const assert=require('node:assert/strict');
const {clipboard}=require('electron');

// Exercise the projected document views via the same file picker, callbacks and clipboard as the desktop.
module.exports=async function geoDocuments(window,id) {
  const pane='.task-pane:not([hidden]) ';
  const js=expression=>window.webContents.executeJavaScript(expression,true);
  const find=selector=>'document.querySelector('+JSON.stringify(pane+selector)+')';
  const wait=async condition=>{
    for(let i=0;i<180;i++){
      if(await js(condition))return;
      await new Promise(resolve=>setTimeout(resolve,45));
    }
    throw Error(id+' condition failed: '+condition);
  };
  async function press(parent,label){
    await js('[...'+find(parent)+'.querySelectorAll("button")].find(b=>b.textContent.trim()==='+JSON.stringify(label)+').click()');
  }
  async function upload(source,fileName){
    await js(`(()=>{
      const field=${find('input[type=file][aria-label="选择输入文件"]')},dt=new DataTransfer();
      dt.items.add(new File([${JSON.stringify(source)}],${JSON.stringify(fileName)}));
      field.files=dt.files;field.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await wait(find('.input-card')+'?.textContent.includes('+JSON.stringify(fileName)+') && !'+find('.run-button')+'.disabled');
    await js(find('.run-button')+'.click()');
    await wait('!!'+find('.status-success'));
  }
  async function range(name,value){
    await js(`(()=>{
      const slider=${find('input[aria-label="'+name+'"]')};
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'${value}');
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
  }
  if(id==='coord-convert'){
    await upload('116.3912757,39.906217\n121.473701,31.230416','coordinates.csv');
    const card=find('.gc-compare');
    await wait(card+'?.textContent.includes("554.67 米")');
    await range('当前点',2);
    await wait(card+'?.textContent.includes("481.25 米") && '+find('.gc-list button[aria-pressed=true]')+'.textContent.includes("第 2 行")');
    await clipboard.clear();
    await press('.gc-compare','复制此点');
    for(let n=0;n<100&&!((await clipboard.readText()).includes('121.478'));n++)
      await new Promise(resolve=>setTimeout(resolve,40));
    assert.equal(await clipboard.readText(),'121.4782241, 31.2284737');
    await js(find('button[aria-label="上一个点"]')+'.click()');
    await wait(card+'?.textContent.includes("554.67 米")');
    return;
  }
  assert.equal(id,'geojson-map');
  const polygon={type:'Polygon',coordinates:[[[120,30],[120.1,30],[120.1,30.1],[120,30]]]};
  await upload(JSON.stringify({type:'GeometryCollection',geometries:[polygon,
    {type:'MultiPoint',coordinates:Array.from({length:51},(_,i)=>[120+i/1000,30+i/1000])}
  ]}),'boundary.geojson');
  const metrics=find('.gm-metrics');
  await wait(metrics+'?.textContent.includes("35,427.05") && '+metrics+'.textContent.includes("53,479,122.90")');
  await press('.gm-main','要素清单');
  await press('.gm-list','下一批');
  await press('.gm-list','51 · Point');
  await wait(find('.gm-marker[aria-pressed=true]')+'?.dataset.feature==="51"');
  assert.doesNotMatch(await js(metrics+'.textContent'),/面积|周长/);
  await range('地图缩放',400);
  await wait(find('.gm-scale output')+'?.textContent==="400%" && '+find('.gm-marker[aria-pressed=true]')+'?.dataset.feature==="51"');
  await press('.gm-main','全图');
};
