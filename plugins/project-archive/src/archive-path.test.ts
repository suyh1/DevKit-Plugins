import { it, expect } from 'vitest';
import { archiveInput, findArchiveFolder } from './archive-path';
  it.each([
    ['linux', '/srv/repos', '/srv/repos/app'],
    ['darwin', '/Users/team/repos', '/Users/team/repos/app'],
    ['win32', 'D:\\源码', 'D:\\源码\\app'],
    ['win32', '\\\\nas\\code', '\\\\nas\\code\\app'],
  ])('总览项目路径复用最具体的本机授权 %s %s', (platform, path, target) => {
    const root = { path, platform }, nested = { path: target, platform };
    const suggestion = archiveInput({text:'项目打包 "' + target + '"'});
    expect(suggestion).toMatchObject({ level: 6, path: target });
    expect(findArchiveFolder([root], target)).toEqual({ root, folder: ['app'] });
    expect(findArchiveFolder([root, nested], target)).toEqual({ root: nested, folder: [] });
    expect(findArchiveFolder([root], path + '-other')).toBeUndefined();
    expect(findArchiveFolder([{ ...root, hostId: 'ssh' }], target)).toBeUndefined();
  });
  it.each(['/srv/repos/api', 'D:\\研发项目\\API 服务', '\\\\nas\\code\\前端'])('项目打包带入完整目录 %s', path => {
    expect(archiveInput({text:'代码项目打包 "' + path + '"'})).toMatchObject({ level: 6, path: path });
  });
