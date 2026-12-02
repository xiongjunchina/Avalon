# 微信音乐加载失败：直连媒体地址修复

2026-12-03，用户在794423a手机预览中观察到“音乐暂时无法加载，可在声音设置中重试”。本次仅处理微信音频加载链路，对应UI规范R25/R40；不调整默认开关、播放器界面或对局布局。

## 已确认的证据

- 旧客户端把API基础地址 `https://game.ccnepower.com/avalon` 与已为绝对路径的 `/audio/...` 拼接，实际请求 `/avalon/audio/...`。
- 线上该音乐和tap音效旧地址均返回HTTP 308，Location为同源 `/audio/...`。此行为与仓库portal路由一致。
- 音乐正式直连地址返回200、`audio/mpeg`、Content-Length=5638207；Range 0–31返回206、正确Content-Range及ID3头。
- 对应本地源文件为有效MP3，48000Hz双声道，176.129秒，大小5638207字节。
- 原客户端丢弃InnerAudioContext的errCode/errMsg，因此旧截图不能单独证明微信的具体失败类别，也不能证明308是唯一原因。

## 修复与检查

- 微信音乐及操作音效统一直接使用同源 `/audio/...`。仅分离媒体路径，API、图片和邀请子路径保持原有行为；不依赖小游戏未核实的全局URL对象。
- 在设置src之前注册错误回调；失败时记录公开媒体src和微信errCode/errMsg，保留销毁失败实例及后续交互重试。
- 微信官方类型定义提供这些错误字段及音频支持信息：[官方minigame-api-typings](https://raw.githubusercontent.com/wechat-miniprogram/minigame-api-typings/master/types/wx/lib.wx.api.d.ts)。若新包仍失败，可据实际错误码继续区分网络、文件、格式等原因。
- subpath回归在旧代码上先失败；修复后音频及子路径5项检查通过。增强后的错误详情/重试单项再次通过；`npm run typecheck`和`git diff --check`通过。未重复无关功能测试。
- 源码差异经过独立只读复核，未发现阻断问题。

## 验收边界

HTTP检查确认正式媒体地址有效，单元检查确认客户端使用直连地址和保留声音偏好；均不能替代真实微信设备播放验证。本次新手机预览仍待用户扫码确认声音与错误提示情况，不将“开发者工具Errors 0”当作音频成功证据。

按项目约定提交推送GitHub并生成独立Preview包；不部署ECS，不上传微信开发版本、提审或发布。
