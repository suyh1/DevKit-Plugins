# Git 仓库管理

在共享主机上安装 Git 并确认系统 PATH 可以找到它。仓库、工作树、Git 配置和凭据都位于共享主机。网页选择的是主机目录。

## 通过共享网页管理仓库

1. 使用通用口令或访客账号登录。两种方式都须获准完整远程管理和本栏目的「编辑仓库」操作。点「登记仓库」选择主机上已有工作树，或点「克隆仓库」填写 HTTPS、SSH 地址或主机绝对路径，再选目标父目录。如果仓库已打开，从「仓库操作」进入。
2. 登记和克隆后，仓库显示为「未发布」。在「仓库操作」中点「发布到网页」，核对路径、默认权限和访客例外后确认。普通访客只能访问已发布并向其授权的仓库。「撤下共享」保留主机登记与策略。「移除登记」还会移除仓库策略，保留磁盘目录和 Git 文件。仅主机所有者可修改访客策略。
3. 对未发布且关联工作树也未共享的仓库，可在历史页打开「主机恢复」「关联工作树」或「变基预演」。先审阅路径、分支、提交及预演结果。平台校验、并发锁、工作区状态检查和恢复保护仍然生效。新工作树默认未发布。
4. 获取、拉取和推送需要独立的「同步远端」权限。主机已配置的 Git 凭据和网络策略仍适用。普通访客的工作区编辑与远端同步还受单仓库策略限制。

## Git repository management

Install Git on the sharing host and make it available on PATH. The browser works with directories, working trees and Git credentials on that host.

1. Sign in with the shared password or a named visitor account. Both require full remote administration and **编辑仓库** (edit repositories). Choose **登记仓库** to register an existing working tree. To clone, select **克隆仓库**, enter an HTTPS or SSH URL or an absolute host path, then choose the parent directory. Use the repository actions menu when a repository is open.
2. New registrations, clones and linked worktrees start unpublished. Choose **发布到网页** to review the path, default access and visitor exceptions before confirming publication. Ordinary visitors see only published repositories covered by their repository policy. **撤下共享** withdraws access and retains the registration and policy. **移除登记** removes both and keeps the files on disk. Only the host owner can change visitor policies.
3. For repositories with no published linked worktrees, open history to review recovery actions, linked worktrees and rebase plans. Check the destination, branch and commits before confirmation. Platform and repository safety checks still apply.
4. Fetch, pull and push require **同步远端** (remote sync). Ordinary visitors also need the corresponding repository permission. Git uses the host's configured credentials.
