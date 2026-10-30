# 手表维修报价 · 桌面端应用

智能手表维修报价管理工具（Windows 桌面应用），数据取自线上 Kemagic Repair 工作台，内置 27 个华为手表型号、213 条维修报价。

## 功能

- **报价浏览**：左侧型号库按系列分组（GT / Watch / Watch D / Watch Buds / Watch Ultimate / Fit），右侧显示该型号全部维修项目的颜色、价格、备注
- **同型号同项目，不同颜色不同价**：如 watchUlitmate 陶瓷表圈 绿 ¥280 / 蓝 ¥100 / 黑 ¥75，颜色带彩色圆点标识
- **搜索筛选**：按型号、维修项目、颜色、备注、价格实时搜索；可按分类、维修项目下拉筛选
- **报价管理**：新增/编辑/删除型号和报价条目（双击表格行可编辑），改动自动保存
- **报价单**：勾选条目加入报价单 → 填客户/店铺信息 → 可调数量 → 打印或另存为 PDF
- **Excel 导入导出**：导出全部报价为 xlsx；按表头（分类/型号/维修项目/颜色/价格/备注）从 xlsx 导入替换
- **数据安全**：修改自动保存至 `%APPDATA%\手表维修报价\quote-data.json`；「编辑 → 恢复内置数据」可一键还原初始 213 条报价

## 快捷键

| 快捷键 | 功能 |
|--------|------|
| Ctrl+N | 新建报价单 |
| Ctrl+Shift+N | 新增型号 |
| Ctrl+Enter | 编辑选中项 |
| Ctrl+D | 删除选中项 |
| Ctrl+S | 导出 Excel |
| Ctrl+P | 打印报价单 |
| F5 | 重新加载数据 |

## 开发运行

```bash
cd watch-quote-app
npm install   # 已装好可跳过
npm start
```

## 打包安装程序

```bash
npm run dist   # 输出到 dist/手表维修报价 Setup x.y.z.exe
```

## Git 仓库与热更新

- 私有仓库：https://github.com/uaatb/watch-quote （源码 + GitHub Releases 发布源）
- **发布新版本**：提交代码后执行 `bash scripts/release.sh`，自动完成"版本号+1 → 打包 → 上传 Release"
- **客户端更新**：应用启动 5 秒后自动检查新版本，弹窗提示后点击即可下载并重启安装；也可在菜单「工具 → 检查更新」手动查
- 更新访问令牌：`%APPDATA%\手表维修报价\update-token.txt`（私有仓库需要，勿删勿提交）
- AI 编程助手交接：见 `AGENTS.md`（项目约定、命令、踩坑记录都在里面）

## 目录结构

```
watch-quote-app/
├─ main.js            # 主进程：窗口、菜单、数据持久化、Excel、打印/PDF
├─ preload.js         # 渲染层安全桥接
├─ renderer/
│  ├─ index.html      # 界面结构
│  ├─ styles.css      # 记事本式简洁风格
│  └─ app.js          # 界面逻辑
├─ data/
│  └─ quote-data.json # 内置初始数据（27 型号 / 213 条报价）
└─ build/
   ├─ icon.ico        # 应用图标（美元立方）
   └─ icon.png
```

## 修改初始数据

编辑 `data/quote-data.json` 后，在应用菜单点「编辑 → 恢复内置数据」即可用新数据覆盖本地修改。
