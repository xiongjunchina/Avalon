# 微信小游戏双模式 Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development for disjoint modules and root integration. Track completed tasks and review evidence here.

**Goal:** 微信小游戏经典与仙魔大乱斗均有完整可用的入口、操作和本地练习流程。

**Architecture:** 共享服务端协议、规则引擎与投影控制态；扩展现有 Canvas model/layout/document。独立模块并行修改，集成后统一检查，不重复实现规则。

**Tech Stack:** TypeScript, Canvas, node:test, esbuild.

**Spec:** `docs/superpowers/specs/2026-12-01-minigame-brawl-parity-design.md`

## Global Constraints

- 保留经典模式、当前网页版已改版的明亮 UI 主题和压缩资源预算。
- 技能使用 `skillControl` 的权威合法目标与可用性；公开模型剥离 `self` 和 `selfBrawl`。
- 仅本地代码与离线验证；不启动 Docker/ngrok、不部署 ECS、不上传或提交微信审核。
- 仅提交本任务文件，保留已有备案素材删除与新文件。
- 用户已授权继续实现；按 AGENTS.md 在当前分支完成提交和推送。

## Review Focus

- 状态刷新和切视角后，不沿用旧技能目标或泄露上一玩家的私密信息。
- 11 人末难、额外席位、禁入和无私队长均可选择合法队伍。
- 军令状待查验、被动技能、不可用技能有准确提示，不伪造可点击操作。
- 有限画布和滚动状态下，所有新增操作可见可点击，背景不渲染私密数据。
- 结束后的角色/复盘、奇劫隐藏败数与强制发车和实际引擎一致。

## Tasks

- [x] 1. 模式、配置、路由与练习：先增加入口/完整练习回归测试并确认失败，再补齐 `main.ts`、`screens/entry.ts`、`settings.ts`、`practice.ts`。动作 ID 使用 `gameMode:classic` / `gameMode:brawl`；练习视角提供真实乱斗角色名称与图。
- [x] 2. 私密乱斗身份、技能、军令状和命令：在 `screens/game.ts` 及独立乱斗 helper、`ui/web-document.ts` / `web-document-layout.ts` 接入权威状态，增加权限、目标、隐私及布局测试后实现。`GameUiState.stakeWager?: boolean`；公开目标选择由 `gameTeamSize(game)` 与 `canSelectGamePlayer(game,userId,targetId)` 共用。
- [x] 3. 公开桌面、设置布局、资源、图鉴和复盘：集成前两项的模型，在 `ui/web-layout.ts` / 必要资源及说明模块补齐；图鉴支持 `guideScreen(..., brawlMode=false)`。增加真实绘制/布局和构建资源检查。
- [x] 4. 独立审查与验证：小游戏全套、关联引擎测试、typecheck、离线 build/package 预算；复核差异，修正审查发现，更新验收文档；仅提交相关文件并推送，GitHub 回执在聊天中报告。

## Evidence / Progress

- 基线：`npm run test:minigame`，315/315 通过；日志 `/private/tmp/avalon-minigame-baseline.log`。
- 工作区已有备案素材变更，不纳入代码提交。用户要求当前分支交付，沿用工作目录并以明确文件所有权隔离并行修改。
- 已复现练习卡点：11 人乱斗第 5 难人数、无私队长、增加席位。
- 用户纠正 Canvas 残留旧暗红皮肤，已追加明亮主题对齐任务；保留现有业务布局，新增真实 Canvas 颜色与对比度测试。
- 独立初审发现并修复锁阵后扩容、禁入容量、军令状换出队长、后台任务选择残留、已排除刺杀误选、大鹏刺杀阶段施法及九人阵营计数。进一步补齐舍己为公换队长后的容量护栏。
