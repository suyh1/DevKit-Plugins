import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { base, descriptors, targets } from './descriptors.mjs';

const catalog = base + 'official-plugins.json';
const release = 'https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins';
export function downloads(plugins, english) {
  const lines = [english
    ? 'For remote hosting, match the SSH target platform. Search requires plugin API 2 and optional tools require API 3. DevKit 3.5.0 includes these features.'
    : '远程托管按 SSH 目标机选择。搜索插件需要接口 2，工具插件需要接口 3。DevKit 3.5.0 已内置这些功能。',
    '', english
      ? 'To install offline, save the packages and [signed catalog](' + catalog + ') in one folder. In **Official plugins**, choose **Offline installation → Choose folder**. DevKit 3.5.0 supports **Offline import** for one package at a time.'
      : '离线使用时，把插件包和[签名清单](' + catalog + ')放在同一文件夹，打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 3.5.0 请用 **离线导入** 逐个安装。'];
  for (const group of Object.values(Object.groupBy(plugins, item => item.category))) {
    lines.push('', '### ' + (english ? group[0].categoryEn : group[0].categoryName), '');
    for (const p of group) {
      const name = english ? p.nameEn : p.name;
      const platform = english && p.targetName ? ' (' + p.targetName + ')' : '';
      const summary = english ? p.descriptionEn : p.description;
      lines.push('- **' + name + platform + '** · [' + p.filename + '](' + p.url + ')  ', '  ' + summary);
    }
  }
  return lines.join('\n').replaceAll('  \n','<br>\n');
}

export function releaseNotes(plugins) {
  return '## English\n\n' + downloads(plugins,true) + '\n\n## 简体中文\n\n' + downloads(plugins,false) + '\n';
}

export function packages(specs) {
  return specs.flatMap(spec => (spec.targets || [null]).map(target => {
    const id = target ? spec.id + '-' + target : spec.id;
    const filename = id + '-' + spec.version + '.devkit-plugin';
    const targetName = target && targets[target];
    if (target && !targetName) throw new Error('Unknown target ' + target);
    return { ...spec, name:spec.name + (target ? '（' + targetName + '）' : ''), id, targetName, filename, url:base + filename };
  }));
}

export function guide(specs, english) {
  const lines = [english ? '# Official plugin guide' : '# 官方插件功能与使用指南', '',
    english ? 'Open **Official plugins** in the desktop sidebar on the host. Older versions have this entry in Preferences. To install online, check for updates and select a package or run one of the commands below.'
      : '在提供功能的主机上，从桌面端侧栏打开 **官方插件**（旧版入口在偏好设置中）。在线安装可先检查更新再选择插件，也可使用下方命令。',
    '', english ? 'Existing developer tools keep their original entries. Select a file or enter text in the tool, then run it after installation. The desktop command also supports disable, enable, update and uninstall.'
      : '已有工具保留原入口。在工具内选好文件或输入内容，安装后即可执行。桌面命令也支持停用、启用、更新和卸载。',
    '', english ? '[Downloads and compatibility](../README.md) · [简体中文](plugins.zh-CN.md)' : '[下载与兼容性](../README.zh-CN.md) · [English](plugins.md)',
    '', english ? '## Install offline from a folder' : '## 从文件夹离线安装', '',
    english ? '1. Download the `.devkit-plugin` files you need from the [official release](' + release + '). Keep them together at the top level of one folder. DevKit verifies packages against its built-in or cached signed catalog. For newer packages, include the matching [official-plugins.json](' + catalog + ') in the same folder.'
      : '1. 从[官方发布页](' + release + ')下载所需的 `.devkit-plugin` 文件，直接放在同一文件夹下。DevKit 使用内置或已缓存的签名清单校验插件。若下载的版本较新，请把配套的 [official-plugins.json](' + catalog + ') 也放在该文件夹下。',
    english ? '2. Copy the folder to the offline computer. In the desktop sidebar, open **Official plugins → Offline installation → Choose folder**. DevKit remembers the folder and lists its packages without installing them. Subfolders are skipped.'
      : '2. 把文件夹复制到离线电脑，从桌面端侧栏打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 会记住这个文件夹，只列出当前层的插件包，不自动安装。',
    english ? '3. Install one package or select several to install together. Installation stays offline and leaves the original files intact. After adding files, select **Rescan**.'
      : '3. 可以单独安装，也可以勾选多个插件一起安装。安装过程无需联网，原文件保持不变。添加新包后点击 **重新扫描**。',
    '', english ? 'DevKit 3.5.0 requires **Offline import** for each file. Folder installation requires a newer desktop version. You can still import individual files after upgrading.'
      : 'DevKit 3.5.0 请用 **离线导入** 逐个安装。使用文件夹安装需升级桌面端，升级后仍可单独导入一个文件。'];
  for (const group of Object.values(Object.groupBy(specs, p => p.category))) {
    lines.push('', '## ' + (english ? group[0].categoryEn : group[0].categoryName));
    for (const p of group) {
      const text = key => p[key + (english ? 'En' : '')];
      lines.push('', '### ' + text('name') + ' · v' + p.version, '', text('description'), '',
        (english ? '- **Open** ' : '- **入口** ') + text('entry'),
        (english ? '- **Input** ' : '- **输入** ') + text('input'),
        (english ? '- **Result** ' : '- **结果** ') + text('output'),
        (english ? '- **Compatibility** Plugin API ' : '- **兼容性** 插件接口 ') + p.apiVersion +
          (p.targets ? (english ? ' · Match the remote target' : ' · 按远程目标机选择') : (english ? ' · All desktop platforms' : ' · 通用包，适用于全部桌面平台')));
      for (const item of packages([p])) lines.push('- ' + (item.targetName ? item.targetName + ' · ' : '') + '`devkit plugin install ' + item.id + '` · [' + item.filename + '](' + item.url + ')');
    }
  }
  return lines.join('\n') + '\n';
}

export async function updateGuides(check = false) {
  const specs = await descriptors();
  for (const english of [true,false]) {
    const suffix = english ? '.md' : '.zh-CN.md';
    const name = 'README' + suffix;
    const original = (await readFile(name,'utf8')).replaceAll('\r\n','\n');
    const section = /<!-- downloads -->[^]*?<!-- end downloads -->/;
    if (!section.test(original)) throw new Error('Missing downloads section');
    const link = english ? '[What each plugin does, with inputs, results and commands](docs/plugins.md)' : '[查看每个插件的功能、输入输出与安装命令](docs/plugins.zh-CN.md)';
    const next = original.replace(section, () => '<!-- downloads -->\n' + link + '\n\n' + downloads(packages(specs),english) + '\n<!-- end downloads -->');
    for (const [filename, content] of [[name,next],['docs/plugins'+suffix,guide(specs,english)]]) {
      if (check) {
        if ((await readFile(filename,'utf8')).replaceAll('\r\n','\n') !== content) throw new Error('Run npm run docs:update for ' + filename);
      } else await writeFile(filename, content);
    }
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await updateGuides(process.argv.includes('--check'));
