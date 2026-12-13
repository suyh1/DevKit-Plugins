import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pack } from '../sdk/package.mjs';
import { packageUrl } from './descriptors.mjs';

export async function createLayoutFixtures(destination, seal) {
  const id = 'layout-' + randomUUID().replaceAll('-', '');
  const ui = [];
  const files = {};
  function add(id, name, slot, component, variant, children, read) {
    const layout = 'layouts/' + id + '.json';
    const mode = ['shell.status','overview.widgets'].includes(slot) ? 'append' : 'replace';
    ui.push({id, name, slot, mode, surfaces:['desktop'], layoutVersion:1, layout, ...(read && {read})});
    files[layout] = JSON.stringify({component, variant, children, ...(read && {limit:4})});
  }
  add('top','顶部导航','shell.navigation','navigation','top',['entries']);
  add('floating','浮动导航','shell.navigation','navigation','floating',['entries']);
  add('left','左侧主框架','shell.layout','frame','left',['navigation','content','status']);
  add('cards','简洁工具卡片','tool.card','card','plain',['icon','title','description','actions']);
  add('columns','分栏总览','overview.layout','overview','columns',['search','actions']);
  add('recent','最近访问的工具','overview.widgets','toolLinks','history',['title','links'],'history');
  add('jobs','正在执行的任务','shell.status','counter','running',['label','value']);
  const manifest = {id, logicalId:id, publisher:'suyh1', format:2, apiVersion:1, kind:'ui', capability:'ui-v1',
    name:'专注工作台 · 导航、总览、常用工具与任务状态', nameEn:'Focus layout', icon:'palette',
    description:'按需组合导航、总览、工具卡片和状态栏。', descriptionEn:'Choose areas for the workbench.',
    category:'experience.layout', categoryName:'界面与布局', categoryEn:'Interface and layout',
    domains:['devkit'], taxonomyVersion:'1.0', contributes:{ui}, primaryEntry:'ui/top', platforms:['all'],
    outcome:'组合常用工作台区域', translations:{categories:{'experience.layout':['界面与布局','Interface and layout']},
      domains:{devkit:['DevKit','DevKit']}, 'entry-groups':{ui:['界面','UI']}}};
  for (const [directory, version] of [['layout-bundle','1.0.0'],['layout-invalid','2.0.0']]) {
    const target = path.join(destination,directory);
    await mkdir(target);
    if (directory === 'layout-invalid') {
      files['layouts/left.json'] = JSON.stringify({component:'frame',variant:'left',children:['navigation','status']});
    }
    const archive = await pack(target,{...manifest,version},files);
    const item = {...manifest,...archive,url:packageUrl(undefined,archive.filename)};
    await writeFile(path.join(target,'official-plugins.json'), JSON.stringify(seal({schema:2,plugins:[item]})));
  }
}
