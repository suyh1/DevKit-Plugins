import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { base, descriptors, targets } from './descriptors.mjs';

const catalog = base + 'official-plugins.json';
const release = 'https://github.com/suyh1/DevKit-Plugins/releases/tag/official-plugins';
export function downloads(plugins, english) {
  const lines = [english
    ? 'For remote hosting, match the SSH target platform. Search requires API 2, tools require API 3 and workspace extensions and drivers require API 4. Choose serial drivers for the local host. DevKit 3.5.0 still uses its built-in features.'
    : '远程托管按 SSH 目标机选择。搜索需要接口 2，工具需要接口 3，工作区扩展和驱动需要接口 4。串口驱动按运行主机选择。DevKit 3.5.0 继续使用原有内置功能。',
    '', english
      ? 'In **Online installation**, choose **Download all plugins** to save the latest packages for all platforms and the [signed catalog](' + catalog + ') under `DevKit-Plugins`, organized by category. In **Official plugins**, choose **Offline installation → Choose folder**. DevKit 3.5.0 supports **Offline import** for one package at a time.'
      : '在 **在线安装** 中选择 **下载全部插件**，将全平台最新版按分类保存到 `DevKit-Plugins`，附带[签名清单](' + catalog + ')。打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 3.5.0 请用 **离线导入** 逐个安装。'];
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
    english ? 'Open **Official plugins** in the desktop sidebar on the host. Older versions have this entry in Preferences. Switch catalogs on this page. **Online installation** shows the official online catalog. **Offline installation** shows only verified plugins from your chosen folder. Both modes use the same cards, category filters and controls for enabling or disabling plugins.'
      : '在提供功能的主机上，从桌面端侧栏打开 **官方插件**（旧版入口在偏好设置中）。在同一页切换插件库。**在线安装** 显示官方在线库，**离线安装** 只显示指定文件夹中通过校验的插件。两种模式共用插件卡片、分类筛选和启用、停用操作。',
    '', english ? 'Existing developer tools keep their original entries. Select a file or enter text in the tool, then run it after installation. The desktop command also supports disable, enable, update and uninstall.'
      : '已有工具保留原入口。在工具内选好文件或输入内容，安装后即可执行。桌面命令也支持停用、启用、更新和卸载。',
    '', english ? '[Downloads and compatibility](../README.md) · [简体中文](plugins.zh-CN.md)' : '[下载与兼容性](../README.zh-CN.md) · [English](plugins.md)',
    '', english ? '## Install offline from a folder' : '## 从文件夹离线安装', '',
    english ? '1. Choose **Online installation → Download all plugins** and select a destination. Copy the entire `DevKit-Plugins` folder, including its category folders and signed catalog. For manual downloads from the [official release](' + release + '), include the matching [official-plugins.json](' + catalog + ') for versions the offline computer does not yet recognize.'
      : '1. 在 **在线安装 → 下载全部插件** 中选择保存位置。复制整个 `DevKit-Plugins` 文件夹，保留分类目录和签名清单。也可以从[官方发布页](' + release + ')手动下载所需插件，离线电脑尚未收录的版本需带上配套的 [official-plugins.json](' + catalog + ')。',
    english ? '2. Open **Official plugins → Offline installation → Choose folder** on the offline computer. DevKit scans subfolders at any depth, groups verified packages by metadata and shows the highest compatible version of each plugin. You can mix files or rename folders. The latest packages include bilingual descriptions, categories and platforms in `plugin.json`.'
      : '2. 在离线电脑上打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 会扫描任意层级的子文件夹，按官方元数据归类，每个插件只显示最高可用版本。可以混放文件或重命名文件夹。新版包内的 `plugin.json` 含双语介绍、分类和平台信息。',
    english ? '3. Install one package or select several to install together. Installation stays offline and leaves the original files intact. After adding files, select **Rescan**.'
      : '3. 可以单独安装，也可以勾选多个插件一起安装。安装过程无需联网，原文件保持不变。添加新包后点击 **重新扫描**。',
    '', english ? 'DevKit 3.5.0 requires **Offline import** for each file. Folder installation requires a newer desktop version. You can still import individual files after upgrading.'
      : 'DevKit 3.5.0 请用 **离线导入** 逐个安装。使用文件夹安装需升级桌面端，升级后仍可单独导入一个文件。',
    '', english ? '### Offline commands' : '### 离线管理命令', '',
    english ? '| Action | Command |' : '| 操作 | 命令 |', '| --- | --- |',
    ...[
      ['folder "./plugins"', 'Use the plugins folder in the current directory', '将当前目录下的 plugins 文件夹设为离线来源'],
      ['offline', 'List offline packages and verification results', '查看离线插件库和校验结果'],
      ['offline --json', 'Show the same results as JSON', '以 JSON 输出扫描结果'],
      ['install excel --offline', 'Install or update Excel from this folder only', '只从该文件夹安装或更新 Excel 插件'],
      ['folder --clear', 'Forget the folder and keep the files and installed plugins', '忘记文件夹，保留原文件和已安装的插件'],
    ].map(([command, en, zh]) => '| ' + (english ? en : zh) + ' | `devkit plugin ' + command + '` |')];
  for (const group of Object.values(Object.groupBy(specs, p => p.category))) {
    lines.push('', '## ' + (english ? group[0].categoryEn : group[0].categoryName));
    for (const p of group) {
      const text = key => p[key + (english ? 'En' : '')];
      lines.push('', '### ' + text('name') + ' · v' + p.version, '', text('description'), '',
        (english ? '- **Open** ' : '- **入口** ') + text('entry'),
        (english ? '- **Input** ' : '- **输入** ') + text('input'),
        (english ? '- **Result** ' : '- **结果** ') + text('output'),
        (english ? '- **Compatibility** Plugin API ' : '- **兼容性** 插件接口 ') + p.apiVersion +
          (p.kind === 'driver' ? (english ? ' · Match the local host' : ' · 按运行主机选择') : p.targets ? (english ? ' · Match the remote target' : ' · 按远程目标机选择') : (english ? ' · All desktop platforms' : ' · 通用包，适用于全部桌面平台')));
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
