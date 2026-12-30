# VNC and RDP in the shared web workspace

[中文说明](connections.zh-CN.md#网页远程桌面)

Enable the **VNC and RDP remote desktop** plugin and grant remote desktop access for the registered host. Direct VNC uses the shared host's network connection. Browser RDP and gateway VNC require a configured Apache Guacamole `guacd` gateway with the relevant protocol and authentication support. Desktop RDP continues to use the system client.

## Authentication

Standard VNC can connect from an HTTP share. A LAN HTTP page usually lacks the secure browser APIs required by RA2ne and Apple Remote Desktop (ARD). If this happens, direct access stops before asking for credentials. Reopen the share over trusted HTTPS and sign in again. For RA2ne, verify the server's SHA-256 public key fingerprint with the administrator before trusting that connection.

If the host has a compatible gateway, choose **改用 guacd 网关** to open the gateway form. Enter the credentials and confirm the connection. DevKit never retries with weaker authentication or transfers the direct connection's credentials. Use HTTPS to protect credentials and screen contents between the browser and the shared host.

## Clipboard and screenshots

From plugin 1.7.1, all three web connection types show **文本剪贴板** (Text clipboard). In full screen, expand **工具** (Tools). Automatic mode uses copy and paste shortcuts while the screen is focused. Browser support and permissions can limit automatic access. If manual mode appears, standard shortcuts may still work.

- Paste local text into the input field or use **读取本机文本** when available. Choose **发送到远端** and use the target application's paste menu. Sending updates the remote clipboard without typing into the remote application.
- Copy text on the remote system. Under **来自远端**, use **复制到本机** or **全选文本** and your system copy command. View-only and local input modes hide the panel. Disconnecting clears it.
- Direct VNC supports clipboard images on peers that negotiate DIB. If copying fails, choose **下载剪贴板 PNG** to save the image or clear it. Only the latest pending image stays in the session. Gateway clipboards carry text only.
- Use **复制画面** to copy the whole screen or **下载画面 PNG** to download it directly. If the browser blocks copying a requested screen capture, DevKit offers it as a PNG download.

Direct VNC supports up to 4 MiB of extended text, subject to the server's own limit. Classic VNC sends up to 1 MiB of Latin-1 text. The gateway accepts up to 256 KiB of UTF-8 text including the terminator. RDP text sent to Windows must also fit that buffer in UTF-16.
