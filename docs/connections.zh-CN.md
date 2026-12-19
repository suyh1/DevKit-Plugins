# 连接插件与网页远程桌面

**连接与驱动** 基础 SSH 与 SFTP 可直接使用。FTP/FTPS、Telnet、VNC/RDP 和串口在对应插件或驱动启用后才会出现在会话选项中。启用「高级终端」后，打开终端的「工具」可查找历史输出或另存为 TXT。终端和协议调试共用串口驱动。串口驱动按运行主机选择，SSH 托管运行时按远程目标机选择。表中未标平台的是通用包。

VNC 默认端口为 5900，主机地址支持显示号写法（例如 `192.168.1.20:1` 对应 TCP 5901）。桌面端首次登录时可勾选「在此设备记住密码」，下次连接同一主机和端口时自动使用。可在「编辑主机连接」中更换或清除密码。直连 VNC 时，远端未提供可见光标会显示一个小圆点；远端提供光标后会自动切换到对应形状。会话可切换适应窗口、原始大小和仅查看，发送 Ctrl+Alt+Del 或断开重连。点击 VNC 或网页远程桌面画面后，Ctrl+C（macOS 也支持 ⌘C）将远端选中的文本复制到本机，Ctrl+V（⌘V）将本机文本粘贴到远端应用，桌面 VNC 扩展文本单次最多 4 MiB，实际容量受服务端限制，传统模式单次发送最多 1 MiB，支持 DIB 的服务端还可双向粘贴截图。网页 RDP 的文本受网关 256 KiB 编码缓冲区约束；启用会话中转盘后可把截图和文件粘贴到远端磁盘，也可从远端下载。启用「VNC 与 RDP 远程桌面」后，桌面端 VNC 客户端直接连接目标 TCP 端口。RDP 默认端口为 3389，Windows 使用系统远程桌面，Linux 需要 Remmina 及其 RDP 插件，macOS 通过系统默认 RDP 客户端（如 Windows App / Microsoft Remote Desktop）打开。共享网页可选「从共享主机直连 VNC」，也可通过网关连接 VNC 或 RDP，详见[远程桌面网关](#网页远程桌面)。 VNC 画面支持 Ctrl+C、Ctrl+V 双向复制粘贴。操作远端 Linux 终端时可勾选「终端复制粘贴」，将这两个按键映射为终端的复制、粘贴快捷键。

SSH、Telnet、串口、FTP、SFTP 和桌面 VNC 共用会话区。「保存的连接」按名称、协议、地址和标签搜索，单击选中，双击或聚焦后按 Enter 打开对应协议的会话。右键、Shift+F10 或行末「…」打开同一份操作菜单，可按权限编辑、置顶、移除或诊断主机。触屏可点「…」再点连接。连接操作的反馈可手动关闭，也会自动消失；断开的终端可在原标签重连。打开标签后，点「展开工作区」收起主机列表，或点「会话全屏」。全屏时控制栏和拉手默认完全隐藏。将指针在上边缘中央稍停即可展开并点选会话，移回画面即收起。多个会话可用左右箭头切换，或在「全部会话」中按名称、协议或地址查找。重名会话带独立编号，列表行末可关闭该会话。「工具」按用途展示当前协议的操作。触屏可轻点上边缘中央，键盘可按 Alt+Shift+M 打开。用「返回主机列表」回到原档案，再打开其他会话。SSH、Telnet、串口终端会跟随窗口重排，支持复制选区和粘贴本机文本。

Telnet 默认为 23 端口。FTP 支持被动传输，可选择明文（21）、显式 TLS（21）或隐式 TLS（990），配置用户名、密码与起始目录。串口可从桌面端枚举设备，按设备要求设置波特率、数据位、停止位、奇偶校验、流控和回车格式。

直连 VNC 时，远端未提供可见光标会显示一个小圆点；远端提供光标后会自动切换到对应形状。点击 VNC 或网页远程桌面使画面获得焦点。可在远端选中文本按 Ctrl+C（macOS 也支持 ⌘C），切回本机应用按 Ctrl+V（⌘V）；也可先在本机复制，再在远端画面按 Ctrl+V（⌘V），文本会粘贴到远端当前输入位置。全屏时同样可用。远端 Linux 终端通常用 Ctrl+Shift+C 和 Ctrl+Shift+V 复制粘贴。也可在 VNC 工具栏勾选「终端复制粘贴」，用本机 Ctrl+C、Ctrl+V（macOS 亦可用 ⌘C、⌘V）触发这两个终端快捷键；回到图形编辑器时取消勾选。超限或格式异常的剪贴板消息会在会话内提示，不会断开会话，之后可继续操作画面或复制较短的内容。桌面 VNC 扩展文本单次最多 4 MiB，服务端可指定更低的接收上限。传统模式单次发送最多 1 MiB。向远端发送中文和 emoji 需要服务端协商扩展文本（传统剪贴板发送侧使用 Latin-1，接收侧优先识别 UTF-8 并兼容 Latin-1）。启用 DIB 位图的 VNC 服务支持双向复制截图（常见的 24/32 位 DIBv5，解码后含头部最多 40 MiB）。RFB 扩展中的文件格式仍为保留项，文件可用 SFTP 或 FTP 会话传输。网页 VNC 直连使用相同的剪贴板协商，经网关连接时可传递文本。「复制画面」可复制当前整个远端屏幕；浏览器禁止写入图片时会下载 PNG。[RFB 扩展剪贴板规范](https://github.com/rfbproto/rfbproto/blob/master/rfbproto.rst#extended-clipboard-pseudo-encoding)

网页 RDP 使用 guacd 1.6 的文本剪贴板。单次文本需放入 256 KiB 的 UTF-8 缓冲区，发往 Windows 时转换后的 UTF-16 也需放入 256 KiB（均计入结束符）。远端策略和网关也可能限制可复制的长度。[Guacamole RDP 剪贴板实现](https://github.com/apache/guacamole-server/blob/1.6.0/src/protocols/rdp/channels/cliprdr.c)

Windows 系统 RDP 客户端默认以全屏启动，剪贴板重定向遵循客户端和远端策略。

启用「VNC 与 RDP 远程桌面」插件后，桌面端通过插件中的 noVNC 显示 VNC。在登录框勾选「在此设备记住密码」后，认证成功的密码会加密保存在本机的主机档案。下次连接同一主机和端口时自动使用。也可在「编辑主机连接」中设置、更换或清除密码。共享网页访客使用各自输入的凭据。默认端口为 5900。可在主机名栏粘贴 `192.168.1.20:1` 或 `[::1]:1`，末尾的 0–99 按显示号换算为 TCP 端口。显示号 1 对应 5901。已保存为端口 1 的档案可在编辑时点「改用端口 5901」。单独填写的端口按实际 TCP 端口保存。

## 网页远程桌面

VNC 可选「从共享主机直连 VNC」。共享主机需要能访问档案里的 TCP 端口，访客需要「远程桌面连接」权限。目标要求凭据时，在会话标签内输入。直连会话按发送顺序合并输入，单次最多 64 KiB。若输入持续积压超过 44 MiB，会话会断开并提示重连。使用需要 Web Crypto 的认证方式时，请通过 HTTPS 访问共享页。

通过网关连接 RDP 或 VNC 时：

1. 部署带所需协议插件（RDP 或 VNC）的 Apache Guacamole `guacd` 1.6。DevKit 桌面共享和独立 Node 服务默认连接本机的 `127.0.0.1:4822`。例如在已有 Docker 的共享主机上运行 `docker run -d --name devkit-guacd -p 127.0.0.1:4822:4822 guacamole/guacd:1.6.0`。使用单独的网关时，在启动 DevKit 前设置 `DEVKIT_GUACD_HOST` 和 `DEVKIT_GUACD_PORT`。启用网关 TLS 时设置 `DEVKIT_GUACD_TLS=true`，并让运行 DevKit 的 Node 或 Electron 信任网关的证书。将 `guacd` 端口限制在 DevKit 可访问的私有网络内。
2. 确认目标已启用远程桌面，并从 `guacd` 所在网络访问目标档案中的 RDP 或 VNC 端口。容器里的回环地址指容器本身，主机档案应填写从网关可达的地址。
3. 在「局域网共享 → 远程主机与终端」勾选「远程桌面连接」。使用独立访客时，再为指定访客授予同一权限。独立 Node 服务可设置 `DEVKIT_SHARE_LAN_HOSTS=true` 与 `DEVKIT_LAN_HOSTS_RDP=true` 开放。
4. 对于 VNC 会话，先选「guacd 网关」，按目标要求填写用户名与密码并点「通过网关连接」。对于 RDP，访客从主机卡片点「连接远程桌面」，填写目标系统用户名、密码及可选域，即可在工作台内用键盘、鼠标或触控操作。登录凭据仅用于当前连接。目标使用自签名证书时，在确认目标身份后可选「首次信任目标证书」，网关会在后续连接核对证书，重新部署网关时需保留其证书信任记录。使用 HTTPS 可保护浏览器到共享主机的连接。

#### 网页 RDP 文件与截图

给运行 DevKit 的进程设置绝对路径 `DEVKIT_RDP_DRIVE_ROOT`，指向专用的本地目录。guacd 在容器或另一台机器时，将同一存储卷映射给 guacd，并设置 `DEVKIT_GUACD_DRIVE_ROOT` 为网关内的绝对路径。例如 DevKit 使用 `/srv/devkit-rdp`，容器使用 `-v /srv/devkit-rdp:/drive`，则网关路径填 `/drive`。两个服务需有读写权限；Linux 可使用同一服务用户，或在根目录设置共享组和 setgid。存储卷需支持硬链接。重新启动 DevKit，并向访客开放远程桌面、终端和文件传输权限。目标 Windows 需允许驱动器重定向。

- 在电脑上复制截图或文件，聚焦网页 RDP 画面后按 Ctrl+V，工具栏会显示文件在 `\\tsclient\DevKit` 中的位置。截图保存为 PNG，超过网关文本容量的粘贴会保存为 UTF-8 的 `.txt` 文件。浏览器没有传入文件时可以点「发送文件」。单文件最多 128 MiB，已有同名文件会提示重命名。
- 在远端文件资源管理器复制文件，粘贴到 `\\tsclient\DevKit\Download`，浏览器会下载该文件。远端应用中选中的图片可先保存为文件再放入 Download。
- 每个连接使用独立临时目录，正常断开后清除。需要保留的文件请在断开前移出该盘。网页 RDP 的剪贴板通道只交换文本，图片和文件的目的地是中转盘。[Guacamole 驱动器重定向](https://guacamole.apache.org/doc/gug/configuring-guacamole.html#drive-redirection)

远程桌面只连接已登记的目标，画面和输入通过当前登录会话传输。关闭窗口、退出登录或撤销权限会断开连接。网关连接使用 Guacamole Common JS 和 `guacd`，部署资料见 [Apache Guacamole 文档](https://guacamole.apache.org/doc/gug/configuring-guacamole.html) 和 [组件许可证](apache-guacamole-license.md)。

## 独立服务设置

| 环境变量 | 作用 |
| --- | --- |
| `DEVKIT_LAN_HOSTS_TERMINAL` / `DEVKIT_LAN_HOSTS_FILES` | SSH、Telnet 终端 / SFTP、FTP 文件功能 |
| `DEVKIT_LAN_HOSTS_DISCOVER` / `DEVKIT_LAN_HOSTS_WAKE` / `DEVKIT_LAN_HOSTS_RDP` | 发现主机 / 网络唤醒 / 网页远程桌面连接 |
| `DEVKIT_GUACD_HOST` / `DEVKIT_GUACD_PORT` / `DEVKIT_GUACD_TLS` | 网页远程桌面网关地址 / 端口 / TLS，默认 `127.0.0.1` / `4822` / `false` |

授权由共享主机与独立访客的设置共同决定。关闭远程桌面权限后重新登录，访客无法打开画面或读取对应插件资源。
