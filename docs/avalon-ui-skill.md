# Avalon UI skill 安装与使用

`avalon-ui` 用于 Avalon / Avalon_brawl 的网页与微信 UI 设计、迭代、修复和审查。规范正文只维护在仓库的 [skills/avalon-ui](../skills/avalon-ui/SKILL.md) 目录。Codex、Gemini CLI 与 Antigravity 共用这一目录，不另建 Gemini 专用副本。

## 规范与使用入口

| 文件 | 用途 |
| --- | --- |
| [SKILL.md](../skills/avalon-ui/SKILL.md) | 适用范围、当前设计选择、执行与交付约定。 |
| [references/requirements.md](../skills/avalon-ui/references/requirements.md) | R01–R40 当前有效要求；新用户决定覆盖旧方案时，在这里同步对应要求。 |
| [references/verification.md](../skills/avalon-ui/references/verification.md) | 实际渲染、测试、截图、平台区分和逐项结果表。 |
| [references/visual-baseline.md](../skills/avalon-ui/references/visual-baseline.md) | 用户已确认的配色、构图与美术来源；旧稿不能作为越界、拥挤等缺陷的免责依据。 |
| [AGENTS.md](../AGENTS.md)、[GEMINI.md](../GEMINI.md) | 项目协作与读取入口，不重复维护 UI 正文。 |

| 工具 | 本项目调用约定 | 建议提示 |
| --- | --- | --- |
| Codex | `$avalon-ui` | `请使用 $avalon-ui 修复本次UI问题；先列受影响R编号，再分别记录自动检查与真实画面证据。` |
| Antigravity | `/avalon-ui` | `请使用 /avalon-ui，读取本仓库共享skill及references，按本轮受影响要求执行。` |
| Gemini CLI | 明确要求使用 `avalon-ui` skill | `请调用 avalon-ui skill；先读取 SKILL.md、requirements.md、verification.md，再处理本次改动。` |

上表记录本项目的调用约定，不代表安装后一定出现同名菜单或本轮已完成真实客户端调用。客户端发现和加载方式以当前版本为准；Gemini CLI 的 skill 机制见 [官方技能文档](https://geminicli.com/docs/cli/skills/)，Antigravity 的 skill 机制见 [官方技能文档](https://antigravity.google/docs/skills)。

安装或修改入口后，先新建会话；客户端提供技能列表刷新/reload时，也可先刷新。长时间保持打开的旧会话可能仍保留先前技能目录或已读规范。确认工具能列出或读取 `avalon-ui`，并让它先复述当前要求编号及约束，再开始修改。仅看到符号链接或收到“会遵守”的回复，不能当成成功发现或完整读取的证明。

## 当前机器的入口

以下入口已检查为有效符号链接，均解析到 `/Users/xjun/Gitrepo/Avalon/skills/avalon-ui`：

| 入口 | 链接内容 | 迁移说明 |
| --- | --- | --- |
| 仓库 `.agents/skills/avalon-ui` | `../../skills/avalon-ui` | 相对链接；保持仓库结构即可随仓库迁移。 |
| `/Users/xjun/.agents/skills/avalon-ui` | `/Users/xjun/Gitrepo/Avalon/skills/avalon-ui` | 个人绝对路径，换电脑或移动仓库后重建。 |
| `/Users/xjun/.codex/skills/avalon-ui` | `/Users/xjun/Gitrepo/Avalon/skills/avalon-ui` | 同上。 |
| `/Users/xjun/.gemini/config/skills/avalon-ui` | `/Users/xjun/Gitrepo/Avalon/skills/avalon-ui` | 本机已建立的入口；路径存在本身不证明每个 Gemini/Antigravity 版本都会搜索它。 |

机器级入口负责把客户端引到共享目录。即使某个版本需要在其他发现目录导入，也应引用这份目录，并按对应官方指南核对当前客户端；不要再复制一套正文。

## 换电脑或移动仓库

先拉取仓库并确认 `skills/avalon-ui/SKILL.md` 存在。仓库的 `.agents/skills/avalon-ui` 应保留相对链接；个人绝对链接不随 Git 仓库安装，需要按新路径创建。

以下为 macOS/zsh 的首次安装示例，将 `AVALON_ROOT` 改为新机器的真实仓库路径。目标位置已存在文件或链接时，先查看它的内容和指向；不要用强制覆盖参数替换现有技能。

```sh
AVALON_ROOT="/your/path/to/Avalon"
if test -f "$AVALON_ROOT/skills/avalon-ui/SKILL.md"; then
  for skill_base in "$HOME/.agents/skills" "$HOME/.codex/skills" "$HOME/.gemini/config/skills"; do
    mkdir -p "$skill_base"
    skill_entry="$skill_base/avalon-ui"
    if test -e "$skill_entry" || test -L "$skill_entry"; then
      printf '已有入口，请先核对：%s\n' "$skill_entry"
    else
      ln -s "$AVALON_ROOT/skills/avalon-ui" "$skill_entry"
    fi
  done
else
  printf '没有找到共享skill，请检查AVALON_ROOT。\n'
fi
```

只有仓库入口缺失时，再补项目相对链接：

```sh
mkdir -p "$AVALON_ROOT/.agents/skills"
if test ! -e "$AVALON_ROOT/.agents/skills/avalon-ui" && test ! -L "$AVALON_ROOT/.agents/skills/avalon-ui"; then
  ln -s ../../skills/avalon-ui "$AVALON_ROOT/.agents/skills/avalon-ui"
fi
```

检查链接和正文可读，然后按当前客户端官方指南检查其技能发现结果，并新建会话或刷新技能目录：

```sh
ls -ld "$AVALON_ROOT/.agents/skills/avalon-ui"
ls -ld "$HOME/.agents/skills/avalon-ui" "$HOME/.codex/skills/avalon-ui" "$HOME/.gemini/config/skills/avalon-ui"
test -r "$HOME/.agents/skills/avalon-ui/SKILL.md"
test -r "$HOME/.codex/skills/avalon-ui/references/requirements.md"
test -r "$HOME/.gemini/config/skills/avalon-ui/references/verification.md"
```

共享链接之后的规范更新只改 `skills/avalon-ui/`。新用户选择优先于旧方案；同步修改相应条目、覆盖关系与日期，避免将互相冲突的新旧要求同时留作硬约束。

## 网页版 Gemini 普通聊天

普通网页聊天不能仅凭本地路径、`/avalon-ui` 文本或本机符号链接自动读取电脑上的 skill。要在网页版使用，应明确上传规范文件，或粘贴对应正文并说明它是本次任务依据。至少提供 `SKILL.md`、`references/requirements.md` 与 `references/verification.md`；涉及构图、美术时再附 `references/visual-baseline.md` 和所引用的参考图。

如果还有待审代码、实际截图或运行日志，也需要在该聊天中提供或使用已经授权且可访问的连接。仅提供仓库目录名不代表网页聊天已看到工作区。

## 本轮验证边界

本轮已核验规范结构、40项编号、相对引用、个人/项目符号链接，并进行独立代理情景检验。用户已明确选择“只完成安装，我之后手动调用”，因此本轮不执行 Gemini CLI 或 Antigravity 模型调用，后续由用户手动触发；不能将结构验证称为客户端调用成功。此前 `agy` CLI 因可能向外部模型发送私有skill、项目规则和工作区上下文而被自动审批 review 在执行前拒绝，模型没有启动。

安装可读、客户端调用成功、自动测试通过、产品真实画面达标、微信真机通过是分别需要证据的结论。详细整改与实渲染结果记录在 [本轮证据清单](ui-remediation-20261201.md)。
