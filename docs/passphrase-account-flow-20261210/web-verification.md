# 网页口令与管理员临时重置验证

## 功能

- 个人中心的长密钥展示改成自行设置/修改账号口令，8–64位ASCII字母或数字，两次确认，不强制混合。换设备使用玩家ID加口令；房间号只定位房间。
- 新口令只用于本次HTTPS请求，不传入本机已知账号凭据缓存；设置成功清除该账号旧密钥。旧长密钥条目保留兼容至本人更新凭证。
- 临时口令登录后，主应用优先显示必须修改的独立页面，无关闭、进房或试玩入口。忽略旧roomId，暂停房间连接与好友请求；修改成功后用同一预期身份重新读取本人状态再恢复正常入口。
- 管理后台桌面/手机用户列表新增“重置口令”。弹窗明确昵称和玩家ID，由管理员输入并再次确认临时口令；提交携带目标UUID及expectedPlayerCode。成功后清除输入，不回显临时口令；玩家的新私密口令不向管理员展示。

## 必要检查

新增4项口令表单/缓存回归和2项登录口令回归；相关既有entry-session、known-account与lobby-entry检查19项，合计25项通过。已过且源码未变的既有检查未重复运行。全项目TypeScript检查与diff检查通过。

```bash
node --import tsx --test apps/web/test/passphrase-flow.test.ts apps/web/test/entry-session.test.ts apps/web/test/known-account-credentials.test.ts
node --import tsx --test apps/web/test/lobby-entry.test.ts
npx tsc --noEmit --pretty false
```

## 实际渲染与交互

`apps/web/test/passphrase-flow.browser.js` 使用当前完整main.tsx及真实CSS顺序、项目字体/图片，全部API通过独立浏览器context的合成响应拦截；只运行本机Vite资源服务，没有数据库或游戏后端，没有访问正式API。

393×844及1280×844分别验证个人自设、临时登录强改、管理员重置三种状态，均字体loaded、图片无失败、页面无异常、无横向溢出。实际填写和提交验证：两次不一致不发请求；临时口令相同会显示明确错误；待强改期间不恢复模拟roomId且不取好友数据；设新口令成功才退出门禁；管理员弱口令错误可读，成功后输入移除；本机存储无新口令明文。

修正了旧`.account.panel`透明背景及旧深色input高特异性选择器对新表单的覆盖；现均为暖象牙底、深色正文、48px/16px粗体核心操作。未改变其他页面的旧选择器。

| 要求 | 结果 | 证据 |
| --- | --- | --- |
| R04/R06 同类操作与字体一致 | 已实现并渲染核验 | 自设、强改、管理重置按钮共用48px/16px/700体系 |
| R07/R08/R09 可读性、容器与提示边界 | 已实现并渲染核验 | 393与1280错误/成功状态均浅底深字，警告参与自然布局，不覆盖提交 |
| R21/R36 账号入口清楚与紧凑 | 已实现并渲染核验 | 玩家ID、房间号与账号口令含义分离，保持个人中心原栏目 |

图片：`web-own-{393,1280}.png`、`web-forced-{393,1280}.png`、`web-forced-error-{393,1280}.png`、`web-admin-{393,1280}.png`、`web-admin-reset-{error,success}-{393,1280}.png`。机器结果见`web-render-results.json`。

该证据证明网页客户端交互和画面，不代替独立PostgreSQL的真实认证/撤销会话验证，也不代表微信真机已验收。Vite资源进程与本轮浏览器context已在验证后关闭。
