# AGENTS.md — AI 编程助手项目指南

本文件供任何 AI 编程助手（ZCode / Claude Code / Cursor / Copilot 等）在本目录工作时自动参考。

## 项目是什么

「手表维修报价」——Windows 桌面应用（Electron 33 + 原生 HTML/CSS/JS，无前端框架），用于智能手表维修报价的查询、管理和报价单生成。单一用户（店主本人），已上线日常使用。

- 远程仓库：`https://github.com/uaatb/watch-quote`（**私有**，含商业报价数据，勿改为公开）
- 内置数据：27 个华为手表型号 / 213 条报价，取自用户线上工作台
- 应用图标：美元立方（`build/icon.ico`）

## 常用命令

```bash
npm start                    # 开发运行
npm run dist                 # 只打包不发布（输出 dist/）
bash scripts/release.sh      # 发布新版本（版本号自动+1 → 打包 → 传 GitHub Release → 提交推送）
```

## 改动流程（分支约定）

- **小改动**（修 bug、改文案、价格调整）：直接在 main 上改 → `npm start` 实测 → commit → `bash scripts/release.sh`
- **大改动**（新功能模块、界面重构、数据结构调整）：先 `git switch -c feature/xxx` 开分支，在分支上改并实测，确认没问题再 `git switch main && git merge feature/xxx`，最后发布
- **永远不要发布未经 `npm start` 实测的代码**——这是唯一不可妥协的纪律
- 线上版本出问题：`git revert <commit>` 后重新 release，客户端会自动收到修复版本

## 发布纪律（重要）

1. 改完代码先 `npm start` 实测，再 commit，最后 `bash scripts/release.sh`
2. **版本号永远由 release.sh 自动 +1，不要手动改 package.json 的 version**
3. 远端 Release 的 git tag 由 electron-builder 自动创建，**脚本/人工不要再打同名 tag 推送**（会冲突）
4. 发布需要 GitHub 令牌：环境变量 `GH_TOKEN`，或文件 `%APPDATA%\手表维修报价\update-token.txt`（release.sh 会自动读后者）

## 更新机制（electron-updater）

- 启动 5 秒后自动检查 GitHub Releases；菜单「工具 → 检查更新」手动查
- 发现新版 → 弹窗确认下载 → 下载完弹窗 → 静默安装重启（autoDownload=false）
- 更新 feed 的访问令牌从 `%APPDATA%\手表维修报价\update-token.txt` 读取——**该文件不要删除、不要提交**
- 用户数据 `%APPDATA%\手表维修报价\quote-data.json` 与程序分离，重装/更新不丢

## 数据结构

`data/quote-data.json`（内置初始数据）：

```
{ version, shop: {name, phone, note}, categories: [...],
  models: [{ id, name, category, order,
             items: [{ id, repair_item, color, price, remark }] }] }
```

同一型号同一维修项目可按颜色存多条不同价（color 为空 = 不区分颜色）。

## 本机踩坑记录（少走弯路）

- **Chromium 的 number input 对程序化键盘输入不生效**：表单数字字段一律用 `type="text" + inputmode`
- **npm 安装用国内镜像**：`--registry=https://registry.npmmirror.com`，Electron 二进制加 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`
- **github.com 主域名间歇性连不上**（国内网络）：`git push` 失败就重试；应用的更新链路走 api.github.com + objects.githubusercontent.com，不受影响
- **这台机器 LOCALAPPDATA 在 D 盘**：应用装在 `D:\Users\Administrator\AppData\Local\Programs\watch-quote\`
- **中文路径经 Git Bash 传参会乱码**：操作中文文件名的 exe/路径时用 PowerShell
- **UI 风格**：Windows 记事本式简洁（白底、细边框、Segoe UI），不要加重装饰和深色主题
- 无代码签名：安装时会弹 SmartScreen 警告，属正常
