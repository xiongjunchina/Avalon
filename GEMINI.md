# Avalon 项目指引

遵循本项目 [AGENTS.md](AGENTS.md) 的协作和发布约定。

涉及 UI 的设计、功能迭代、修复或审查（含经典/乱斗、网页/微信、电脑/手机），必须先读取共享 skill [avalon-ui](skills/avalon-ui/SKILL.md)，再按受影响的要求ID与实际渲染核验规范执行。不要仅凭自动测试通过宣称 UI 达标。

规范正文只有 `skills/avalon-ui/` 一份；`.agents/skills/avalon-ui` 和机器级入口引用同一目录，不维护另一套 Gemini 专用副本。新用户决定覆盖旧方案时同步更新该规范。
