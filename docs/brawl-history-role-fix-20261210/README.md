# 乱斗历史角色投影修复（2026-12-10）

## 原因和改动

乱斗存档同时保留经典引擎兼容身份 `roles` 和真实角色 `brawlRoles`。历史/复盘摘要只投影了兼容身份，导致观音菩萨等角色显示成取经护法；全员名单读取真实 `brawlRoles`，因此两处相互矛盾。角色分配本身没有因此变成护法。

`accounts.ts` 和管理员复盘现在共用 `brawlHistorySelfFields()`，从已结束存档的真实乱斗角色与 registry 生成本人角色名和阵营；未知旧角色明确显示“未知乱斗角色”。只有 `brawlRoles`、没有实时 `brawl` 容器的旧存档同样可正常复盘。进行中的私密角色仍不投影。

角色统计原来把乱斗角色累计到经典护法/女妖占位，现按真实乱斗角色独立统计；总胜负与阵营统计使用真实角色阵营，经典统计保留独立口径。网页和微信的统计展示及历史/复盘备用行使用相同真实身份。只纠正读取与展示，不迁移、不重写历史 JSON，不改真实战绩记录。

## 必要验证

- 新增 server 纯投影回归 **6 项通过**：30 种乱斗角色、旧存档、经典兼容、真实阵营与未知角色、进行中隐私、管理员复盘、模式独立角色统计。测试为合成行与内存适配器，不访问数据库。
- 新增网页角色展示 **2 项通过**，新增微信历史/统计模型 **2 项通过**；共 **10 项新增回归**。
- 既有网页账户/复盘 **2 项通过**；既有微信账户统计与复盘定向 **2 项通过**。本次合计 **14 项**，不扩展其他模块回归。
- `npm run typecheck` 通过。
- PostgreSQL 另提供 `apps/server/test/brawl-account-summary-postgres.test.ts` **1 项定向测试**，使用严格独立数据库 guard，覆盖真实 JSON SQL、历史 API、复盘 API、管理员复盘与角色统计，验证读取前后存档不变。runId 与账号/房间/对局 UUID 输出至测试诊断；finally 先关应用和连接，再删除本次 schema，并新建只读连接验证 schema 已移除。该项由主代理在全新独立 PostgreSQL 执行，结果见发布核验记录，本页不把模型测试冒充 PostgreSQL 证明。

相关命令：

```bash
node --import tsx --test apps/server/test/brawl-account-summary.test.ts
node --import tsx --test apps/web/test/brawl-history-display.test.ts apps/minigame/test/brawl-account-history.test.ts
node --import tsx --test apps/web/test/accounts.test.ts
node --import tsx --test --test-name-pattern='account panel loads player statistics and history|player replay shows full round details and favorite action' apps/minigame/test/player-extras.test.ts
npm run typecheck
```

## 实际渲染

使用当前生产 React 组件、完整 main.tsx CSS 顺序、项目真实字体与原画；API 由隔离浏览器 context 内的合成响应拦截，合成响应经实际 `Accounts.history/replay/statistics` 投影生成。本地只启动 Vite 资源服务，没有启动数据库或后端服务，也没有访问正式 API。

网页在 **393×844** 与 **1280×844** 实际打开历史、展开全员角色、进入复盘，目视确认本人摘要与全员名单均为“观音菩萨 · 蓝方”，原画也为观音。两尺寸均无横向溢出、无页面错误、无失败图片，字体 loaded。

微信使用当前 `PlayerPanel`、`layoutDocument` 和生产 `renderWebScreen` 在浏览器 Canvas 实绘历史与角色统计。图片使用网页同源角色/背景及小游戏真实 symbol 素材。两尺寸字体 loaded，素材无加载失败，观音名称/原画和独立乱斗统计一致。Canvas 页面已按自然内容滚动至受影响区域；安全区 top88/bottom34。此证据属于 **Canvas 浏览器实渲染**，不等同微信真机或开发者工具验收。

| 要求 | 状态 | 自动检查 | 实际画面 |
| --- | --- | --- | --- |
| R28 真实乱斗角色、阵营、原画一致 | 已实现并渲染核验 | 30 角色投影 + camp + web/Canvas模型 | 历史摘要、全员名单、复盘、角色统计均观音 |
| R29 进行中角色私密边界 | 已实现并定向验证 | active phase 不返回真实角色字段 | 无新增进行中公开画面，渲染不适用 |
| R33 复盘完整名单与角色 | 已实现并渲染核验 | replay/roster 定向检查 | 10 人完整名单和本人角色一致 |
| R36 历史与角色统计准确 | 已实现并渲染核验 | 乱斗独立统计且不重复计入经典占位 | 网页、Canvas 乱斗角色名和原画一致 |
| R07/R08/R09 可读与边界 | 受影响区域已渲染核验 | 无横向溢出，字体和图片加载完成 | 393/1280 实际截图；微信真机待用户验收 |

图片：`web-history-{393,1280}.png`、`web-replay-{393,1280}.png`、`web-stats-{393,1280}.png`（统计卡区域截图），`canvas-history-{393,1280}.png`、`canvas-stats-{393,1280}.png`。机器可读结果见 `render-results.json`。

运行时代码已包含于 `dc00eff`；补充隐私/未知角色单测与本页证据由主代理后续提交。真实玩家原局及微信真机最终验收由用户完成；本轮没有上传微信包。
