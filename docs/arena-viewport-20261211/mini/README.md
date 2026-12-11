# 微信对局：固定围桌、首屏菜单和刺杀执行者

日期：2026-12-11。影响R11、R12、R13、R14、R15及对应文字/安全区要求。仅修改微信相关布局、绘制、mission弹窗映射及必要检查，不改共享求解文件、玩法、后端或历史数据。

## 实现与首屏结果

- 同人数/宽度始终使用共享固定围桌布局（9–12人为圆角轨迹）。44px手机头像、12px昵称不缩；身份/状态固定18px横向信息区，长内容可横滑访问，不能推动头像或桌图。
- 胶囊左侧工具栏合并为单排，保留全部入口。393宽阶段槽48px，320宽34px，均仅按宽度确定。刺杀阶段使用公开的 `game.assassinId`，显示真实席号及完整昵称；不再只显示“等待操作”。
- 五主菜单独立固定在底部安全区上方，滚动内容止于菜单上沿，玩家不会覆盖菜单。393×650时9/11/12人全员、48px上下文动作及五菜单完整首屏；首屏主体不再依赖滚动才能找到主菜单。
- 手机任务出牌通过一个48px“出任务牌”入口打开真正的mission弹窗，成功/失败并排、提交单独下一行，均48px。原mission错误映射到history已纠正；选择、关闭再开和提交仍用原生产处理逻辑。320窄屏另在阶段槽提供“出牌”入口，真实选择/提交按钮不缩。

## 必要检查

本轮最终9项受影响检查通过：新增首屏/actor、横滑手势、mission选择保持3项；既有稳定几何、mission modal、短屏可读碰撞、固定菜单、透明空角命中、真实试玩几何6项。

执行记录：

```sh
node --import tsx --test --test-name-pattern='one stable player arena|actual practice uses a stable|short native screens|mobile mission uses|fixed main menus|transparent card corners|9/11/12-player|metadata horizontal|mission entry' apps/minigame/test/game-core-emphasis.test.ts apps/minigame/test/practice-arena-regression.test.ts apps/minigame/test/arena-viewport.test.ts
```

合并执行8项通过，1项仍引用旧窄屏固定48px槽的断言；按新的width-only槽更新后，仅重跑该受影响项并通过（其余8项未重复）：

```sh
node --import tsx --test --test-name-pattern='actual practice uses a stable' apps/minigame/test/practice-arena-regression.test.ts
```

碰撞、头像/昵称可读字号、横向边界、实体桌避让及点击命中断言保留，未扩到声音、账号、数据库或其他玩法。

## 真实内存试玩与生产Canvas证据

`render.mjs` 从真实 `PracticeSession` 使用 `act/stepBot` 推进9、11、12人同一局的组队表决、任务及刺杀，12人另到终局；未手改phase。为了截住真实刺杀状态，在最后成功任务前切回红孩儿视角，防止生产代操立即完成刺杀。刺杀展示截取非执行者视角，验证公开actor信息。

生产路径为 `PracticeSession → gameScreen → layoutWebScreen → renderScreen`，使用真实打包字体、头像URL、背景/透明桌图和试玩标识。**未运行main.ts完整启动或微信真机**，不把Canvas浏览器实渲染称为真机验收。

已生成12张当前画面：9/11/12各三态的393×650截图、12人393×650终局、12人mission弹窗、12人320×568刺杀；另保存12人metadata横滑后画面。已实际查看12人任务、刺杀、任务modal、横滑后及320刺杀图。

393×650完整安全区为top44/bottom34，胶囊top44/bottom76。玩家区上沿160px，11/12人高度350px；48px主操作落在518–566px，五菜单位于578–616px，滚动裁切底574px。9人玩家区更短。每局跨阶段桌图及全员卡片/头像坐标完全相同。

metadata使用真实 `attachTouchNavigation` 手势：水平滑动到36px末端时，页面纵向滚动0次、误点0次、玩家坐标不变；同一区域纵向拖动仍能滚动。mission弹窗已实际选成功、关闭并重开，选择保留且提交可用。

刺杀执行者测试昵称为“红孩儿执行者昵称Alpha123”，实际席号1，完整显示。绘制器遇到中点会逐字fillText，因此最初“整行必须作为一个fillText参数”的取证断言误报；没有改生产源码或重复全部绘制，改用真实字体换行完整性、行高和实际截图核验，再对既有JSON轻量校验。

```sh
node docs/arena-viewport-20261211/mini/validate-existing.mjs
```

此轻量校验exit0，结果在 `acceptance.json`。它检查首屏、固定菜单、同局坐标、actor全文/行高、实际横滑、mission控件及源码指纹一致。

## 320×568边界与数据范围

320宽采用更紧凑的width-only顶部槽：全员、刺杀执行者和五菜单可以首屏，五菜单仍固定在496–534px。**其他独立48px大上下文动作仍需要滚动**：自然动作框底552px，而正文可视底492px，额外需60px；mission已通过阶段槽入口处理。因此不能宣称整个R11在320极短屏所有条件同时达标。

`run-manifest.json` 保存runId、每组真实非持久化试玩ID、源码/离线bundle及字体指纹；账号、房间、对局、数据库、服务的持久化资源清单全空。未访问正式域名或数据库，HTTP请求0、页面错误0，独立临时Chrome已关闭。旧30素材一致性检查未重复；素材未改。主任务已构建微信包（见上级`builds.json`），未上传/提审。其余人工/真机验收待后续完成。
