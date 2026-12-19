
# 十年见 · 时光列车（SAIG 2026 · #33 · Mark印时间胶囊）

> 三站访谈 → 自由写信 → 私密封存 → 十年后取信；像素风夜行列车场景，本地可用。

## 一、评委速览

| 检查项 | 状态 | 说明 |
| --- | --- | --- |
| 📱 手机适配 | ✅ 达标 | `web/style.css` 响应式（`@media(max-width:670px)` 等断点） |
| 🌗 白色 / 深色双主题 | ✅ 达标 | `web/theme.css` + `web/theme.js`：右上角 ☀/☾ 按钮切换，localStorage 记忆（本轮新增浅色主题，原为深色像素夜景） |
| 🐙 提交到 GitHub | ✅ 达标 | 即本仓库（公开） |
| 🧾 代码管理 | ✅ 达标 | Git 历史完整；`tests/` 10 个测试、`交付资料/` 齐全 |
| 🤖 AI 模型声明 | ✅ 已写明 | 本地 **Qwen2.5-0.5B-Instruct Q4_K_M**（llama.cpp 语义分类，按 `模型来源.json` 下载到 `model/models/qwen.gguf`）；可选 **DeepSeek**（`deepseek-flash` 云端访谈/AI 整理，需授权） |
| 🖥️ 前后端分离 | ✅ 达标 | 前端 `web/`（原生 JS + SVG 像素场景）；后端 `server.py`（本机 18836） |
| 🗄️ 数据库 | ✅ 达标 | SQLite（本机存信件、访谈与投递记录） |
| 🎬 演示视频 | ⚠️ 无视频 | `交付资料/一页说明.pdf`、`作品介绍.txt`、`截图/` 6 张、示例信 PDF；`start.cmd` 可当场跑 |

## 二、项目亮点

- **三站访谈 + 自由写信**：访谈引导 → 写信 → 核对 → 封存 → 到期取信，完整时间胶囊流程。
- **像素风夜行列车场景**：`web/art/` 五张 SVG 场景（field / night / postman / river / train）+ `journey.js`。
- **双模型可选**：本地 Qwen 做语义分类（离线）；DeepSeek 做访谈整理（需要授权才发送）。
- **NFC 只写取信网址不写取信码**；`定时投递.cmd`、`开通邮件.cmd`、`backend_status.py` 只读后台面板（18839）。
- 「十句首测」、三站导入示例 `三站导入示例.txt`、示例信与信封贴 PDF。

## 三、文件清单与说明

| 文件 / 目录 | 说明 |
| --- | --- |
| `README.md` | 本文件 + 原说明 |
| `server.py` | 本机 HTTP 服务（127.0.0.1:18836）：页面 + 接口 |
| `backend.html` / `backend_status.py` | 只读后台运行面板页 / 状态检查脚本（18839） |
| `interview.py` | 三站访谈逻辑 |
| `deepseek_api.py` | 可选 DeepSeek 适配（`deepseek-flash`） |
| `delivery.py` / `dispatch_due.py` / `mail_windows.ps1` | 投递逻辑 / 定时投递 / 邮件发送脚本 |
| `model.json` / `模型来源.json` | 模型配置与来源、哈希 |
| `start.cmd`、`定时投递.cmd`、`开通邮件.cmd`、`配置DeepSeek.cmd` | Windows 启动与配置脚本 |
| `多第三方声明.txt` / `邮件部署.md` | 第三方许可 / 邮件部署说明 |
| `web/` | 前端：`index.html`、`style.css`、`theme.css`、`theme.js`、`app.js`、`journey.js`、`letter.js`、`platform.js`、`importer.js`/`importer.css`、`art/` 5 张 SVG 场景 |
| `tests/` | 10 个测试：`backend_test.py`、`browser_test.py`、`deepseek_test.py`、`dispatch_test.py`、`mail_test.py`、`importer_test.js` 等 |
| `交付资料/` | `一页说明.pdf`、`三站导入示例.txt`、`作品介绍.txt`、`时光列车-信封贴与封条.pdf`、`时光列车-示例信.pdf`、`截图/` 6 张 |

---

<!-- ===== 以下为原 README 正文 ===== -->


# 十年见 · 时光列车（SAIG 2026 · #33 · Mark印时间胶囊）

> 三站访谈 → 自由写信 → 私密封存 → 十年后取信；像素风夜行列车场景，本地可用。

## 一、评委速览

| 检查项 | 状态 | 说明 |
| --- | --- | --- |
| 📱 手机适配 | ✅ 达标 | `web/style.css` 响应式（`@media(max-width:670px)` 等断点） |
| 🌗 白色 / 深色双主题 | ✅ 达标 | `web/theme.css` + `web/theme.js`：右上角 ☀/☾ 按钮切换，localStorage 记忆（本轮新增浅色主题，原为深色像素夜景） |
| 🐙 提交到 GitHub | ✅ 达标 | 即本仓库（公开） |
| 🧾 代码管理 | ✅ 达标 | Git 历史完整；`tests/` 10 个测试、`交付资料/` 齐全 |
| 🤖 AI 模型声明 | ✅ 已写明 | 本地 **Qwen2.5-0.5B-Instruct Q4_K_M**（llama.cpp 语义分类，按 `模型来源.json` 下载到 `model/models/qwen.gguf`）；可选 **DeepSeek**（`deepseek-flash` 云端访谈/AI 整理，需授权） |
| 🖥️ 前后端分离 | ✅ 达标 | 前端 `web/`（原生 JS + SVG 像素场景）；后端 `server.py`（本机 18836） |
| 🗄️ 数据库 | ✅ 达标 | SQLite（本机存信件、访谈与投递记录） |
| 🎬 演示视频 | ⚠️ 无视频 | `交付资料/一页说明.pdf`、`作品介绍.txt`、`截图/` 6 张、示例信 PDF；`start.cmd` 可当场跑 |

## 二、项目亮点

- **三站访谈 + 自由写信**：访谈引导 → 写信 → 核对 → 封存 → 到期取信，完整时间胶囊流程。
- **像素风夜行列车场景**：`web/art/` 五张 SVG 场景（field / night / postman / river / train）+ `journey.js`。
- **双模型可选**：本地 Qwen 做语义分类（离线）；DeepSeek 做访谈整理（需要授权才发送）。
- **NFC 只写取信网址不写取信码**；`定时投递.cmd`、`开通邮件.cmd`、`backend_status.py` 只读后台面板（18839）。
- 「十句首测」、三站导入示例 `三站导入示例.txt`、示例信与信封贴 PDF。

## 三、文件清单与说明

| 文件 / 目录 | 说明 |
| --- | --- |
| `README.md` | 本文件 + 原说明 |
| `server.py` | 本机 HTTP 服务（127.0.0.1:18836）：页面 + 接口 |
| `backend.html` / `backend_status.py` | 只读后台运行面板页 / 状态检查脚本（18839） |
| `interview.py` | 三站访谈逻辑 |
| `deepseek_api.py` | 可选 DeepSeek 适配（`deepseek-flash`） |
| `delivery.py` / `dispatch_due.py` / `mail_windows.ps1` | 投递逻辑 / 定时投递 / 邮件发送脚本 |
| `model.json` / `模型来源.json` | 模型配置与来源、哈希 |
| `start.cmd`、`定时投递.cmd`、`开通邮件.cmd`、`配置DeepSeek.cmd` | Windows 启动与配置脚本 |
| `多第三方声明.txt` / `邮件部署.md` | 第三方许可 / 邮件部署说明 |
| `web/` | 前端：`index.html`、`style.css`、`theme.css`、`theme.js`、`app.js`、`journey.js`、`letter.js`、`platform.js`、`importer.js`/`importer.css`、`art/` 5 张 SVG 场景 |
| `tests/` | 10 个测试：`backend_test.py`、`browser_test.py`、`deepseek_test.py`、`dispatch_test.py`、`mail_test.py`、`importer_test.js` 等 |
| `交付资料/` | `一页说明.pdf`、`三站导入示例.txt`、`作品介绍.txt`、`时光列车-信封贴与封条.pdf`、`时光列车-示例信.pdf`、`截图/` 6 张 |

---

<!-- ===== 以下为原 README 正文 ===== -->

# 十年见 · 时光列车

**SAIG 2026 · #33 Mark印时间胶囊**　｜　写一封给十年后的信

[一页说明](交付资料/一页说明.pdf)　·　[六张实拍界面](交付资料/截图)　·　[示例信](交付资料/时光列车-示例信.pdf)　·　[下载源码](https://github.com/wangqianhui1314520-oss/TimeRail-SAIG33/archive/refs/heads/main.zip)

![时光列车从武汉江岸站出发](交付资料/截图/01-江岸站.png)

> “汽笛响了两声，水面上有好多碎金子。”

一封写给十年后的信，可以从刚刚听到的声音开始。水豚车长陪你走过此刻、回忆、未来三站。每一站都能改题，写到一半也能带着已有回答改坐直达车，自己写完。

## 运行

使用 Python 3.10+ 和 Chrome 或 Edge。下载并解压源码，在项目根目录运行：

```sh
python -B -X utf8 server.py --open
```

Windows 也可以双击 `start.cmd`。启动后在本机访问 [127.0.0.1:18836](http://127.0.0.1:18836/)。**仓库是完整源码，不是公网托管的在线体验站。** 不用配置密钥，也能用默认引导语完成写信、配图、加密和导出。源码包不包含模型权重、运行时、私人信件或账号凭据。

## 三分钟体验

1. 点「开始旅程」回答三问，或点「自由写信」加入自拟问答和心愿清单。也能通过「导入信息」读取 UTF-8 TXT、MD、JSON、CSV；[三站导入示例](交付资料/三站导入示例.txt)可直接试用。
2. 在正文旁核对原话，选择江上落日、夜里一盏灯或回家的小路。默认只整理标点和换行；AI 建议稿先展示，是否采用由本人决定。
3. 勾选确认并封存。重新改字、换图都要再次确认。单独保管取信网址和私人取信码，二者缺一不可。用另一窗口验证错码拒绝、正确码开信。
4. 导出 PDF、TXT 或[信封贴和十周年封条](交付资料/时光列车-信封贴与封条.pdf)。纸信由用户打印并办理寄送；程序不会代下快递订单。

| 水豚车长追问 | 自由写信 |
|---|---|
| ![回忆站](交付资料/截图/02-水豚车长.png) | ![自由信纸](交付资料/截图/03-自由写信.png) |
| **本人核对** | **凭码取信** |
| ![核对原话](交付资料/截图/04-信件核对.png) | ![解密后的示例信](交付资料/截图/05-解密取信.png) |

## AI、保存与取信

- **本地 Qwen**：演示机使用 Qwen2.5-0.5B-Instruct Q4_K_M 做语义分类。按[模型来源及哈希](模型来源.json)下载，将权重放到 `model/models/qwen.gguf`，将 llama.cpp Windows CPU 运行时的 `llama-server.exe` 及配套 DLL 放入 `model/runtime/`，重启查看模式。无模型时明确标注固定问题模式。
- **DeepSeek**：Windows 双击 `配置DeepSeek.cmd`，或通过服务端环境变量 `DEEPSEEK_API_KEY` 配置自己的凭据。模型名 `deepseek-flash`。云端访谈和 AI 整理均需授权，内容按界面提示发往服务商。只用本地模式可加 `--local-only` 启动。请勿把付费接口暴露给公众。
- **封存**：浏览器 AES-GCM 加密后写入本机 `private/`。没有公开信件列表。刷新会清空未封存的草稿，请妥善备份密文、地址和取信码。已封存的信可凭码立即重读，并非十年时间锁。
- **NFC**：只写取信网址，不写取信码。当前本机可导出 NDEF 测试记录。实卡跨设备取信需部署受控 HTTPS 入口，配置 `CAPSULE_ORIGIN`，从该入口重新封存，用支持 Web NFC 的设备或写卡工具写入。请勿把回环地址当作手机可访问的链接。
- **十年邮件**：选配，默认未开启。需单独同意托管、验证邮箱、预约、配置 SMTP 和长期运行的投递进程，详见[邮件部署](邮件部署.md)。未部署时不承诺送达。

## 后台与测试

应用启动后，在另一终端运行 `python -B -X utf8 backend_status.py --open`。只读面板在本机 18839 端口检查健康接口和静态资源。它不读取任何信件、取信码或邮箱。下图是配置了本地模型和云端凭据的演示机；实际状态以当前环境为准。

![只读后台](交付资料/截图/06-后台运行面板.png)

以下测试不需要真实云端密钥。浏览器测试需安装 Chrome、Playwright 和 pypdf；邮件测试另需 cryptography。

```sh
python -B -X utf8 tests/backend_test.py
python -B -X utf8 tests/custom_polish_test.py
python -B -X utf8 tests/deepseek_test.py
python -B -X utf8 tests/free_write_test.py
node --test tests/importer_test.js
```

界面截图和样例使用虚构信件。插画为 AI 辅助创作素材。第三方组件信息见[声明](第三方声明.txt)。
