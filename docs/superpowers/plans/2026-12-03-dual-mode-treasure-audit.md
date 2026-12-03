# 双模式法宝全面排查与修复计划

> **For agentic workers:** 按独立责任域并行审查、先复现再修复，根代理统一核验、提交与推送。

**Goal:** 逐项验证合并后的经典法宝、乱斗30角色技能及组合效果，修复可复现缺陷，证明发动后对局仍可继续。

**Architecture:** 同时检查规则引擎、数据库事务与WebSocket、网页及微信客户端。由已公开的现行规则和版本化契约确定预期；记录现行v7与旧版兼容差异，不用单纯按钮可点击或测试数量代替效果证明。

**Tech Stack:** TypeScript、node:test、PostgreSQL、Fastify WebSocket、React、微信Canvas。

**Spec:** 用户2026-12-03本轮全面排查要求；`skills/avalon-ui/SKILL.md`及其references；当前角色注册表与公开图鉴。

## Global Constraints

- 用户本轮明确扩大至双模式全法宝与相关后续流程；账号、音频等无关模块不回归。
- 保留现有源码提交、用户未提交素材；仅选择本任务文件提交，推送当前分支。
- 数据库验证使用独立临时测试库、随机测试schema及测试用户；不修改ECS或真实对局，不启动对外内测站点。
- 未授权ECS部署、微信开发版本上传、提审或发布。
- UI要求按影响核对R07/R14/R17/R18/R19/R27/R29/R30/R35/R40；真实渲染、仿真和真机分别记录。

## Review Focus

1. 多技能叠加不能覆盖仍有效的技能；双倍票必须按所有生效玩家累计并在难数切换时清理。
2. 禁选、换队长、扩充队伍之后草稿及合法目标一致，仍能完成论道、投票与任务。
3. 私密法宝效果不能出现在他人快照；公开状态与私密回执各自准确。
4. 开关和模式切换必须由服务端校验，旧客户端动作不能绕过模式或现行版本限制。
5. 重复命令、断线重连、服务重启与版本冲突不能重复消耗或丢失已生效法宝。

## Task 1: 经典法宝效果矩阵

**Files:** `packages/game-core/src/index.ts`的经典分支；经典法宝测试。

- [x] 盘点现行6项法宝及旧镜、毫毛兼容分支，覆盖人数、开关、时机、目标、消费、效果、回执与后续阶段。
- [x] 对每项可复现缺陷先运行失败行为回归，再修最小实现；index乱斗计票段由Task 3处理。
- [x] 运行经典treasure/heart-bell/guardian相关检查并记录逐项证据。

## Task 2: 乱斗30角色及组合

**Files:** `packages/game-core/src/brawl-*.ts`及对应测试。

**Interface:** 导出`doubleVotePlayerIds(state: {doubleVoteUserIds?: string[]; doubleVoteUserId?: string}): string[]`，合并去重当前及旧字段。

- [x] 全30角色区分被动、主动及5–8人奖励技能，验证发动、结算、退款、回执和作用域。
- [x] 为双倍票叠加、发牌阶段能力、禁锢规则及发现的其他交互写失败回归，再修复。
- [x] 运行乱斗角色/奇劫/队伍容量相关测试并记录矩阵。

## Task 3: 契约、计票与持久化集成

**Files:** `packages/contracts/src/brawl.ts`、`packages/game-core/src/index.ts`乱斗计权/清理段、`apps/server/test/treasure-*.test.ts`及过时的法宝测试。

- [x] 新增可选`doubleVoteUserIds`，保留旧单字段数据兼容，计票和强制出征清理均消费同一组有效玩家。
- [x] 使用真实PostgreSQL、事务及WebSocket，验证发动持久化、重复命令幂等、拒绝回滚、私密快照及重连/重启恢复。
- [x] 用现行规则修正已过时测试的预期；旧版政策另作为显式旧状态兼容用例，不掩盖失败。

## Task 4: 双端真实操作与交付

**Files:** `apps/web/src`、`apps/minigame/src`及其法宝相关测试；审计报告。

- [x] 将可用动作、目标、命令与实际核心校验交叉检查，修复确认的客户端死锁、不可达入口和误提示。
- [x] 网页与Canvas按受影响状态实渲染；试玩经真实main/PracticeSession核验，不能以合成图冒充真机。
- [x] 最终运行受影响测试、类型检查和构建；独立审查后提交、推送，报告覆盖矩阵、失败修复和剩余边界。
