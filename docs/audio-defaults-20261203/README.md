# 背景音乐与操作音效默认开启

2026-12-03，用户补充要求：进入游戏后默认播放，除非玩家自行关闭。

## 实现

- 网页、微信共用的偏好解析改为默认 `music:true / effects:true`。无存储、损坏存储或缺失字段使用开启；明确保存的布尔值（含false）保留。启动不写入或重置玩家偏好。
- 网页SoundProvider在可见页面挂载时即尝试启动；受浏览器自动播放策略拦截时，首次真实交互解锁。初始处于后台的页面在回到前台时也尝试启动。
- 微信在首次render完成后启动，避免声音回调早于状态初始化。操作音效按操作触发；不播放无操作的循环音效。
- 保留系统静音、通话优先及前后台暂停规则。失败的微信音乐实例清理后，后续交互可以重试。
- 共享UI skill R25已同步。

## 声音专项检查

- `node --import tsx --test apps/web/test/audio.test.ts apps/minigame/test/sound.test.ts`：12/12通过，覆盖默认开启、存储关闭保留、首次启动、自动播放受限后恢复、声音独立开关、前后台与语音优先等声音相关行为。
- 最终 `npm run typecheck`通过；`git diff --check`通过。未扩大到无关能力模块回归。

## 实际浏览器核验

在127.0.0.1:5173使用真实SoundProvider、SoundControls和AudioContext，QA存储使用独立键，不修改玩家原有声音偏好。

1. 无有效QA存储时：背景音乐、操作音效开关均为on。Chrome首次自动播放尝试被拦截，context为suspended。
2. 点击实际操作按钮：context变为running，musicPlaying=true、activeSources=1、播放时钟前进、error为空。[实际画面](web-playing.jpg)
3. 关闭两个开关并刷新：两项均为off，context未创建、musicPlaying=false、activeSources=0。关闭选择得到保留。

以上证明浏览器播放器启动和偏好行为，未验证用户设备扬声器/系统音量。微信真机的自动播放与实际听感仍待用户扫码验收。微信包仅生成Preview，不上传开发版本、提审或发布；未部署ECS。
