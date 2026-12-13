# 服务回归迁移

## 首批 82b3b49 / 294131f

逐文件校验 13 个测试文件、6 个配套脚本的内容。仅调整导入和路径。在插件仓库运行 npm run test:services，Windows 通过 74 项，2 项 Linux 路由和回滚测试仅在 Linux 执行。插件 test:host 首次找不到宿主，改为显式 DEVKIT_HOST_REPO，另设 DEVKIT_TEST_PLUGINS=1 重跑签名交付用例，5/5。宿主单独构建成功，298 项前端测试通过，服务测试跳过 10 项。

[四平台归档与服务](https://github.com/suyh1/DevKit/actions/runs/49112424462)、[Windows 路由与 Linux 三机转发](https://github.com/suyh1/DevKit/actions/runs/49112424521)、[真实数据库和容器及四平台共享页面](https://github.com/suyh1/DevKit/actions/runs/49112432311)、[四平台插件联调](https://github.com/suyh1/DevKit-Plugins/actions/runs/49112436419) 全部成功。以上为 CI 运行器，未在用户机配置路由。

## 混合套件 11e0a5d / 26a628f

从 6 份混合测试分出真实包场景，保留无插件启动、损坏配置、未知入口、文件共享、恢复和 SSH 等宿主检查。插件仓库 tests/services/service-fixture.mjs 负责业务样例。第一次迁移时提前读取注册表，9 项归档测试报未启用。改成访问模块的当前导出后复跑，test:services 为 74 通过、2 仅 Linux，test:integration 11/11，test:host 在设置 DEVKIT_TEST_PLUGINS=1 和 DEVKIT_HOST_REPO 后为 445+15 通过。宿主 6 个原文件无插件执行 32/32，含真实本机 SSH。宿主 npm test 298，test:dev-plugins、test:release、test:docs 分别 24、16、8 通过。

另用 git checkout-index 导出到无相邻插件仓库的目录，npm ci --ignore-scripts、build、test 298、test:projects 38、test:ops 3、test:http 26、插件和离线模块 55 全通过。余下 2 项跳过为文件提交错误注入和线上官方目录。后者先前实际请求 v2 目录为 404，本次不发布。尚需重新冻结最终宿主。

## 实机时序与桌面回归

- 11e0a5d / 26a628f 两仓 macOS 运行 49113074013、49113078571 在 TCP 连接结束时收到重置。c3aef0b 新增服务端已接收客户端的断言后通过。49113542796、49113548375 随后在 macOS 首次启用服务时返回 404，预期为数据损坏 503。
- bccbd16 在文件通知之前比较激活记录目录的变化。关闭事件通知的独立观察者验证导入、停用、恢复和卸载。Windows 20 项契约、11 项集成通过。[四平台归档和服务](https://github.com/suyh1/DevKit/actions/runs/49114071669) 全绿。[四平台插件回归](https://github.com/suyh1/DevKit-Plugins/actions/runs/49114080756) 首次 Windows 历史重试拿到 failed，原日志未记录子进程原因，已触发失败作业重跑。
- 41571f8 / 182b87c 两仓核对远端，真实业务的 Electron 用例和命令行检查迁到 scripts/desktop。Windows 运行 test:dev-plugins 并启用 DEVKIT_TEST_CROSS_REPO_UI，24 项通过。shared-flows 28 栏目、56 项权限和 sharing-settings 实测通过，包含 390 与 1340 像素。宿主 298 + 24 + 16 + 8、插件 test:host 445 + 15 通过。本批未逐项复跑所有迁移的桌面场景。
- Windows 独立 ZIP 解压运行，原始包 027cdb0e2998627481b6914443c9579a2fece29c2bcb43d08ed3be77a0ac2ada。先前缺校验目录，补目录后旧搜索包缺文件清单。改用现构建的 V2 签名测试包。无目录时预览会显示未收录，另用已验证目录复查尚未安装。无插件及带候选包两轮通过。候选包测试只在临时解压副本启动前更换公钥，不计入最终冻结验收。
