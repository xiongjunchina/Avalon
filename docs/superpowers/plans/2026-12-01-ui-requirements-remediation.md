# 网页与微信端 UI 整改 Implementation Plan

> For agentic workers: use superpowers:subagent-driven-development. 本轮设计与40项要求已由用户授权执行。

**Goal:** 修复审查发现的 UI 遗漏，在桌面与手机尺寸实际渲染核验，逐项记录结果并提交推送。

**Architecture:** 网页保留 React/Vite 与现有样式层；微信保留 Canvas 节点布局及绘制器。共享语义配色、角色数据与压缩美术。

**Tech Stack:** TypeScript, React, CSS, Canvas, Node test runner, Playwright。

**Spec:** ../specs/2026-12-01-ui-requirements-remediation-design.md

## Global Constraints

- 不更改游戏规则、账号或公开/私密数据边界；终局真实复盘继续保留。
- 当前 main 上工作，仅提交本次源码/测试/核验文档，不提交已有备案素材删除/新文件。
- 首屏全员与核心动作、无竖字/越框/按钮变形、暖象牙信息+五彩菜单是验收要求。
- 不部署或上传；临时浏览器预览不作为真机或 ECS 验收。

## Review Focus

- 320×568 与微信安全区下 12 人任务/投票/终局仍可操作。
- 长昵称、在线好友多动作、警告提示、三列统计和主菜单增减不导致挤压。
- 两模式、蓝红双方、主被动技能、历史数据缺失均有清晰显示。
- 不以清除内容、遮挡、保留错误断言或单元测试通过替代真实视觉核验。
- 小图首载可用，高清和字体加载不阻塞普通操作。

## Tasks

- [x] 1. 网页布局：围桌几何、首屏操作、五彩语义样式、入口/建房背景、等待与结果顺序、长文本保护。Owner web agent；files apps/web/src/{GamePanel,main,LobbyHome,PresetsPanel,GuidePanel}.tsx 及 CSS，相关 tests。
- [x] 2. 微信主界面：响应式首页、围桌/终局、紧凑任务与菜单、等待配置直展、模式标识、书法字体及语义配色。Owner native-game agent；files apps/minigame/src/ui/{web-layout,web-render}.ts，相关 tests；可新增小素材打包脚本但须与root协调。
- [x] 3. 微信文档与社交：私聊横排、好友行自适应、配置动作上移、头像分类、图鉴说明、复盘、复制提示计时。Owner native-forms agent；files apps/minigame/src/ui/{web-document-layout,web-brawl-guide}.ts、screens/guide.ts、main.ts、相关tests。
- [x] 4. 网页资料/反馈与资源：AccountPanel、BattleRound、BrawlPanel 的展开/去重/对比；微信assets/fonts按需，小图与字体许可。Owner root。
- [x] 5. 整合相关测试/typecheck/build与独立review；保留所有失败边界。
- [x] 6. 真实浏览器电脑/手机实渲染及交互，修正视觉发现，保存紧凑截图与40项证据表。
- [x] 7. 仅暂存本轮文件，commit/push当前分支，核对远端提交并逐项汇报。2026-12-01恢复认证后已将main推送至`6dac6d8`，本地/远端差异`0 0`。

## Review ledger

- Baseline: b70448e；已有备案素材变更保留。本轮开始前已完成只读历史与实现审查。

- 实渲染收尾：92个网页+174个Canvas浏览器样本；代表图人工审看，实图缺陷修正。微信开发者工具早一轮连接失败，后续新CUA会话已连接并仅运行当前包首页；其余开发者工具状态、手机预览、真机、真实后台施法/保存与剪贴板计时等仍待核，详见 docs/ui-remediation-20261201.md。
- 共享skill：唯一正文、Codex/Gemini入口及4个链接已验证；按用户选择只安装，Gemini模型调用不执行。

- 恢复前提交状态：实现已提交为main/`2e12cf9`，结果文档提交为`6dac6d8`。当时HTTPS推送失败、CLI令牌失效、SSH未授权，已请用户本机重新登录；这是恢复前的失败记录，未强制覆盖远端或动备案素材既有变更。
- 2026-12-01认证恢复后：用户恢复`gh`认证，实际执行`git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin main`成功，`b70448e..6dac6d8 main -> main`；核对`git rev-list --left-right --count main...origin/main`为`0 0`，任务7完成。本次新增事实由根代理最终提交并推送。
- 2026-12-01开发者工具复核：新CUA会话已连接，原工程为旧`dist/releases/minigame-1.0.2-mhZbxc/project`，随后UI Import当前`dist/minigame`，同一AppID且未开启CloudBase。新工程首页实际运行，DevTools `2.02.2609240`、基础库`3.18.2`，控制台0 error与1条Harmony平台提示。只核首页，不将此前Canvas其他状态改记开发者工具通过；手机预览码随后已生成，真机待用户扫描；未执行开发版本上传或提审，未部署ECS或启动Docker/ngrok。

- 手机预览：当前工程Preview日志上传完成7371ms，代码包总量9262KB，二维码显示12月1日16:49到期。仅临时预览，不是开发版本上传/提审/发布；已请用户扫码反馈设备与进入结果。
