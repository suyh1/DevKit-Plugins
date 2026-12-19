# 代码项目打包

在工作台打开「代码项目打包」，选择已授权的项目目录。可以在总览输入 `快速压缩项目 "D:\My Projects\Api"` 或 `极限压缩代码项目 /srv/repos/api` 带入路径和压缩等级。支持命令的客户端会打开规则供核对，仍需点击「执行规则」才生成文件。没有命令入口时直接在「归档设置」中选择等级。

- ZIP 和 tar.gz 可选仅打包（0）、极速压缩（1）、快速压缩（3）、普通压缩（6）、极限压缩（9）。旧规则默认普通压缩。仅打包仍保留格式封装。远程代打包需要远端插件支持所选等级。
- 新规则保留 `.git`。在「排除规则」点「编辑」，按需点击 `.git`、`target`、`build`、`.gradle` 等快捷项。默认作用于任意深度，可改成只排除项目第一层。勾选「递归忽略点目录」也会跳过 `.git`。
- 预览包内路径和排除原因，确认保存位置后执行。执行结果显示已处理文件和成品位置。前台只轮询未完成的任务，收到一次响应后再安排下一次查询。离开页面不会停止任务，返回时重新读取可见记录。速度和剩余时间按近期处理的源文件大小估计，不含排队、扫描和另存时间。可以停止、重试保存或查看先前记录。

## Source project archives

Choose an authorized folder in the archive workspace. On clients supporting overview commands, enter `快速压缩项目 "D:\My Projects\Api"` to prefill a path and compression level. Review the settings before running the job.

ZIP and tar.gz support store (0), fastest (1), fast (3), normal (6, the default for older rules) and maximum (9). Remote jobs require a compatible remote plugin. New rules include Git history. Add `.git`, `target`, `build` or `.gradle` individually from the exclusion editor. Ignoring hidden directories recursively also skips `.git`. Preview the file list and output location before running. The foreground view checks pending jobs one request at a time. Returning to the workspace refreshes the records you can access. Progress estimates cover compression only. Stop a job, retry saving or inspect earlier results in the results view.
