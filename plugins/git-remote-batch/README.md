# Git 远端仓库统一修改

在运行 DevKit 的主机上安装 Git 2.30 或更高版本。在「官方插件」启用本插件，打开「共享栏目 → Git 远端仓库统一修改」。无需先在 Git 仓库管理中登记项目。

## 修改本地远端名称

这里的名称是 `git remote add 名称 地址` 中的名称。改名不会修改服务器上的仓库名、SSH 用户名或本地项目文件夹。

1. 选择项目父目录。要把 `gitea` 批量改为 `gitlab`，点「调整扫描范围」，在「限定远端名称」选 `gitea`，在「新远端名称」填 `gitlab`。也可以从总览输入 `git remote rename gitea gitlab` 带入两项。
2. 地址不变时选「仅修改远端名称」。同时换服务器时选「域名或 IP 替换」，核对原主机并填写新主机。新名称留空会保留原名，逐行展开「单独设置目标」可指定不同名称。保存规则只保存统一设置。
3. 生成预览，核对各行原名、新名和地址。不同项目可以使用同一新名称。同一项目内已有的远端或跟踪分支占用目标名称时跳过。多个勾选项的目标名称冲突时，请只选一项或分别设置新名称。
4. 确认后通过 Git 在本地改名，同步更新跟踪分支和上游设置。可在「修改历史」预览撤销名称和地址。前台会在上一次进度请求结束后再查询，切换栏目会暂停进度查询。执行中断或显示「请核对」时，先检查实际远端和分支跟踪关系。普通访客仅改名时，原地址也必须在允许范围内。

## 从旧服务器迁移

1. 在桌面端点「选择目录」添加一个项目父目录。目录框显示路径末尾，展开「完整路径」可核对和复制。这个目录将对有权查看本栏目的访客开放扫描。移除授权也会删除该目录的规则，不会删除项目文件。
2. 选择或切换目录后自动扫描，点「调整扫描范围」可更换目录或重新扫描。默认读取各项目的全部本地远端，名称可以不同，无需存在 `origin`。同一项目的多个远端分行显示。只想处理同名远端时，在「限定远端名称」填写或选择名称。已保存的旧规则会保留原来指定的名称，清空后可更新为自动识别。默认递归查找独立仓库，取消递归只检查当前目录和第一层。单次最多 500 个项目、2,000 条扫描结果、20,000 个目录。跳过符号链接、Git 内部目录及 `node_modules`、`.venv`、`vendor`、`target`、`dist`、`build`。
3. 选择修改方式。原主机、地址前缀、组织路径或协议只有一项时自动填入，有多项时从列表选择，也可按行选取或手动输入。仅更换服务器时选「域名或 IP 替换」，填写新主机即可。例如 `deploy@old.example:team/api.git` 改为 `deploy@new.example:team/api.git`，用户名和仓库路径不变。需要同时调整组织时，使用「地址前缀替换」，例如将 `https://old.example/team/` 改为 `git@new.example:group/`，`team/back/api.git` 将落在 `group/back/api.git`。仓库名取自原地址，即使本地目录是 `api-copy` 也会保留 `api.git`。
4. 点「生成预览」，检查每一行的项目目录、远端名、旧地址、新地址与跳过原因。展开「单独设置目标」填写完整地址后，该行显示「待重新预览」。在结果底部点「重新生成预览」，核对新目标后再确认。默认勾选所有符合规则的可修改远端。按仓库分组执行，先改名再更新地址，未勾选的远端保持原样。翻页、已选数量和确认按钮在结果底部。筛选不会取消其他页的勾选，只改一页时在「批量选择」中先清空再选本页。点「核对」逐个检查本次受影响的项目、远端和目标，再确认修改。
5. 确认后只更改本地 Git 配置和相关的远端跟踪引用，不连接目标服务器、不创建或搬迁仓库、不推拉代码。拉取与推送会一起指向新地址。请事先核实目标仓库、访问权限和 SSH 主机身份。
6. 执行时可在结果底部查看进度或点「停止剩余任务」。从顶部「修改历史」打开批次，重新预览失败及未执行项，或勾选成功项撤销。点「返回修改历史」可回到原记录。预览有效期 10 分钟。意外中断后，打开批次详情会重新核对当时正在写入的地址，不会自动继续修改。地址已被其他人改动时跳过。历史只保留主机最近 30 批。

## 替换规则

| 方式 | 适合场景 |
| --- | --- |
| 地址前缀替换 | 同时更改主机、协议、端口或组织路径，按完整路径段匹配 |
| 域名或 IP 替换 | 按原主机和端口匹配，保留协议、SSH 用户名和仓库路径。新主机省略端口时保留原端口。要给简写 SSH 地址指定端口，请使用地址前缀替换并核对路径 |
| 组织路径替换 | 例如将 `team/backend` 换成 `platform/backend` |
| 协议转换 | HTTP(S) 换为 SSH 时可指定用户名，留空按本机 SSH 配置连接。旧版已保存的转换规则保留原用户名 `git`。也可将 SSH 换为 HTTPS。自定义端口请选前缀替换 |
| 自定义模板 | 对匹配前缀的仓库使用 `git@new.example:team/{path}` 保留剩余路径，`{repo}` 只保留最后一段 |

点「存为规则」填写名称。点顶部「已保存规则」可在弹窗中选择、新建或删除规则。每人最多保存 50 条命名规则。同名保存会更新该规则。勾选项和逐行覆盖仅本次有效。支持 HTTP(S)、`user@host:path`、`host:path`、`ssh://user@host/path` 和 `ssh://host/path`，使用常规主机名、SSH 别名或 IPv4 地址。SSH 用户名可因项目而异。含密码、HTTP(S) 登录信息、查询参数、特殊路径、缺失远端、多地址、独立推送地址、地址重写规则、裸仓库、子模块和关联工作树等复杂配置会跳过。不会修改未选远端、提交和工作区文件。

## 网页授权

用通用口令或访客账号登录网页，同时具备完整远程管理和「修改远端名称和地址」权限时，点「选择目录」浏览共享主机。新选的目录标记为「个人」，不会自动授权给其他访客。可直接填写受支持的目标地址，无需先添加访客目标前缀。仍需预览和逐项确认，撤销另需「撤销远端修改」权限。点「更多」中的「移除个人目录」会一并删除该目录的个人规则，保留项目文件。

管理员在桌面端从「更多」移除目录授权或打开「访客目标授权」，每行填写一个完整前缀。未指定任何前缀时普通访客不能写入。共享设置中分别授予「修改远端名称和地址」和「撤销远端修改」。撤销时原地址也要在允许范围内。使用同一通用口令的完整远程管理员共用个人目录、规则和历史。更换口令后不能再访问原口令的个人记录。预览和进行中的操作仅限本次登录。普通访客使用通用口令时，历史按会话隔离。主机管理员可以查看所有批次。目录、规则与历史保存在主机配置目录下的 `sharing/git-remote-batch.json`，请妥善保管。

## Batch Git remote editor on the shared web page

Install Git 2.30 or later on the sharing host. Full remote administrators with **修改远端名称和地址** (modify remotes) can select a host directory and enter a valid destination directly. Use the shared password or a named visitor account. Administrators using the same shared password share their **个人** directories, saved rules and history. A password change starts a new list. Previews and active operations stay with the login that started them. Removing a personal directory drops its saved rules and keeps the projects on disk.

After scanning, select a rule and preview the old and new remote names and URLs. Review the selected rows before confirming. This changes local Git configuration and tracking references only. It does not push code or contact the destination. To reverse a batch, open **修改历史**, preview it and confirm with the separate **撤销远端修改** (undo) permission.

Ordinary visitors can scan only desktop-authorized directories. Destination prefixes still apply to their changes, including rename-only operations and undo. An empty prefix list blocks their writes. Configure these grants on desktop.
