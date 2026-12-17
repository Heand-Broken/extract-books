# Extract Books / 拾书

从图书页采集结构化元数据，生成本地书架。

**一句话**：把页面上的 `schema.org/Book`、微数据、OpenGraph 图书元数据采集成书卡，本地汇总，导出 CSV / Markdown / BibTeX。缺失字段留空，系统不猜。

Manifest V3 · TypeScript · esbuild · 零依赖 · 零后端 · 零账号

## 功能（V1）

| 功能 | 说明 |
|---|---|
| 结构化采集 | 读 schema.org/Book、微数据、OpenGraph、ISBN/作者/出版社等元数据 |
| 本地书架 | ISBN / URL / 标题归一化去重，跨页面累积 |
| 手动补齐 | 缺失字段可手动编辑（用户填，系统不猜） |
| 多选导出 | 勾选书卡，导出 CSV / Markdown / BibTeX，均带来源链接 |
| 广告位 | 配置驱动，可单独关闭，设置页有总开关 |

**隐私**：所有数据存在本机 chrome.storage.local，没有服务器、没有账号、没有统计；零 host 权限、零可选权限，只读当前页面已有数据。

快捷键：**Alt+Shift+B**（与全系列不冲突）。扩展 ID：`extract-books@localfirst.dev`。

## 构建

```bash
npm ci
npm run typecheck
npm run build:all          # dist/ (Chrome/Edge/Opera) + dist-firefox/
npm run pack               # 四个渠道包 -> release/
node scripts/pack-source.mjs  # 源码包
```
