# 微信建房页：队长分配 / 流局计数选择框

日期：2026-12-10。要求：R07、R22。仅强化建房页 `setup-c-field`；选项文本、设置值、点击行为、经典/乱斗适用规则不变，未更改弹出菜单或其他控件。

- 标签与选择框同行，原42px整行命中范围保留；框36px高，右对齐，最大宽246px。
- 底色 `#fffdf6`，1.5px `#967337` 深金棕边，圆角9px；最右30px为 `#b45309 → #78350f` 琥珀箭头区，以2.2px浅色路径画下箭头，避免符号字体差异。
- 选项13px、600字重、深褐 `#382713`。320px视口中标签52px、最小间距8px、框200px，文本区150px；最长队长选项“开局打乱一次，整局循环”真实字体宽143px，两种流局选项各111.215px，均保留全文，不省略、不缩字。

## 必要检查

```sh
node --import tsx --test apps/minigame/test/setup-c-layout.test.ts apps/minigame/test/setup-density.test.ts
```

现有5项检查通过，涵盖双模式适用设置、值保留、规则/阵容互换及紧凑布局。未扩大测试范围。

## Canvas 浏览器实渲染

当前源码使用生产 `settingsScreen → layoutWebScreen → renderScreen`，实际解码现有背景图片并加载打包字体。修改前基线固定为 `8f39cdfb950e464ab31ac7999d7e1bfee81554cc` 的两个受影响源文件。文件指纹见 `source-manifest.json`。

复现命令：

```sh
MINIGAME_PLAYWRIGHT_PATH=/Users/xjun/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs node docs/setup-select-20261210/mini/render.mjs
```

| 视口 / 状态 | 截图 | 实际观察 |
| --- | --- | --- |
| 393×844，经典规则 | `after-classic-rules-393.png` | 队长和流局两个框边界、箭头明确，全文可见 |
| 393×844，乱斗规则 | `after-brawl-rules-393.png` | 队长框清晰；保留乱斗不显示经典流局控件的原行为 |
| 320×568，经典规则 | `after-classic-rules-320.png` / `after-classic-rules-320-bottom.png` | 最长队长选项及“每难累计”全文可见，无挤压箭头；页面高度不变 |
| 1280×800，经典规则 | `after-classic-rules-1280.png` | 选择框最大246px，未随电脑宽度无限拉长，标签保持左侧 |

修改前393双模式各一张。共6条渲染记录字体加载完成，无页面错误、横向越界。`canvas-results.json` 同时记录4个当前状态下全部候选文案的真实测量宽度和容器预算，均可完整容纳。

已查看上表4个实际画面。此结果为 Canvas 浏览器实渲染，微信开发者工具和真机仍待用户验收。未构建或上传微信包、未访问正式环境、未启动后端/数据库，创建账号/房间/对局清单均为空；独立临时Chrome由 finally 关闭。前两轮证据目录未改写。
