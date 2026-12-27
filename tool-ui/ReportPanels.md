# 文件与文本报告

宿主通过工具客户端上的可选 `file.Workbench` 和 `Document` 传递通用操作。类型见 [tool-types.ts](tool-types.ts)。将新面板挂在相应工具的客户端入口，保留 `Fields`、`ResultFields`、`Result` 或 `Report` 供旧宿主继续使用。开发包沿用工具现有权限和隔离加载流程。

## 文件

`FileDesk` 沿用已有文件控件并提供文件、结果、忙碌与错误状态。`pick`、`run`、`cancel`、`copy`、`download` 都由宿主执行。`onOpen` 仅可切换当前插件公开的桌面工具，参数为插件内工具名。插件不直接打开其他工作区或调用原生接口。

`sdk/tool.ts` 中的 `FileReport.details` 是可选的、可结构化克隆的显示数据。不要从它重建导出。继续以原有 `blob`、`data` 或 `rows` 作为下载和复制来源。保持原始文件大小、行数、字符数、扫描上限和其他校验。查询条件变动后应清空旧结果，只为仍属于同一文件的列表缓存列名、类型、表名等元数据。

`FileReports.tsx` 提供来源条、文件操作和可用 Esc 关闭的详情。`RecordGrid.tsx` 提供独立分页、字段分组、临时筛选、固定表头和完整记录。预览页和读取批次须分别计数。

## 文本

`TextDesk` 中的 `Frame` 保留导入、菜单、撤销、运行、状态和快捷操作。`Code` 沿用宿主编辑器、换行与最大化，`Pair` 在可用时提供可调分栏。以 `ready` 判断当前输入是否已有有效的结果。修改文本和配置用 `edit` 与 `option`，定位用 `focusDocument`。输出按文本或 React 节点渲染，禁止执行导入内容。

若默认编辑区可能折叠，可用 `openInput?.()` 调用宿主同一个输入选择器，保留文件大小和编码校验。若需将示例放在编辑标题，调用 `onSample?.()` 保留宿主的示例选择与撤销，同时设置 `Frame.inlineSample={!!desk.onSample}`。接口缺失时继续使用输入菜单。将 `run` 放到编辑标题或自定义的窄窗底栏 `Frame.footer` 时，设置 `inlineRun`，并把 `status` 放在对应内容旁，保留运行状态且避免重复操作。将 `resultRouting` 放到下载菜单时可以关闭 `Frame.showRouting`。声明过大文件分析能力的工具在命令区保留 `largeReport`，继续使用独立的本地文件处理路径。若工具已声明 `destinations`，可以从 `routes` 选取当前可用的快捷入口。仅在 `ready` 时渲染对应的 `send()` 按钮，同时保留 `resultRouting` 菜单。宿主在发送时校验目标和结果，按整份输出在新任务中打开，不接受任意内容或另传的目标。更改布局不替换宿主的另存、发送或权限检查。

## 共享样式

客户端清单设置 `"styles": true`。在 `plugins/<插件>/client/ui.css` 首行静态引入相应文件，例如

```css
@import '../../../tool-ui/FileReports.css';
```

构建脚本只内联 [client-styles.mjs](../scripts/client-styles.mjs) 中列出的本地公共样式文件。单个工具的规则限定在其面板或工具自己的类名下。新接入请参考 Excel、Parquet、SQLite 和前端代码格式化客户端，并以真实开发包进行键盘、取消、焦点恢复、窄窗与导出回读验证。

## 独立检查

在插件仓库根目录使用 Node.js 24。以下命令只检查报告工具、构建和兼容入口，不会改写发布清单。

```sh
npx tsc --noEmit -p tests/report-clients
node --test tests/report-panels.test.mjs tests/client-styles.test.mjs tests/dev-output.test.mjs tests/upgrade-fixtures.test.mjs tests/legacy-tool-layout.test.mjs
```

`tests/report-clients` 只声明这些工具使用的公开绑定。增加客户端入口时，在对应的 `tsconfig.json` 中登记入口，并核对离线类型声明与宿主提供的签名。单独检查不能替代 `npm test` 和隔离宿主联调。

验证旧宿主时使用独立目录和新的开发包。未提供新面板的宿主仍应能打开旧的 `Report`、`Result` 和文件控件。至少验证工作表切换、预览字体、代码差异、图表缩放、SVG 双图和 Protobuf 模式。再到新宿主核对相同样本的完整下载与选择范围。用键盘打开文件选择器后取消，应保留原输入及已有结果。运行期间取消后，保留源文件，撤去未完成的结果，焦点留在重新执行按钮。
