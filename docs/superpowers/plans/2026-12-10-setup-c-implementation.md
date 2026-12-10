# 建房页方案C Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans task-by-task. Checkboxes track completion.

**Goal:** 将用户选定的C方案落地网页与微信，紧凑配置与阵容页签切换且不丢草稿。

**Architecture:** 公共纯展示模型buildSetupRoster读取现有经典/乱斗注册表，不抽牌。网页局部组件/CSS与Canvas建房分支分别布局，复用现有设置/图鉴/专属房能力。页签不卸载有状态密码编辑，退出图鉴后恢复建房上下文。

**Tech Stack:** React/TypeScript/CSS，微信Canvas，现有Node测试及浏览器渲染，无新依赖。

**Spec:** docs/superpowers/specs/2026-12-10-setup-c-design.md（用户已直接授权按C实施）。

## Global Constraints

- 保留当前工作分支，逐文件提交，排除原备案资料删除及12-01未跟踪文件。不另建工作区或改动已有资料。
- 仅本次受影响功能必要验证，不跑全站/全模块回归；不创建正式/共享数据库资源。
- 48px核心动作、16px/700，辅助说明12px；暖象牙、赤金、深文字，选中深琥珀浅字。
- 本轮不合入main、不部署ECS、不上传微信包，真机未观察到则标待验收。

## Review Focus

- 设置切页签/去图鉴回来仍保留，人数或模式改变后阵容、可用规则保持一致。
- 密码输入未完成时关弹层或切页签不能使创建绕过既有4–8位校验。
- 专属房应用的整套设置及沿用密码仍正确，编辑中切房不能保留旧密码草稿。
- 乱斗5/8/9/11/12人数边界固定核心、待分配数量准确，不把经典role=loyal当乱斗真实身份。
- 320/393手机与1280电脑：两模式两个页签、弹层、长值和角色图均不越界，触屏hover不吞选中文字。

## Tasks

- [x] 公共模型：apps/web/src/setup-roster.ts，export buildSetupRoster(settings) => {blue:{camp,total,items},red:{camp,total,items},note,bonusNote?}; item={key,name,count,artPrefix?,role?,brawlRoleId?,pending?}。先写apps/web/test/setup-roster.test.ts并确认红，再实现并跑绿；覆盖5–12计数、11经典护法x3、9人核心边界、待分配和偏好说明。
- [x] 网页：main.tsx仅建房分支、独立Setup组件/作用域CSS、RoomAccess可选紧凑入口；先验证页签/草稿保留缺失，再实现并定向核验密码、专属房及角色详情返回。截图docs/setup-c-20261210/web。
- [x] 微信：main.ts、settingsScreen及Canvas建房专用分支；setupTab和独立setupAccess弹层，复用公共模型、真实main有状态测试先红后绿。截图docs/setup-c-20261210/mini。
- [x] 集成：一次typecheck/web生产构建与微信构建；仅受影响检查，手机320/393与电脑1280实际字体/图片渲染，记录高度与完整控件，不拿原型当运行截图。
- [x] 独立审查：只读review代码和实际截图，修正实际问题；更新R22与本skill基准及证据，提交推送工作分支，报告未部署/待真机。

最终记录：docs/setup-c-20261210/README.md；已完成代码/定向验证/双端实际渲染/独立审查及统一构建。提交推送由root统一执行，未部署ECS或上传微信，用户真机验收待完成。
