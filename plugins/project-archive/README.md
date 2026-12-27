# 代码项目打包

在工作台打开「代码项目打包」，选择已授权的项目目录。可以在总览输入 `快速压缩项目 "D:\My Projects\Api"` 或 `极限压缩代码项目 /srv/repos/api` 带入路径和压缩等级。支持命令的客户端会打开规则供核对，仍需点击「执行规则」才生成文件。没有命令入口时直接在「归档设置」中选择等级。

## 选择范围和预览

在「项目来源」核对来源主机、授权目录和成品位置。选「整个项目文件夹」会包含项目根目录下的文件。要单独打包几个项目，选「勾选直属子目录」。例如，先勾选 `src`，再搜索 `tests`，点「全选筛选结果」会把所有匹配目录加入选择，原来选中的 `src` 仍在。每页显示 50 个目录。「清空选择」会清除全部选择，重新勾选后才可预览。

- ZIP 和 tar.gz 可选仅打包（0）、极速压缩（1）、快速压缩（3）、普通压缩（6）、极限压缩（9）。旧规则默认普通压缩。仅打包仍保留格式封装。远程代打包需要远端插件支持所选等级。
- 新规则保留 `.git`。点「编辑排除规则」，按需点击 `.git`、`target`、`build`、`.gradle` 等快捷项。默认作用于任意深度，可改成只排除项目第一层。勾选「递归忽略点目录」也会跳过 `.git`。
- 点「预览打包内容」打开「归档预览」弹窗。关闭预览可回到原操作位置。在「包内条目」中搜索路径，或切换到「大文件夹」「大文件」看哪些内容占空间。列表按大小降序排列，点文件夹可逐层查看。文件夹大小是将打包的所有下级文件的原始大小之和，已扣除排除项。父子目录的大小有重叠，合计请看「源文件大小」。
- 点条目旁的「排除」会重新计算预览，只有该包内路径会被跳过，其他目录中的同名文件仍保留。可在「已排除」中恢复，也可在「排除规则」中移除指定路径。要保留修改请点「保存规则」。超过 16 GiB 时仍可预览，请缩减至上限内再执行。单次扫描最多 10 万项、64 层。远程代打包需更新远端插件才能查看大小和按路径排除。

## 查找成品

在预览中核对项目范围、文件数量和保存位置，点「执行规则」。预览为空或超过 16 GiB 时，先修改选择或排除项。打开「成品」后，可在「历史任务」搜索，选择一次执行查看处理总量、产物名称和保存路径，或在下载期限内下载相应压缩包。当前标签页还会显示本次选择的范围。逐目录文件数和大小取自执行前的预览，实际处理总量以执行结果为准。直接执行已保存规则时只列出所选目录。关闭标签页后不保留这些范围明细。临时成品保留 24 小时。

执行结果显示已处理文件和成品位置。前台只轮询未完成的任务，收到一次响应后再安排下一次查询。离开页面不会停止任务，返回时重新读取可见记录。速度和剩余时间按近期处理的源文件大小估计，不含排队、扫描和另存时间。可以停止、重试保存或查看先前记录。

## Source project archives

Choose an authorized folder in the archive workspace. On clients supporting overview commands, enter `快速压缩项目 "D:\My Projects\Api"` to prefill a path and compression level. Review the settings before running the job.

Choose the entire folder to include files at its root, or select direct subfolders to package individual projects. With `src` selected, filter for `tests` and choose **全选筛选结果** to add every match across pages while keeping `src` selected. Each page shows 50 folders. Clearing all selections disables preview until you select another folder.

ZIP and tar.gz support store (0), fastest (1), fast (3), normal (6, the default for older rules) and maximum (9). Remote jobs require a compatible remote plugin. New rules include Git history. Add `.git`, `target`, `build` or `.gradle` individually from the exclusion editor. Ignoring hidden directories recursively also skips `.git`.

Preview the archive to search paths or view folders and files from largest to smallest. Open a folder to inspect its contents. Folder sizes include all uncompressed files below them after exclusions. Use the source total to avoid counting nested folders twice. Excluding an entry recalculates the preview and skips only that archive path. Restore it from the excluded list or remove its rule in the exclusion editor. Save the rule to reuse it. Previews can exceed the 16 GiB input limit so you can reduce the selection before running. Scans are limited to 100,000 entries and 64 levels. Update the remote plugin to see sizes and exclude individual paths on a peer.

Select **预览打包内容** to check the contents in a dialog. Close it to return to your selection. If the scan finds no files or exceeds 16 GiB, adjust the scope or exclusions. Check the output location and choose **执行规则**. Under **成品**, search the job history and select a run to inspect the actual totals, product names, saved location and download expiry. The current tab also shows the submitted scope. Per-directory counts and sizes come from the preview, so they can differ from the final totals. Running a saved rule directly shows only the selected directories. Closing the tab clears this detail. Temporary downloads are kept for 24 hours.

The foreground view checks pending jobs one request at a time. Returning to the workspace refreshes the records you can access. Progress estimates cover compression only. Stop a job, retry saving or inspect earlier results in the results view.
