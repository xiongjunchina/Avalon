# 微信 Canvas：方案 C 选中态与阵营人数修正

日期：2026-12-10。要求：R07、R22。仅修改建房页专用绘制，规则、阵容计数来源和切换状态不变。

- 人数摘要保留原位置和单行“蓝方 N · 红方 N”，蓝方为 `#1e40af`，红方为 `#991b1b`，700 字重；真实打包字体测量后靠右排布，与左侧标题保留 8px 以上距离。
- 两页签独立圆角边框、间距 8px。选中 `#b45309 → #78350f` 深琥珀渐变、`#fffbeb` 粗体；未选 `#fefbf2` 象牙底、`#633c1a` 深字、`#b99b55` 描边。去掉旧单下划线。托盘高度仍为 44px，按钮仍为 38px，后续内容位置不变。

## 必要检查

`node --import tsx --test apps/minigame/test/setup-c-layout.test.ts apps/minigame/test/setup-density.test.ts`

5 项通过。覆盖双模式页签互换、主要控件坐标保持、规则/阵容分离、已有数据和条件显示保留。未扩大到账号、对局或其他模块。

## Canvas 浏览器实渲染

复现命令（不安装依赖）：

```sh
MINIGAME_PLAYWRIGHT_PATH=/Users/xjun/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs node docs/setup-emphasis-20261210/mini/render.mjs
```

当前代码使用生产 `settingsScreen → layoutWebScreen → renderScreen`，加载现有打包字体和图片，运行在独立临时无头 Chrome。修改前基线固定为本轮开始时的 HEAD `f907342ac568b75299e7879fb4a0a2a7133057c2`，读取两个受影响源文件；基线和文件 SHA-256 记录于 `source-manifest.json`。旧 `docs/setup-c-20261210/mini` 未改写。

| 视口 | 状态 | 结果 |
| --- | --- | --- |
| 393×844，顶部44/底部34安全区 | 12人经典、乱斗 × 规则、阵容，共4态 | 已检查实际截图；蓝/红名称与数字可辨，深琥珀选中项明确，未选边框完整 |
| 320×568，相同安全区 | 同上4态 | 已渲染；抽查经典规则图，文字未裁切，两按钮间距可见 |
| 1280×800，顶部88/底部34安全区 | 同上4态 | 已渲染；抽查乱斗阵容图，限宽居中，摘要和页签无重叠 |

所有12个当前状态字体加载完成，无页面错误、横向越界；几何记录确认两页签间距8px，摘要与人数标题分离，页签托盘未增高。完整节点结果在 `canvas-results.json`。393修改前经典/乱斗规则图各1张用于对照，当前状态按需保留首屏和下滚截图。

主要截图：`after-classic-rules-393.png`、`after-classic-roster-393.png`、`after-brawl-rules-393.png`、`after-brawl-roster-393.png`、`after-classic-rules-320.png`、`after-brawl-roster-1280.png`。

这是 Canvas 浏览器实渲染，微信开发者工具及真机仍待用户验收；未上传微信包、未操作 ECS。未启动后端或测试数据库，未创建账号/房间/对局；临时浏览器由 finally 关闭。
