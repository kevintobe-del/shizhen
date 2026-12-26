# 拾帧 · Windows 电商视频工作台

拾帧把罗盘选品、公开作品下载、本地剪辑和投放测算放在一个桌面应用里。启动后直接进入 **一刀不剪**，无需注册拾帧账号。

**[下载 Windows 便携包 v1.1](https://github.com/kevintobe-del/shizhen/releases/download/v1.1/Shizhen-v1.1-Windows.zip)**　·　[查看 Release 和校验值](https://github.com/kevintobe-del/shizhen/releases/latest)　·　[历史版本](https://github.com/kevintobe-del/shizhen/releases)

登录有仓库访问权限的 GitHub 账号后即可下载。[拾帧 v1.1](https://github.com/kevintobe-del/shizhen/releases/tag/v1.1) 新增标题提取和「一刀不剪任务记录」，支持按目录保存标题与 ROI。便携包约 329 MiB，请完整解压后再启动。

[使用说明书](使用说明.md) · [罗盘入口](selection.png) · [模拟榜单](rank-preview.png) · [素材库](library.png) · [高级去重](advanced.png)

![一刀不剪的保存目录与保本 ROI 计算器](trace.png)

## 如何开始

- **使用便携包**　将 Release 中的 `Shizhen-v1.1-Windows.zip`（本机构建时名为 `拾帧独立版-Windows.zip`） 完整解压到可写目录，打开 `拾帧独立版\拾帧.exe`。保留同目录的 DLL、资源和工具，无需另装 Node.js 或 Python。
- **已有完整工程包**　解压 `拾帧独立版-完整工程.zip`，从下方“构建与验证”的构建命令开始。
- **从 GitHub 获取**　仓库使用 Git LFS 保存三个大型运行文件。请使用下面的克隆命令，网页下载的源码 ZIP 可能只包含指针文件。

## 常用工作流

| 目标 | 入口和操作 | 输出 |
|---|---|---|
| 从罗盘挑选作品 | 全类目选品 → 罗盘登录 → 商家 → 商品 → 商品榜单 → 短视频榜 | 复制商品编号、作品链接，或按 25 条一批送入一刀不剪 |
| 保存一批视频 | 一刀不剪 → 浏览 → 完整目录 → 开始溯源 | 保存到选定目录下，缺少的子目录自动创建 |
| 按千川规格导出 | 一刀不剪 → 千川比例适配下载 | 成片进入完整目录下的 `千川比例适配` 文件夹 |
| 快速测算 | 在保存路径下填写佣金率、退款率、技术服务费率和盈利倍率 | 结果保留两位小数，可复制 `-6.79-20%-1.1` 这样的字符串 |
| 保存标题与 ROI | 下载结束后点击“保存标题&ROI记录”，再打开“一刀不剪任务记录” | 以末级目录名保存，展开可逐条复制标题及 ROI 字符串 |
| 用本机素材剪辑 | 素材仓库 → 素材混剪 → 混剪素材库 → 开始批量处理 | 视频、参数记录和任务状态 |
| 核对商品与投放 | 选品中心 → 自选商品 → 保本 ROI → 投放计划 → 投流监控 | 本地测算与手工录入的投放趋势 |

**选源说明**　拾帧读取公开作品页，核对作品编号并比较可用候选的响应大小。候选和媒体重定向都会检查水印地址标记。地址检查无法识别已印在画面中的水印，文件体积也不能证明它是作者上传的原文件。下载结果和平台判定均不作保证。

**联网范围**　开罗盘时使用独立的官方商家会话，榜单只展示当前账号有权访问的数据，部分作品解析可能消耗预览额度。公开作品解析和视频提取会访问相应网站。其余本地剪辑、素材管理和台账计算可离线使用。应用没有接入原软件授权服务、云端 AI 或自动投放服务。

## 构建与验证

在 Windows 上准备 Git、Git LFS、Python 3.10+ 和 Node.js 20+。在 PowerShell 执行以下命令。私有仓库需要有读取权限的 GitHub 账号。

```powershell
git lfs install
git clone https://github.com/kevintobe-del/shizhen.git
Set-Location shizhen
git lfs pull
git lfs fsck
```

关闭构建目录中正在运行的拾帧，再在项目根目录执行以下命令。运行时文件齐全后无需 npm 安装。

```powershell
py -X utf8 build.py
node test.cjs
node trace-test.cjs
py -X utf8 verify.py --pack
```

| 命令或文件 | 验证内容 |
|---|---|
| `build.py` | 将 Windows 运行时、应用源码、图标和说明书复制到 `拾帧独立版` |
| `test.cjs` | 用本机测试服务器和合成片段验证视频提取、剪辑、转码与混剪 |
| `trace-test.cjs` | 模拟候选切换与水印跳转，验证实际文件保存、音轨合并、千川子目录、取消和重试 |
| `verify.py` | 检查脚本、1,359 个素材文件、21 个页面、ROI 与模拟榜单交互，并生成 `probe.json` 和截图 |
| `verify.py --pack` | 验证后在根目录生成并检查便携包和完整工程包，覆盖同名构建产物 |

默认验证使用临时用户目录和模拟榜单。需要额外检查罗盘官方登录入口时，先在 PowerShell 设置 `$env:SZ_CHECK_COMPASS = '1'` 再运行验证。此检查不会登录真实商家账号。真实店铺页面、具体作品可用性和不同显卡的编码效果仍需在使用环境中确认。

## 工程位置

| 路径 | 主要内容 |
|---|---|
| [app/main.cjs](app/main.cjs)、[app/preload.cjs](app/preload.cjs) | 窗口、文件选择、任务调度和本机接口 |
| [app/compass.cjs](app/compass.cjs)、[app/rank-preload.cjs](app/rank-preload.cjs) | 罗盘会话、榜单识别与复制 |
| [app/trace-view.js](app/trace-view.js)、[app/trace-source.cjs](app/trace-source.cjs)、[app/trace-jobs.cjs](app/trace-jobs.cjs) | 目录输入、ROI、选源、下载、音轨和适配 |
| [app/media.cjs](app/media.cjs)、[app/variants.cjs](app/variants.cjs)、[app/library.cjs](app/library.cjs) | FFmpeg 处理、批量版本和素材索引 |
| [app/ledger.js](app/ledger.js)、[app/logic.js](app/logic.js) | 商品、经营测算和投放记录 |
| `runtime/` | Electron 33.4.11 宿主、FFmpeg、FFprobe、yt-dlp 和混剪素材 |

## 数据与分发

个人数据位于 `%APPDATA%\ShizhenLocal`，下载及导出文件留在自己选择的目录。请勿把商家会话、用户数据目录、客户文件或含本机路径的任务记录提交到仓库。更新与迁移步骤见[使用说明书](使用说明.md)。

工程包含第三方二进制组件和既有素材，未包含这些组件的全部上游源码。宿主未重新签名。使用或转交前应核对素材和软件许可，可查阅 [Electron 许可](runtime/LICENSE.electron.txt)、[Chromium 声明](runtime/LICENSES.chromium.html) 和 [FFmpeg 许可](runtime/resources/ffmpeg/LICENSE.txt)。仅处理自有或已获授权的素材。
