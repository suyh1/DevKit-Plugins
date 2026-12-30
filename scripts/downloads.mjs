import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import categories from '../registry/categories.json' with { type: 'json' };
import { lockPath, libraryUrl, descriptors, packageUrl, readJson, releaseUrl, targets } from './descriptors.mjs';

const defaultSequence = await readJson(lockPath).then(lock=>lock.sequence).catch(error=>{
  if (error.code !== 'ENOENT') throw error;
  return 1;
});
const unpublished = english => english ? 'In development · not yet published' : '开发中 · 尚未发布';
function releaseSource(commit) {
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/.test(commit)) throw Error('Expected a release commit SHA');
  return 'https://github.com/suyh1/DevKit-Plugins/blob/' + commit + '/';
}
const categoryName = (node, english) => english ? node.en : node.zh;
const byOrder = (a, b) => a.node.order - b.node.order;

function byCategory(plugins) {
  const leaves = Object.entries(Object.groupBy(plugins, p => p.category)).map(([id, items]) => {
    const node = categories[id];
    if (!node?.parent || !Object.hasOwn(categories, node.parent))
      throw new Error('Expected a registered subcategory: ' + id);
    return { node, items };
  });
  return Object.entries(Object.groupBy(leaves, leaf => leaf.node.parent))
    .map(([id, children]) => ({ node: categories[id], children: children.sort(byOrder) }))
    .sort(byOrder);
}

const packageName = (item, english) => english ? item.nameEn + (item.targetName ? ' (' + item.targetName + ')' : '') : item.name;
// Explicit anchors keep deep links stable across translations and category renames.
function navigation(groups, english, page = '') {
  return groups.map(({ node, children }) => {
    const title = categoryName(node, english);
    const links = children.map(({ node: child }) =>
      '[' + categoryName(child, english) + '](' + page + '#category-' + child.id + ')').join(' · ');
    return page ? '### ' + title + '\n\n' + links : '- **' + title + '**  ' + links;
  }).join(page ? '\n\n' : '\n');
}

function appendSections(lines, groups, english, heading, render) {
  for (const { node, children } of groups) {
    lines.push('', heading + ' ' + categoryName(node, english));
    for (const { node: child, items } of children) {
      lines.push('', '<a name="category-' + child.id + '"></a>', '', heading + '# ' + categoryName(child, english), '');
      items.forEach(render);
    }
  }
}

const remoteFolderAccess = english => english
  ? 'To select host folders directly in the shared web interface, use DevKit 4.2.0 or later on the host and update the relevant plugin. You need full remote administrator access and permission for the action in that workspace. For a shared password, use DevKit 4.2.1 or later and enable full remote management for that password on the host. Named visitors retain their own permissions.'
  : '在共享网页直接选择主机目录，需要主机使用 DevKit 4.2.0 或更高版本并更新对应插件。使用者须同时具备完整远程管理权限和对应栏目操作权限。使用通用口令时，请将主机升级到 DevKit 4.2.1 或更高版本，在「局域网共享 → 共享设置」开启「通用口令完整远程管理」。独立访客仍按各自授权访问。';

function installOptions(english, sequence) {
  const catalogUrl = libraryUrl(sequence);
  return english ? [
    '- **Use DevKit 4.0 or later** for this catalog. In **Official plugins**, check for updates. Reinstall any plugin marked incompatible from a verified source.',
    '- ' + remoteFolderAccess(english),
    '- **Choose individual plugins** from a category. Save the packages and [plugin-catalog-v3.json](' + catalogUrl + ') together. This file contains the matching signed receipts. Keep its original filename.',
    '- **Get the whole library** in DevKit under **Official plugins → Online installation → Download all plugins**. Choose a destination and copy the entire `DevKit-Plugins` folder. It includes all platforms, category folders and the offline signatures.',
    '- **Install offline** under **Official plugins → Offline installation → Choose folder**. Install and enable the plugin to display its entries.',
  ] : [
    '- **请使用 DevKit 4.0 或更高版本**。在「官方插件」检查更新。若显示不兼容，请从已验证的来源重新安装相应插件。',
    '- ' + remoteFolderAccess(english),
    '- **手动下载**时，按分类选择插件包，将它们和配套的 [plugin-catalog-v3.json](' + catalogUrl + ') 放在同一文件夹。该文件包含离线签名凭证，请保留原文件名。',
    '- **下载整库**时，在 DevKit 中打开 **官方插件 → 在线安装 → 下载全部插件**，选择保存位置。复制整个 `DevKit-Plugins` 文件夹，其中包含按分类存放的全平台插件包和离线签名文件。',
    '- **离线安装**时，打开 **官方插件 → 离线安装 → 选择文件夹**。安装并启用插件后显示相关入口。',
  ];
}

export function downloads(plugins, english, sequence = defaultSequence) {
  const groups = byCategory(plugins);
  const lines = [english ? '## Downloads by category' : '## 按分类下载插件', '',
    navigation(groups, english), '', ...installOptions(english, sequence), '', english
    ? 'For remote hosting, match the SSH target platform. Search requires API 2, tools require API 3 and workspace extensions and drivers require API 4. Choose serial drivers for the local host.'
    : '远程托管按 SSH 目标机选择。搜索需要接口 2，工具需要接口 3，工作区扩展和驱动需要接口 4。串口驱动按运行主机选择。'];
  appendSections(lines, groups, english, '###', p => {
    const summary = english ? p.descriptionEn : p.description;
    lines.push('- **' + packageName(p, english) + '** · ' + (p.published === false ? unpublished(english) : '[' + p.filename + '](' + p.url + ')') + '<br>', '  ' + summary);
  });
  return lines.join('\n');
}

export function releaseNotes(plugins, sequence, commit) {
  const source = releaseSource(commit);
  const groups = byCategory(plugins);
  return [true, false].map(english => {
    const suffix = english ? '.md' : '.zh-CN.md';
    const readme = source + 'README' + suffix;
    return [english ? '## English' : '## 简体中文', '',
      '[' + (english ? 'All downloads' : '完整下载目录') + '](' + readme + ') · [' +
        (english ? 'Plugin guide' : '插件指南') + '](' + source + 'docs/plugins' + suffix + ')',
      '', navigation(groups, english, readme), '', english ? '**Installation**' : '**安装方式**',
      '', ...installOptions(english, sequence)].join('\n');
  }).join('\n\n') + '\n';
}

export function batchNotes(plugins, sequence, commit) {
  const source = releaseSource(commit);
  const index = '[All downloads](' + source + 'README.md) · [完整下载目录](' + source + 'README.zh-CN.md) · ' +
    '[Offline signatures / 离线签名文件](' + libraryUrl(sequence) + ')\n\n' +
    'Archived links can expire. [Current packages and matching signatures](' + releaseUrl + '). ' +
    '历史链接可能过期，请使用[当前插件包和配套签名](' + releaseUrl + ')。';
  if (plugins.length > 100) return plugins.length + ' packages / ' + plugins.length + ' 个插件包\n\n' + index;
  const lines = [index];
  for (const { node, children } of byCategory(plugins)) {
    lines.push('', '## ' + node.en + ' / ' + node.zh);
    for (const { node: child, items } of children) {
      lines.push('', '### ' + child.en + ' / ' + child.zh, '',
        '| Plugin | 插件 | Download / 下载 |', '| --- | --- | --- |');
      for (const p of items) lines.push('| ' + packageName(p, true).replaceAll('|', '\\|') + ' | ' +
        p.name.replaceAll('|', '\\|') + ' | [' + p.filename + '](' + p.url + ') |');
    }
  }
  return lines.join('\n') + '\n';
}

export function packages(specs) {
  return specs.flatMap(spec => (spec.targets || [null]).map(target => {
    const id = target ? spec.id + '-' + target : spec.id;
    const filename = id + '-' + spec.version + '.devkit-plugin';
    const targetName = target && targets[target];
    if (target && !targetName) throw new Error('Unknown target ' + target);
    return { ...spec, name:spec.name + (target ? '（' + targetName + '）' : ''), id, targetName, filename,
      url: packageUrl(spec.release, filename) };
  }));
}

export function guide(specs, english, sequence = defaultSequence) {
  const catalogUrl = libraryUrl(sequence);
  const groups = byCategory(specs);
  const lines = [english ? '# Official plugin guide' : '# 官方插件功能与使用指南', '',
    english ? 'Use DevKit 4.0 or later. Open **Official plugins** in the desktop sidebar on the host. Switch catalogs on this page. **Online installation** shows the official online catalog. **Offline installation** shows only verified plugins from your chosen folder. Both modes use the same cards, category filters and controls for enabling or disabling plugins.'
      : '请使用 DevKit 4.0 或更高版本。在提供功能的主机上，从桌面端侧栏打开 **官方插件**。在同一页切换插件库。**在线安装** 显示官方在线库，**离线安装** 只显示指定文件夹中通过校验的插件。两种模式共用插件卡片、分类筛选和启用、停用操作。',
    '', english ? 'Install and enable a plugin to display its tools, workspaces or extra features. Disabling or uninstalling a plugin hides its entries. Shared visitors also need permission for the corresponding workspace. The desktop command supports disable, enable, update and uninstall.'
      : '安装并启用插件后显示对应工具、共享栏目或扩展功能。停用或卸载插件时隐藏相关入口。共享访客还需要对应栏目的访问权限。桌面命令也支持停用、启用、更新和卸载。',
    '', remoteFolderAccess(english),
    '', english ? '[Downloads and compatibility](../README.md) · [简体中文](plugins.zh-CN.md)' : '[下载与兼容性](../README.zh-CN.md) · [English](plugins.md)',
    '', english ? '## Browse by category' : '## 按分类查看插件', '', navigation(groups, english),
    '', english ? '## Install offline from a folder' : '## 从文件夹离线安装', '',
    english ? '1. Choose **Online installation → Download all plugins** and select a destination. Copy the entire `DevKit-Plugins` folder, including packages for every platform grouped by category and the offline signatures. For manual downloads, choose packages from the [download index](' + releaseUrl + ') and include the matching [plugin-catalog-v3.json](' + catalogUrl + ').'
      : '1. 在 **在线安装 → 下载全部插件** 中选择保存位置。复制整个 `DevKit-Plugins` 文件夹，保留按分类存放的全平台插件包和离线签名文件。也可以从[下载目录](' + releaseUrl + ')手动下载所需插件和配套的 [plugin-catalog-v3.json](' + catalogUrl + ')。',
    english ? '2. Open **Official plugins → Offline installation → Choose folder** on the offline computer. DevKit scans subfolders at any depth, groups verified packages by metadata and shows the highest compatible version of each plugin. You can mix files or rename folders. The latest packages include bilingual descriptions, categories and platforms in `plugin.json`.'
      : '2. 在离线电脑上打开 **官方插件 → 离线安装 → 选择文件夹**。DevKit 会扫描任意层级的子文件夹，按官方元数据归类，每个插件只显示最高可用版本。可以混放文件或重命名文件夹。新版包内的 `plugin.json` 含双语介绍、分类和平台信息。',
    english ? '3. Install one package or select several to install together. Installation stays offline and leaves the original files intact. After adding files, select **Rescan**.'
      : '3. 可以单独安装，也可以勾选多个插件一起安装。安装过程无需联网，原文件保持不变。添加新包后点击 **重新扫描**。',
    '', english ? '### Offline commands' : '### 离线管理命令', '',
    english ? '| Action | Command |' : '| 操作 | 命令 |', '| --- | --- |',
    ...[
      ['folder "./plugins"', 'Use the plugins folder in the current directory', '将当前目录下的 plugins 文件夹设为离线来源'],
      ['offline', 'List offline packages and verification results', '查看离线插件库和校验结果'],
      ['offline --json', 'Show the same results as JSON', '以 JSON 输出扫描结果'],
      ['install excel --offline', 'Install or update Excel from this folder only', '只从该文件夹安装或更新 Excel 插件'],
      ['folder --clear', 'Forget the folder and keep the files and installed plugins', '忘记文件夹，保留原文件和已安装的插件'],
    ].map(([command, en, zh]) => '| ' + (english ? en : zh) + ' | `devkit plugin ' + command + '` |')];
  appendSections(lines, groups, english, '##', (p, index) => {
    const text = key => p[key + (english ? 'En' : '')];
    if (index) lines.push('');
    lines.push('#### ' + text('name') + ' · v' + p.version, '', text('description'), '',
      (english ? '- **Open** ' : '- **入口** ') + text('entry'),
      (english ? '- **Input** ' : '- **输入** ') + text('input'),
      (english ? '- **Result** ' : '- **结果** ') + text('output'),
      (english ? '- **Compatibility** Plugin API ' : '- **兼容性** 插件接口 ') + p.apiVersion +
        (p.kind === 'driver' ? (english ? ' · Match the local host' : ' · 按运行主机选择') : p.targets ? (english ? ' · Match the remote target' : ' · 按远程目标机选择') : (english ? ' · All desktop platforms' : ' · 通用包，适用于全部桌面平台')));
    if (p.published === false) lines.push('- ' + unpublished(english));
    else for (const item of packages([p])) lines.push('- ' + (item.targetName ? item.targetName + ' · ' : '') + '`devkit plugin install ' + item.id + '` · [' + item.filename + '](' + item.url + ')');
  });
  return lines.join('\n') + '\n';
}

export function readme(original, specs, english, sequence = defaultSequence) {
  const section = /<!-- downloads -->[^]*?<!-- end downloads -->/.exec(original);
  if (!section) throw new Error('Missing downloads section');
  const header = original.slice(0, section.index);
  const label = english ? 'Downloads' : '下载插件';
  const headerLink = english ? /\[Downloads\]\([^)]+\)/ : /\[下载插件\]\([^)]+\)/;
  if (!headerLink.test(header)) throw new Error('Missing download link in the README header');
  const link = english ? '[What each plugin does, with inputs, results and commands](docs/plugins.md)' : '[查看每个插件的功能、输入输出与安装命令](docs/plugins.zh-CN.md)';
  return header.replace(headerLink, '[' + label + '](' + releaseUrl + ')') +
    '<!-- downloads -->\n' + link + '\n\n' + downloads(packages(specs), english, sequence) + '\n<!-- end downloads -->' +
    original.slice(section.index + section[0].length);
}

export async function updateGuides(check = false, sequence = defaultSequence) {
  const specs = await descriptors();
  for (const english of [true,false]) {
    const suffix = english ? '.md' : '.zh-CN.md';
    const name = 'README' + suffix;
    const original = (await readFile(name,'utf8')).replaceAll('\r\n','\n');
    const next = readme(original, specs, english, sequence);
    for (const [filename, content] of [[name,next],['docs/plugins'+suffix,guide(specs,english,sequence)]]) {
      if (check) {
        if ((await readFile(filename,'utf8')).replaceAll('\r\n','\n') !== content) throw new Error('Run npm run docs:update for ' + filename);
      } else await writeFile(filename, content);
    }
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  await updateGuides(process.argv.includes('--check'));
