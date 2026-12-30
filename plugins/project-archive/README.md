# 代码项目打包

在工作台打开「代码项目打包」。支持总览命令的客户端还可以输入 `快速压缩项目 "D:\My Projects\Api"` 或 `极限压缩代码项目 /srv/repos/api`，带入路径和压缩等级。只有在第 3 步点「开始打包」才会生成文件。

临时打包可以不填规则名称。要复用配置，在顶部填写名称并点「保存规则」。点「新建规则」或用「切换规则」载入已保存的规则，都会从第 1 步开始。

## 1. 选择项目

点「选择目录」，在已授权的文件夹中打开项目，点「选择此文件夹」。桌面端可先点「添加授权」。

通用口令或访客账号同时具备完整远程管理和「创建打包」权限时，可点「选择主机目录」，浏览共享主机或输入绝对路径，再点「使用此目录」。选择只保存到个人列表，不会向普通访客授权。使用同一通用口令的管理员共用个人目录和规则，更换口令后不能再访问原口令的个人记录。临时成品仅限提交任务的口令会话下载。移除个人目录会删除关联规则并停止相关任务，保留源文件。

要选择 SSH、SFTP 或其他 DevKit 主机，还需「远程主机与终端」的终端和文件操作权限。SSH/SFTP 需要已确认的主机指纹。连接另一台 DevKit 时，使用远程主机档案中保存的通用口令或访客账号登录。

- 两端均已更新宿主和打包插件，且两端登录身份都具备完整远程管理和「创建打包」权限时，可直接浏览对端目录或填写绝对路径。点「使用此目录」后，两端分别保存个人目录，不会给普通访客新增授权。移除一端的记录不会删除另一端的记录。
- 若对端未支持直接选择或登录身份没有相应权限，只显示该账号可见的已授权目录。对端仍须允许创建打包。对端只处理自己的本地目录，不能通过它再访问第三台主机。

- 「整个项目文件夹」包含项目根目录下的文件。
- 「勾选直属子目录」只打包选中的项目。每页显示 50 个目录。例如，先勾选 `src`，再搜索 `tests`，点「全选筛选结果」会跨页加入所有匹配项，保留原选的 `src`。点「清空选择」后，需要重新勾选至少一个目录。

选好范围后，点「下一步：打包设置」。

## 2. 打包设置

- 选择 ZIP 或 tar.gz。压缩等级包括仅打包（0）、极速（1）、快速（3）、普通（6，旧规则默认值）和极限（9）。仅打包仍保留格式封装。远程代打包需要远端插件支持所选等级。
- 勾选子目录时可整体打包或按项目分别打包。ZIP 支持分卷和加密。启用加密后先输入本次密码，密码不会随规则保存。
- 新规则保留 `.git`。点「编辑排除规则」可添加 `.git`、`target`、`build`、`.gradle` 等。默认按名称在任意深度排除，也可改为仅项目第一层。勾选「递归忽略点目录」也会跳过 `.git`。
- 桌面端和具备创建权限的完整远程管理员可指定成品保存目录。SSH/SFTP 项目和直接选择的 DevKit 对端项目保存到来源主机。使用对端已授权目录时，沿用原有规则，另存位置在当前共享主机。留空时保留临时成品。通过网页下载远端 DevKit 成品需两端都有「下载成品」权限。

点「下一步：预览确认」扫描文件。返回上一步会保留已填内容，再次进入预览时会重新扫描。

## 3. 预览确认

在「包内条目」中搜索路径，或切换到「大文件夹」「大文件」按大小降序查看。点文件夹可逐层查看。文件夹大小包含排除后保留的所有下级文件的原始大小。为避免重复计算，合计请看「源文件大小」。

点条目旁的「排除」会更新预览，只跳过该路径，保留其他目录中的同名文件。可在「已排除」中恢复，也可在「排除规则」中移除指定路径。要复用这些修改，点「保存规则」。远程代打包需更新远端插件才能查看大小和按路径排除。

核对来源、文件数量和保存位置，点「开始打包」。预览为空或源文件超过 16 GiB 时，请先调整项目范围或排除项。单次扫描最多 10 万项、64 层。

## 4. 打包结果

在「执行结果」查看进度、成品名称和保存路径。可停止执行、重试保存或在 24 小时内下载临时成品。选「历史任务」可搜索先前的记录，也可从前三步顶部直接进入。

当前标签页保留本次打包范围。逐目录文件数和大小来自预览，实际处理总量以执行结果为准。关闭标签页会清除范围明细。离开页面不会停止任务，返回时会刷新可见记录。前台只轮询未完成的任务，每次等待响应后再查询。速度和剩余时间按近期处理的源文件大小估计，不含排队、扫描和另存时间。

## Source project archives

Open **代码项目打包** in the workspace. On clients that support Overview commands, enter `快速压缩项目 "D:\My Projects\Api"` or `极限压缩代码项目 /srv/repos/api` to prefill the path and compression level. Files are created only when you choose **开始打包** in step 3.

A rule name is optional for a one-time job. To reuse the settings, enter a name at the top and select **保存规则**. Both **新建规则** and loading a saved rule with **切换规则** start at step 1.

### 1. Select projects

Select **选择目录**, open the project in an authorized folder and choose **选择此文件夹**. On desktop, use **添加授权** to authorize a folder first if needed.

Full remote administrators with **创建打包** (create archives) can select **选择主机目录** and browse the sharing host or enter an absolute path. Choose **使用此目录** to keep a private selection. Use the shared password or a named visitor account. Administrators using the same shared password share private folders and rules. Changing the password starts a new list. Temporary products remain tied to the login that submitted the job. Ordinary visitors receive no new grants. Removing a private selection deletes its rules and stops associated jobs while keeping source files.

SSH, SFTP and DevKit peer sources additionally require both terminal and file permissions in the remote hosts workspace. Verify SSH/SFTP host fingerprints first. For another DevKit instance, the peer uses the shared password or named account saved in its connection profile.

- Update the host and archive plugin on both sides. If both logins have full remote administration and **创建打包**, choose a folder directly on the peer or enter an absolute path. Each side saves a private selection. Removing one selection leaves the other intact.
- Older peers and accounts without direct access offer only previously authorized folders. Creating an archive still requires permission on the peer. A peer only processes its own local files and cannot forward this operation to another host.

- Choose the entire folder to include files at its root.
- Choose direct subfolders to package selected projects. Each page shows 50 folders. With `src` selected, filter for `tests` and choose **全选筛选结果** to add every match across pages while keeping `src` selected. After clearing the selection, choose at least one folder before continuing.

Select **下一步：打包设置**.

### 2. Configure the archive

- ZIP and tar.gz support store (0), fastest (1), fast (3), normal (6, the default for older rules) and maximum (9). Store keeps the archive format without compressing the contents. Remote jobs require a compatible remote plugin.
- Combine selected projects or create a separate archive for each. ZIP supports splitting and encryption. Enter a password before previewing an encrypted ZIP. The rule does not store it.
- New rules include Git history. Add `.git`, `target`, `build` or `.gradle` in the exclusion editor. Name exclusions apply at any depth by default and can be limited to the first level of each project. Ignoring hidden directories recursively also skips `.git`.
- For SSH/SFTP and directly selected DevKit peer folders, choose an output folder on the source host. For a previously authorized peer root, the destination stays on the current sharing host. Leave it blank for a temporary product. Downloading a peer product through the web page requires **下载成品** on both sides.

Select **下一步：预览确认** to scan the files. Going back preserves your settings. Returning to the preview scans the files again.

### 3. Review and confirm

Search archive paths or view folders and files from largest to smallest. Open a folder to inspect its contents. Folder sizes include all uncompressed files below them after exclusions. Use the source total to avoid counting nested folders twice.

Excluding an entry recalculates the preview and skips only that path. Restore it from the excluded list or remove its rule in the exclusion editor. Choose **保存规则** to reuse these changes. Update the remote plugin to see sizes and exclude individual paths on a peer.

Check the source, file count and destination, then select **开始打包**. If the preview is empty or exceeds 16 GiB, adjust the selection or exclusions first. Scans are limited to 100,000 entries and 64 levels.

### 4. View results

Check progress, archive names and saved locations. You can stop a job, retry saving or download temporary files within 24 hours. Search previous runs in **历史任务**, also available at the top of the first three steps.

The current tab shows the submitted scope until you close it. Per-directory counts and sizes come from the preview. Check the results for actual totals. Jobs continue when you leave the page. Returning refreshes the records you can access. The foreground view checks pending jobs one request at a time. Speed and time estimates use recent processing rates and cover compression only.
