# 建房配置模式按钮窄屏修复

日期：2026-12-08。仅调整网页 `SettingsFields` 共用的模式按钮，覆盖房间设置和常用设置编辑；游戏规则、服务端和微信 Canvas 均未改动。

## 原因与调整

- 320px 视口的房间设置中，模式行可用宽度为261px，两个按钮因通用 `div[style*="display: flex"] > button` 样式获得不可收缩的 `flex: 0 0 auto`、`min-width: fit-content`，乱斗按钮右缘达到405.625px。
- 移除模式行的内联flex布局，以 `repeat(2, minmax(0, 1fr))` 等分可用宽度。
- 文案简化为“经典模式”“仙魔大乱斗”，保留原有图标、选中反馈和切换逻辑。
- 按钮44px高、14px粗体、14px圆角、8px间距。清除预设编辑页给主按钮附加的18px上边距，保证两项对齐。

## 验证

使用当前React页面、完整CSS加载顺序和字体，在本地Vite浏览器中渲染；API与WebSocket使用现有本地fixture，不连接或写入ECS。

| 要求ID | 状态 | 实际验证 | 证据 |
| --- | --- | --- | --- |
| R08 | 已实现并渲染核验 | 房间设置320/393/430/1280px，两种选中状态；预设编辑320/1280px，两种状态；12组按钮边界及文字均在所属容器内 | `dist/setup-mode-width-results.json` |
| R09 | 已实现并渲染核验 | 经典/乱斗文字完整单行，无逐字折行 | `dist/setup-mode-width-room-brawl-320.png` |
| R10 | 已实现并渲染核验 | 两列等宽、44px高，图标和文字居中；预设编辑也保持同高 | `dist/setup-mode-width-preset-classic-320.png` |
| R18 | 已实现并渲染核验 | 实际点击切换经典/乱斗，选中反馈及对应设置随之切换 | 同上12组记录 |

320px房间设置中每个按钮宽126.5px，右按钮止于286.5px；更窄的预设编辑内容区每项宽117px，文字仍完整。

- 相关现有检查：`node --import tsx --test apps/web/test/setup-settings-details.test.ts`，3项通过。
- 当前网页生产构建：`./node_modules/.bin/vite build --config apps/web/vite.config.ts`，通过；保留原有大分包体积提示。
- `git diff --check` 通过。未运行无关模块回归。
- 微信Canvas的同类建房按钮已按屏宽分配，布局数据检查未发现同因溢出，故不修改该端；本次不是微信真机验收。
- ECS未部署，微信包未上传、提审或发布；真实手机效果待用户验收。

截图和量化记录保留在本机忽略目录 `dist/`，不加入Git素材。
