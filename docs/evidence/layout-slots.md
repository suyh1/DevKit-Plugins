# 六个声明式布局区域

Windows x64 · 2026-12-13 · [DevKit 9d2f242](https://github.com/suyh1/DevKit/commit/9d2f2425202d8b0a711436ce547aa6a6f3cad55b) · [DevKit-Plugins 17955d6](https://github.com/suyh1/DevKit-Plugins/commit/17955d60fc0bb99f0db2aa319e3a5b06bcc3c918)

使用 npm run dev:plugins -- --changed --smoke 校验八个布局包。紧凑导航、宽松导航、右侧框架、纵向总览、强调色卡片、收藏、最近使用、标签计数都以各自的 SHA-256 导入。确认替换前展示新旧名称。试用取消、授权取消、重新授权、排序与撤销、模拟存储故障、菜单、整体恢复通过。390 与 1360 像素检查设置、总览、状态菜单无横向溢出。旧断言把所有单选区当导航，已改为按四个单选插槽分别验证，新增六区组合。尚需对升级撤权、未保存草稿和重启恢复做端到端检查。

宿主 npm run build 及 npm test 298、test:dev-plugins 22、test:release 16、test:docs 8 通过。插件 build 与 verify --development、test:docs 4、npm test 138 + 103、test:host 445 + 15 通过，Linux 转发两项仅在 Windows 跳过。严格检查仍有 461 行候选，97 个文件。首轮类型检查发现持久化偏好解析错误，已修复并重测。

[上一轮 7258aff 四平台 Electron](https://github.com/suyh1/DevKit-Plugins/actions/runs/49108881122) 六包通过。[共享初跑](https://github.com/suyh1/DevKit/actions/runs/49108877713) 缺依赖且旧权限预期漏掉协议。宿主 [20a2f6a](https://github.com/suyh1/DevKit/commit/20a2f6ab799d776a8324e5d97e24ded676d28653) 使用完整权限声明并安装依赖。[复跑](https://github.com/suyh1/DevKit/actions/runs/49109439412) 待核对。本机 reader、editor 和桌面在 1340 / 390 像素均走过 28 栏目，已有记录读写及权限 56 项。
