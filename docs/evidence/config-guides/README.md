# 配置、恢复与协作联调

ecb566f / ea4b9c7 · Windows x64，Node 24.14.1。两仓推送后核对 origin/main。插件发布锁未改动。

- 17 个实际业务包声明目录说明。两个 posttest 和显式 npm run dev:plugins -- --smoke --changed 核对启用集合。18 个栏目和一个工具 390、1360 像素检查通过，Mock 数据示例实际运行。[包摘要与入口](desktop.txt)
- node scripts/dev-regression.mjs sharing-settings 实测 27 个说明分组，检查展开、焦点、主操作与横向溢出。首次截图在入场动效中，改为等待动效完成后复查。[375](storage-375.png) · [768](storage-768.png) · [1440](storage-1440.png)
- 在同次联调的协作流程中连续两次未找到 HTTP 工作台样例。保存请求未完成时导入按钮仍可点击，操作锁会直接忽略请求。修复后暂缓实际保存响应以断言按钮禁用，随后验证表单导入、生成、发布、桌面与浏览器传输、白板绘图和手机布局。单独 collab 复跑亦通过。
- 宿主 298、25、16、8、38 通过。插件构建 62 包，开发校验通过，138 + 103 通过，两项 Linux 专用跳过，test:host 445 + 15，test:integration 12 含原文件归属、冲突、历史数据复开。最初配置弹窗钩子位置引起类型错误，已改至实际面板并复跑。严格扫描仍有 235 行候选，增量无新增。
- [前批四平台兼容](https://github.com/suyh1/DevKit-Plugins/actions/runs/49114080756) 重跑通过。Windows 历史重试首次失败原因未确定，增加失败时显示测试子进程输出。[四平台共享实测](https://github.com/suyh1/DevKit/actions/runs/49114551160) 全部通过。新配置版本单独跟踪 [49115776454](https://github.com/suyh1/DevKit-Plugins/actions/runs/49115776454)。未将前批结果视为本批冻结验收。
