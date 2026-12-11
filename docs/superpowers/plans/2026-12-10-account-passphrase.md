# Account Passphrase Implementation Plan

> 2026-12-11 资料清理说明：本文引用的取证产物已按确认清单从当前版本删除；历史验证结论保留，不代表本轮重新验收。原路径仅用于识别历史记录；后续应使用保留脚本在仓库外生成新证据。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 玩家自设8位起口令，管理员可按精确ID设临时口令，临时登录强制改私密口令。

**Architecture:** 复用当前凭据哈希和自动会话；持久化强改标记，在服务端认证层限制临时身份。网页、微信共享契约，分别实现自设和管理员重置表单。

**Tech Stack:** TypeScript, Fastify, PostgreSQL, React/Vite, WeChat Canvas.

**Spec:** `docs/superpowers/specs/2026-12-10-account-passphrase-design.md`

## Global Constraints

- 2026-12-10最新纠正：8–64位，必须同时含英文字母和数字，允许符号及非控制Unicode附加字符，空格原样保留、不静默trim；不保存新口令明文，不以公开ID恢复身份。既有口令登录兼容。
- 管理员重置只改目标凭据/会话/审计，不动历史、UUID、玩家号或房间归属。
- 有状态测试使用独立一次性数据库，runId+资源UUID与清理验证；不构建或启动本地游戏Docker/ngrok内测环境；自动化验证仅用独立一次性PostgreSQL数据库。
- 测试与渲染分开记录，只做受影响范围；当前分支提交推送，不碰原有备案图片改动。

## Review Focus

- 临时会话通过旧长key、微信登录、已发ticket、socket、handoff或直接HTTP绕过强改。
- 重置与并发登录/注册重试/自设口令竞争后，旧凭据或旧会话复活。
- 管理员过期的UUID/玩家号组合误重置他人；口令进入日志、响应或本地缓存。
- 刷新/切号/返回/试玩和旧客户端绕过UI门禁，或强改后仍停留旧身份。
- 手机短屏与Canvas掩码输入、错误提示遮住保存/退出按钮。

## Tasks

### 1. 服务端和契约

- [x] 写失败用例：口令策略、临时登录限制、精确管理员重置、自设后的凭据失效、按账号/IP冷却。
- [x] 新增用户状态及元数据审计迁移，兼容已有hash；User投影全部返回正确状态。
- [x] 实现两个写接口与新登录字段；锁用户再检查会话；撤销并发旧登录与socket。
- [x] 编写独立PG定向集成，覆盖完整管理员重置→临时登录→强改→私密登录及其他用户/历史不变；root统一运行。

### 2. 网页

- [x] 更新AccountRecovery、登录/entry与known-accounts，新增必须修改口令页，主应用优先门禁。
- [x] 管理后台用户操作新增精确重置表单及两次确认、成功/错误反馈；不回显最终私密值。
- [x] 运行定向组件/entry测试；在393/1280实际渲染自设、强改和管理员重置。

### 3. 微信

- [x] 更新player/account与恢复入口、masked input和缓存；在main路由最高优先处理强改。
- [x] 新增管理员精确用户重置与确认；保持正常自动登录、房间密码与玩法不变。
- [x] 定向模型/输入测试及Canvas实绘，明确真机待验，不上传包。

### 4. 集成、审查与交付

- [x] 阅读diff并独立审查服务端门禁与并发，解决实际缺陷；运行必要typecheck/build。
- [x] 新建独立一次性PG（本机仅数据库，不启动游戏内测环境），记录UUID清单、结果，先停测试应用再核对全库并清理实例/凭据。
- [x] 提交推送当前分支；空闲窗口备份并部署ECS，核对迁移、健康/资源与保护数据。
- [x] 说明后台入口和玩家流程，实际正式重置由用户在后台执行；同步本轮受影响UI要求与证据。

## 执行记录

后端16项、网页25项、微信14项主检查及相关兼容检查通过；独立PG最终15项通过（runId fea79f71460b，完整UUID清单30账号/6房/1局），应用退出后整库核对并清理。网页/Canvas393与1280画面已留证，生产构建通过。用户交还ECS终端后，功能提交32d3545已快进推送main并部署；015迁移、健康/公网资源、全表原有业务行及PG容器/挂载保护核验通过，自动更新timer已恢复。本轮未重置真实账号、未写生产测试数据；正式功能待用户验收。详情见`docs/passphrase-account-flow-20261210/ecs-release.md`。
