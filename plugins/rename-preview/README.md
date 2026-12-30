# 文件批量改名

插件提供两个入口。「文件批量改名预演」只处理输入的名称，可粘贴每行一个文件名或选取文件提取名称。「本机文件批量改名」在 DevKit 桌面端选择一个本机目录，核对文件后执行并留下回执。用通用口令或访客账号登录网页，同时具备完整远程管理和本栏目的改名权限时，可选择共享主机目录。预演和回执导出到浏览器，重新登录后需重新选择目录。普通访客和命令行无法执行改名。

Sign in with the shared password or a named visitor account. Full remote administrators with rename permission can select a folder on the sharing host. Select the folder again after signing in to a new session. Review the proposed changes before applying them and use the receipt for a verified undo. Ordinary visitors cannot rename files.

## 使用方法

1. 打开「本机文件批量改名」，点「选择目录」。只读取当前层名称和文件元数据，包含子目录在内最多 2,000 项。选新目录或在「目录操作」中点「解除授权」会撤销原授权。
2. 勾选要改的文件。每页最多 40 项。表头复选框只改变本页可选项。「选择范围」可追加所有筛选结果，筛选和翻页保留其他勾选。「清空全部已选」会清除跨页勾选。替换会区分大小写、匹配所有原文，包括扩展名。如果只需替换，清空编号起点。如果只需编号，留空查找文字。
3. 点「预演」核对新旧名称。例如原名「照片.jpg」，查找「照片」替换为「旅行」，起点 1、位数 3，得到「旅行-001.jpg」。按原名排序分配编号。修改规则时示例和清单同步变化，正式预演后取消勾选不会重排。预演有效期 10 分钟，可另存全部候选项为 JSON 新文件。修改规则需重新预演。
4. 核对目录、已选项数和排除项数，点「改名」并确认。系统逐项重查目录、源文件身份和目标名称。点「停止后续操作」会保留已执行结果。本批每项结果独立，部分成功时不自动反向改名。
5. 回执在本机配置目录的 `batch-rename/` 下，包含绝对目录、文件名、身份信息和操作结果，不含文件内容。重新选择相同目录可查看回执。导出的 JSONL 也包含这些信息，只写入新文件，请妥善保管。从「本目录回执」可查看或导出历史批次。预演和回执的默认保存名均区分改名与撤回。旧版本或损坏记录不用于自动操作，可导出原始记录供核对。

## 撤回与异常处理

- 选择改名回执，点「预演撤回」。只处理本批成功项，检查现在的文件仍匹配记录且原名空闲。核对后可选择部分项目恢复。撤回另存一份回执。
- 「重新核对未完成项」只重新检查未处理及已跳过的项目，保留预演时的目标名。若源文件身份已变，先检查目录，再从新清单开始。
- 写前和写后分别同步记录。程序中断时，没有明确完成结果的已发起项目标记为「待核实」，需手动核对原名和目标，不能自动重试或撤回。请勿直接对调新旧文件名。
- 排除目录、软链接、硬链接、名称交换、仅大小写或 Unicode 形式不同、越界、平台保留名、重名和过长路径。建议使用本机独占的普通目录。执行期间暂停修改源文件或同步此目录的外部工具。

## 平台支持

| 系统 | 写入条件 |
| --- | --- |
| Windows x64 | 固定盘、系统 Windows PowerShell 允许加载原生接口。打开目录及源文件句柄，检查文件标识、时间、大小、链接数与属性，用 [SetFileInformationByHandle](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-setfileinformationbyhandle) 设置 [FILE_RENAME_INFO](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-file_rename_info)，禁用覆盖。 |
| Linux x64、ARM64 | 系统 `/usr/bin/python3`、C 运行库及文件系统支持 [renameat2 的 RENAME_NOREPLACE](https://man7.org/linux/man-pages/man2/rename.2.html)。 |
| macOS Apple Silicon | 已安装 Command Line Tools 或 Xcode 提供的 Python 3，系统支持 `renameatx_np` 和 [RENAME_EXCL](https://github.com/apple-oss-distributions/xnu/blob/main/bsd/sys/stdio.h)。 |

系统缺少必要能力时仅预演。文件系统在执行中拒绝排他操作时保留结果并停止，不回退到可能覆盖目标的普通改名。Linux 和 macOS 按目录描述符逐层拒绝跟随链接，写入前后分别核实文件标识。系统接口不能将源身份比较与改名合为一个原子操作，其他进程若在最后检查后抢换源文件，事后身份不符会停止并提示人工核对。

## 设计参考与验证

交互参考 [PowerToys PowerRename](https://learn.microsoft.com/en-us/windows/powertoys/powerrename) 的预览、按项勾选和撤销思路。比较了 [PowerToys](https://github.com/microsoft/PowerToys) 的 Windows 外壳集成和 [Czkawka](https://github.com/qarmin/czkawka) 的多平台文件筛选，保留当前层范围、可解释的排除原因及系统原生排他操作。未引入上述项目的代码或运行依赖。

在插件仓库执行 `npx --no-install vitest run plugins/rename-preview`。回归只使用临时目录、合成文件及独立回执，验证排他改名、外部抢占、身份替换、目录变化、失败重试、撤回、中断、停止与未知记录导出。
