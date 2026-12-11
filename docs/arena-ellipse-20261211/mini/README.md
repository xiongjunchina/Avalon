# 微信真椭圆围桌与首屏补偿

日期：2026-12-11。对应R11、R12、R13及字体/可读性要求。用户已否决c527采用的方形/圆角矩形环绕；该轮旧证据保留，但不再作为本轮设计或验收依据。本轮只采用数学椭圆，不使用方形、安全名单或百分比旧圈兜底。

## 最小微信改动

仅 `web-layout.ts` 调整真实对局手机预算：胶囊下安全间隔由8px降为4px（正文top80），轮次行18px＋2px间隔，阶段/终局统一34px。12px阶段文字保留两行17px行高，完整显示刺杀执行者席号和昵称。等待页和电脑不做这轮手机压紧。

因此393×650完整微信安全区下玩家区上沿固定134px；最大380px椭圆结束于514px，后接4px间隔和56px动作框，动作框底574px，五菜单固定578–616px，底部安全区34px。44px头像、12px昵称、11px身份及18px横向metadata保持不变；mission功能未改、未重复功能测试。

## 必要检查

```sh
node --import tsx --test --test-name-pattern='one stable player arena|actual practice uses a stable|short native screens|fixed main menus|transparent card corners|9/11/12-player' apps/minigame/test/game-core-emphasis.test.ts apps/minigame/test/practice-arena-regression.test.ts apps/minigame/test/arena-viewport.test.ts
```

精准6项一次通过，约0.7秒。断言不再允许rounded-perimeter，核对玩家卡中心及实际头像中心的椭圆方程，保留同局/同宽稳定、碰撞、桌实体避让、字号、边界和命中检查；未重复mission选择/提交、账号、声音或其他模块。

## 当前源码的真实试玩Canvas实渲染

```sh
ARENA_SOURCE_STABLE=1 MINIGAME_PLAYWRIGHT_PATH=/Users/xjun/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs node docs/arena-ellipse-20261211/mini/render.mjs
node docs/arena-ellipse-20261211/mini/validate-existing.mjs
```

两条命令均exit0。通过真实 `PracticeSession` 的 `act/stepBot` 推进9/11/12人局，再走生产 `gameScreen → layoutWebScreen → renderScreen`。每组票态、任务、刺杀均为同一局，12人另到终局；未强行修改阶段。真实头像URL、字体、桌图和试玩标识保留。未运行main.ts完整启动或微信真机，不能称为真机验收。

| 393×650人数 | 玩家区上沿/高度 | 桌图宽 | 结果 |
| --- | --- | --- | --- |
| 9 | 134 / 350px | 237.959px | 全员、48px上下文操作、五菜单首屏 |
| 11 | 134 / 367px | 237.959px | 同上 |
| 12 | 134 / 380px | 250.968px | 同上；动作框底恰为574px |

所有393宽画面为35°真椭圆，仙桌−10°且保持自然3:2图片比例；玩家卡与头像中心椭圆方程最大误差小于1.4e−15。每局跨票态/任务/刺杀/终局桌图与全员坐标完全相同。metadata沿用横滑机制，12人实测滑至44px末端、误纵滚0、误点0，纵向拖动仍可正常滚动，玩家坐标不变。

共11张当前截图：9/11/12各三态393×650、12人终局393×650、12人刺杀320×568；另有12人metadata横滑后图。已实际查看12人刺杀、任务及终局图，确认为椭圆围桌，全部主体/动作/菜单可见。刺杀执行者“1号 红孩儿执行者昵称Alpha123”全文清晰可见。

完整坐标、数学误差、首屏结果见 `canvas-results.json`；轻量独立验收见 `acceptance.json`。`run-manifest.json` 保留runId、源码/离线bundle及字体指纹、实际非持久化试玩ID；字体全部loaded、页面错误0、HTTP请求0、独立Chrome已关闭，持久化账号/房间/对局/数据库/服务清单全空。旧证据未覆盖，未触碰正式环境或历史数据。

## 320×568明确边界

当前320样本仍为真实可读椭圆，五菜单固定首屏；没有降头像/字号或退回方形。该样本5/6/7/8号玩家超出正文可视底492px，最大110.84px，独立动作框底663px（需额外滚动171px）。因此不把此尺寸的“全员＋大动作同屏”记为通过，也不据此重复已经通过的393完整取证。若共享层另补更好的窄宽seed，只需补该窄宽样本，不覆盖本轮393结果。
