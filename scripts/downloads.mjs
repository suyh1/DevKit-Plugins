import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const catalog = 'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/official-plugins.json';
export function downloads(plugins, english) {
  const lines = [english
    ? 'Choose the SSH target platform. Offline upgrades also need the [signed catalog](' + catalog + '). Search requires a host with plugin API 2. DevKit 3.5.0 includes search.'
    : '远程托管按 SSH 目标机选择。离线升级请同时下载[签名清单](' + catalog + ')。搜索插件需要支持插件接口 2 的主程序，DevKit 3.5.0 已内置搜索。'];
  for (const group of Object.values(Object.groupBy(plugins, item => item.category))) {
    lines.push('', '### ' + (english ? group[0].categoryEn : group[0].categoryName), '');
    for (const p of group) {
      const name = english ? p.nameEn : p.name;
      const platform = english && p.targetName ? ' (' + p.targetName + ')' : '';
      lines.push('- ' + name + platform + ' · [' + p.filename + '](' + p.url + ')');
    }
  }
  return lines.join('\n');
}

export function releaseNotes(plugins) {
  return '## English\n\n' + downloads(plugins,true) + '\n\n## 简体中文\n\n' + downloads(plugins,false) + '\n';
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { plugins } = JSON.parse(await readFile('dist/official-plugins.json','utf8'));
  for (const name of ['README.md','README.zh-CN.md']) {
    const original = (await readFile(name,'utf8')).replaceAll('\r\n','\n');
    const next = original.replace(/<!-- downloads -->[^]*?<!-- end downloads -->/, () =>
      '<!-- downloads -->\n' + downloads(plugins,name === 'README.md') + '\n<!-- end downloads -->');
    if (!original.includes('<!-- end downloads -->') || !original.includes('<!-- downloads -->')) throw new Error('Missing downloads section');
    if (next === original) continue;
    if (process.argv.includes('--check')) throw new Error('Run npm run docs:update after building plugins');
    await writeFile(name,next);
  }
}
