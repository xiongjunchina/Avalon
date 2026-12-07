# 昵称头像与对局首帧异常修复

日期：2026-12-07（Asia/Shanghai）。源码基线：`a85e790`。仅处理用户本轮三个症状，保留现有A布局及B桌面，不扩大其他模块回归。

## 问题一：预置头像保存报错与等待区编辑入口丢失

### 原因与修复

网页及微信共用的目录已有30张头像，截图“啃竹小灵熊”是`/art/avatars/wx-28.webp?v=v2`。服务端内容安全白名单却仍只认第1–12张，第13–30张被送入上传头像解析器并触发`INVALID_AVATAR`。昵称与头像通过同一`PATCH /api/me`提交，因此合法昵称也无法随该头像一并保存；不能据此推断昵称违规。同一白名单还用于公开快照过滤，导致这些头像可能对本人可见、对其他玩家不可见。

`apps/server/src/content-safety.ts`将受信任预置头像精确扩至1–30张；路径、WebP扩展名、单个受限版本参数以及自定义上传/外部URL限制均保留。微信复用相同目录与提交路径，后端修复也覆盖微信预置头像，未修改微信源码。

等待区源码没有渲染资料编辑按钮，已有`.seat-avatar-edit-badge`样式仍在。`apps/web/src/main.tsx`恢复本人头像旁的编辑按钮，复用原`ProfileEditor`与服务端保存后房间广播；他人头像不显示编辑入口。`mobile-core.css`将入口设为28px圆形、浅金底深色图标，与头像下方麦克风分离。资料保存不发送准备/游戏命令。

### 定向检查及实际画面

- 新增安全门回归先复现`INVALID_AVATAR`：2项中1失败；修复后连同现有头像输入与目录检查，**17项通过，0失败/跳过**。覆盖30张带/不带版本参数的实际写前门与公开过滤门、13种伪造/越界路径拒绝；用户上传与SSRF边界保持原检查。
- `apps/web/test/waiting-profile.browser.js`先确认完整App找不到本人编辑按钮。恢复后验证320/393/1280宽、经典/乱斗、12人等待区共6场景：打开编辑器→切至萌趣仙童→选择第28张→保存昵称/头像→消费房间更新→返回等待区；仅本人有按钮、准备状态不变、游戏命令0、麦克风重叠0、横向溢出0、运行错误0。
- 浏览器HTTP/WS使用隔离fixtures；头像门测试使用真实`ContentSafety`对象。没有将此表述为真实数据库落库、公网多人或微信真机验收。

## 问题二：开局先挤成小圈，再恢复正常围桌

### 原因与修复

`GamePanel`初始舞台尺寸未测量，先以`data-orbit-layout=pending`渲染旧的横向环与默认小头像；普通`useEffect`在首次绘制后才测量，随后切成当前倾斜布局。393×844实测旧状态为296px高/30px头像，新状态为402px高/44px头像，直接复现截图2→3的跳变。这是前端测量时序问题，不是该现象本身证明网络断线。

将同一测量逻辑移到`useLayoutEffect`，首次浏览器绘制前同步完成；阶段依赖保留，覆盖发牌倒计时结束后首次出现玩家区。没有调整布局算法、玩家区高度、桌图大小、35°座位轨道或−10°桌面角度。图片本身尚未解码可能独立造成头像短暂空白；本次修复不以等待头像下载来决定布局，也不声称所有图片加载延迟已消除。

### 定向检查及实际画面

- `apps/web/test/arena-first-frame.browser.js`在完整App、真实CSS/字体/头像下通过MutationObserver记录首次DOM提交。原实现捕获`pending/landscape/30px → perspective/tilted/44px`，回归明确失败。
- 修复后393×844及1280×800，各验证冷启动和`dealing → proposing`。四种进入路径首次可观察状态均为`perspective/tilted`、12人、桌面−10°；手机44px/402px高、电脑52px/423px高，未观察到旧回退提交；运行错误0。
- 直接相关布局与GamePanel控件检查**9项通过，0失败**。未重复其他法宝、音频或账号模块回归。

## 交付检查与证据边界

共**26项定向自动检查**通过，另有上述6个等待区场景和4个首帧进入路径。`npm run typecheck`、`npm run build:server`及网页Vite构建通过；已有大chunk提示保留，未夹带无关拆包改动。独立只读复核未发现阻断问题。

```bash
node --import tsx --test apps/server/test/builtin-avatar-safety.test.ts apps/server/test/avatar-input.test.ts apps/web/test/avatar-catalog.test.ts
node --import tsx --test apps/web/test/web-arena-emphasis.test.ts apps/web/test/treasure-controls.test.ts
npm run typecheck
npm run build:server
npx vite build --config apps/web/vite.config.ts --outDir ../../dist/profile-startup-20261207/web
```

实渲染截图已查看，JSON与截图保留在本地`output/profile-startup-20261207/`、`output/profile-arena-20261207/`。浏览器脚本已随源码保存，可针对当前Vite重放；不把最终截图替代首帧序列证据。

| 受影响要求 | 状态 | 证据 |
| --- | --- | --- |
| R02/R07/R08/R10/R23/R37 | 已实现并渲染核验 | 等待区自己头像旁编辑入口、可读按钮、资料更新、30张头像校验；320/393/1280实渲染 |
| R11/R12/R13/R14/R40 | 已实现并渲染核验 | 首帧记录及手机/电脑完整对局截图；现行倾斜构图、全员与徽章保留 |
| 微信共享头像提交/公开过滤 | 后端检查通过，待真机 | 同一目录与服务端安全门；本轮未生成新微信包、未做真机验收 |

本轮按项目约定提交推送GitHub，未手动部署/重启ECS，未上传微信开发版本、提审或发布。ECS自动更新是否已完成及用户手机刷新后的结果分别待核对；本地构建不表示线上已生效。未修改历史对局或用户现存素材。
