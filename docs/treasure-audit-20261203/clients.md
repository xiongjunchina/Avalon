# 双模式法宝客户端专项审计

> 本报告记录本责任域的分阶段检查；最终合并统计、后续修复及部署边界以 [总报告](README.md) 为准。

2026-12-03，当前工作树。范围为网页 React 与微信 Canvas 的法宝入口、目标、命令、回执和后续流程；不涉及 ECS 修改、微信上传或发布。

## 已复现并修复

| 缺陷 | 失败证据 | 修复 | 证明边界 |
| --- | --- | --- | --- |
| 微信经典芭蕉扇无法指定吹飞对象，命令缺少 targetId，核心只能回退车队第一人 | 新跨层测试失败于找不到当前车队目标；旧命令只含 armed | 私密面板列出当前车队，命令携带所选 targetId，已蓄力后仍能取消 | 真实 main→PracticeSession 中用触摸选3号，投票后3号被替换，继续任务；不是微信真机 |
| 新一难尚在proposing时，芭蕉扇从上一难最后一轮提取目标，与当前草稿串用 | 新native与web回归先红：旧队p1–p4仍出现，当前draft p6–p10缺失 | 两端目标列表与命令校验统一使用真实core导出的getLiveMissionTeam，proposing取draft、其余取本难轮次 | 最终浏览器实际控件只列p6–p10，点击p10后真实core记录targetId=p10 |
| 乱斗禁选晚于本地预选时，仅人种袋被剔除，其他禁选仍可能随草稿发回 | 新native回归先红：imprisonedTargetId更新后旧选p2仍存在；同时覆盖乐观选人 | 网页渲染/提交、微信sync/draftEdit/gameAction统一剔除isPlayerBannedFromMission认定的禁选，保留合法选择及方向 | 如来/蜘蛛/狮子三类：原选p2,p3，禁p2后保留p3，再点p4，真实core接受p3,p4；微信函数及网页实际控件验证 |
| 网页人种袋选中目标后，该目标变为新队长，按钮仍可发动 | 实际 React 浏览器：按钮未禁用，发出 humanBag/p2；同时新 captain=p2 | 按钮与提交函数重新校验当前队长、目标和 available | 393与1280宽度，旧目标禁用且不再发命令 |
| 网页乱斗盘丝结茧等目标控制更新后，旧目标已被禁用但“发动绝技”仍可点 | 实际 IdentityDetails 浏览器：target=p2，captain变p2后仍发送 pansi_jiejian/p2 | 点击及disabled均以最新 targetOptions 的 disabled、visible、canCast、skillUsed 为准 | 393与1280宽度，旧目标被拒绝；对应通用目标验证覆盖所有主动技能 |
| 网页未使用的芭蕉扇在终局 available=false 仍显示可发动 | SSR 回归明确失败：arm-fan按钮没有disabled属性 | 遵守投影 available；新目标以当前车队为准；提交函数验证所有经典法宝条件 | SSR红绿；七项实际React操作通过；核心允许的既有蓄力取消仍按available处理 |
| 微信旧 savingHair.available=true 时显示的是文字而非按钮 | 新布局回归失败：kind=label | 兼容字段可用时生成按钮 | 仅旧服务端字段兼容；当前v7不提供该技能，不将此计为v7主动技能缺陷 |
| 并发双倍票在客户端只展示旧单一字段 | 核心本轮改为多用户，原客户端只有single字段 | 微信合并新旧字段、去重后列出所有加倍席位；网页每席显示双倍票徽章 | 定向行为断言（见新测试），不假称已在微信真机观察 |

新增业务错误 `TREASURE_UNAVAILABLE`、`INVALID_TREASURE_ACTION` 的明确中文提示，避免显示无法理解的通用失败。

## 经典控制覆盖

| 法宝 | 网页真实组件点击→真实core | 微信命令→真实core / 绘制 | 本轮补充交互 |
| --- | --- | --- | --- |
| 九环锡杖 tinStaff | 私密选择p12，结果red，使用次数落地 | 使用投影候选排除、自身排除，结果行可见 | 过期目标提交也校验 |
| 紫竹灵签 bambooLots | 使用成功、更替队长并回到proposing | 命令成功、私密回执含移交队长 | 不合法时main有错误反馈 |
| 人种袋 humanBag | 使用成功并保存第三难禁选 | 已有禁选后旧草稿回归由上一轮修复保留，本轮实际命令通过 | 目标转队长后的web过期选择修复 |
| 紧箍佛印 jinguSeal | 两败可使用，自证状态保存 | 命令成功、私人回执行可见 | 接收人未向公屏泄漏 |
| 芭蕉神扇 bananaFan | 选择p5并蓄力，targetId正确保存 | 选择指定车队成员，真实投票后换人继续任务 | main真实触摸与终局disabled |
| 同心铃 heartBell | 同车同伙选择、protect建议落地 | 真实core sender/recipient各自回执，旁观者无回执，不改missionVotes | 不满足目标/时机继续依投影禁用 |
| 旧照妖镜 guanyinMirror | v5专属窗口选目标，结果保存并回到mission | v5投影生成合法命令并继续mission | v7无旧技能入口，服从core |
| 旧救命毫毛 savingHair | 旧字段兼容界面，当前投影不开放v7 | 暴露available字段时按钮可达，命令存在 | 不宣称当前v7可发动 |

刺杀为独立基础能力，不依赖经典8–12法宝开关；乱斗30角色的本命技能属于模式内置能力，归一化后经典treasuresEnabled=false不等于乱斗法宝全部关闭。现有模式/建房/5–12练习测试覆盖此约束。

## 乱斗30角色控件矩阵

使用真实projectGame生成私密控制，微信gameAction或网页IdentityDetails选择合法目标、发送真实transition。固定actor/phase的函数与React状态仿真，**不等于30角色都在真机完整实战**。24项主动技能均有命令、core消费次数；六项基础/被动能力没有伪造的useSkill按钮，其被动效果由引擎审计负责。

| 角色 | skillId | 客户端发动链路 |
| --- | --- | --- |
| 孙悟空 | 核心/被动 | 无伪useSkill |
| 唐僧 | 核心/被动 | 无伪useSkill |
| 如来佛祖 | wuxingshan_zhang | 微信与网页通过 |
| 玉皇大帝 | tianzun_yuzhi | 微信与网页通过 |
| 王母娘娘 | jiuzhuan_xiantao | 微信与网页通过 |
| 太上老君 | jingang_zhuo | 微信与网页通过 |
| 菩提祖师 | daofa_dianhua | 微信与网页通过 |
| 观音菩萨 | jingping_ganlu | 微信与网页通过；另有真实main12人操作/回执 |
| 镇元大仙 | xiuli_qiankun | 微信与网页通过 |
| 二郎神 | 核心/被动 | 无伪useSkill |
| 哪吒 | santou_liubi | 微信与网页通过 |
| 李天王 | zhaoyao_baojing | 微信与网页通过 |
| 猪八戒 | daoda_yipa | 微信与网页通过 |
| 沙悟净 | xiangyao_baozhang | 微信与网页通过 |
| 白龙马 | longma_fuzhong | 微信与网页通过 |
| 红孩儿 | 独立刺杀能力 | 无伪useSkill |
| 六耳猕猴 | 核心/被动 | 无伪useSkill |
| 白骨精 | huapi_lijian | 微信与网页通过 |
| 蜘蛛精 | pansi_jiejian | 微信与网页通过；目标转队长禁用 |
| 玉兔精 | daoyao_mihun | 微信与网页通过 |
| 老鼠精 | 核心/被动 | 无伪useSkill |
| 牛魔王 | pingtian_handi | 微信与网页通过 |
| 铁扇公主 | bajiao_shenfeng | 微信与网页通过 |
| 黄眉老怪 | jiashe_leiyin | 微信与网页通过 |
| 金角大王 | zijin_hulu | 微信与网页通过 |
| 银角大王 | yishan_yading | 微信与网页通过 |
| 黄风怪 | sanmei_shenfeng | 微信与网页通过 |
| 百眼魔君 | huanghua_ducha | 微信与网页通过 |
| 青毛狮子怪 | dakou_tuntian | 微信与网页通过 |
| 金翅大鹏 | yuncheng_wanli | 微信与网页通过 |

## 测试命令及结果

最终核验截止2026-12-03 21:41北京时间，均在客户端最后一次生产源码改动之后；73项包含42项新矩阵，不把包含关系累加为独立用例数。

早期红绿记录：native最初33项31过2败（风扇目标缺失、旧毫毛label）；web终局风扇首次0过1败。最后新增旧轮队伍与乱斗禁选回归时，两份新测试共41项38过3败（native旧轮风扇、native禁选残留、web旧轮风扇），相应源码修复后41/41通过；再补网页禁选渲染断言，最终为42项。此前94项相关测试通过属于较早时点；新增过滤涉及的文件已在下列最终73项中重跑。

最终新增矩阵为38项native、4项web，合计42项，确切入口：

```bash
node --import tsx --test \
  apps/minigame/test/treasure-client-matrix.test.ts \
  apps/web/test/treasure-controls.test.ts
```

最终执行命令为下列73项加类型检查，输出73/73、0失败，随后TypeScript退出码0：

```bash
node --import tsx --test \
  apps/minigame/test/treasure-client-matrix.test.ts \
  apps/web/test/treasure-controls.test.ts \
  apps/minigame/test/brawl-game.test.ts \
  apps/minigame/test/game-screen.test.ts \
  apps/minigame/test/practice-flow.test.ts \
  apps/web/test/human-bag-draft.test.ts \
  && npx tsc --noEmit --pretty false
```

现有game-screen测试的proposing风扇fixture原先只有round.team，没有draft。改用真实本难队伍规则后此fixture不再代表合法发动条件；现已补上明确draft，原投影门控测试仍保持合法命令断言，并有单独新测试证明旧轮队伍不会回退使用。

受影响源文件与已跟踪测试的`git diff --check`退出码0。最终全局合并构建及核心/服务器审计由根代理记录；本报告只声明客户端层证据。

网页红阶段真实浏览器输出：classic/brawl的 `disabledWhenSelectedTargetBecameCaptain=false`，且commands各1；绿阶段两种宽度均为true且commands为空。浏览器运行时错误0。

## 实渲染证据与边界

- `client-controls.html`：真实React组件+真实本地core。`verify-client-controls.browser.js`重放目标过期场景。classic/brawl 393×844与1280×844截图已保存。
- 真实main试玩使用现有 `scripts/ui/build-real-practice-preview.mjs`，编译当前main，只复用既有dd58264包未变更的图片/字体；本地仿真wx，网络禁用。`verify-real-treasures.browser.js`完整经过mode→practice→settings→12人→切换视角→触摸选人/施法→真实core状态变化。最后一次生产源码修改后重新执行下列构建，再重放该脚本成功：

```bash
node scripts/ui/build-real-practice-preview.mjs \
  --package-dir=/Users/xjun/Gitrepo/Avalon/dist/phone-previews/ui-dd58264-IyrVc2/project
```

- 四张 `native-real-{fan-target,fan-effect,brawl-target,brawl-receipt}.png` 采用393×844、safeTop47/bottom34、胶囊矩形，素材加载失败0、运行时错误0。已查看fan目标选择、brawl回执画面。
- `verify-latest-controls.browser.js`补充真实网页组件+真实core：新难风扇选项与三个禁选替补提交均通过，运行时错误0。`web-fan-new-mission.png`已查看，目标/回执清楚。其GamePanel仅是组件容器，无完整App外层，截图`web-brawl-ban-reselection.png`仅保留作控件交互定位，不用来宣称正式整页布局达标。
- 这次为 **Canvas浏览器实渲染**、网页组件交互和本地core，不是开发者工具/微信真机、真实公网多人网络/ECS验收。
- R07/R17/R27/R30：反馈/操作/法宝私密交互已按上述场景核验；R18/R19模式规范有测试；R29公共与私密投影由现有回归及私密面板验证。其余未改变的UI要求不扩测。

## 补验：甘露从蓄力到最终原始牌回执

2026-12-03 21:46北京时间，仅补前述甘露尚未验证的任务结算动态结果，不重跑其余检查、不改生产源码。使用同一真实main/PracticeSession场景（393×844、seed2401、12人乱斗、1号观音菩萨“法宝专项试玩”），脚本为`verify-brawl-resolved.browser.js`。

实际经过：第1难对1号施放净瓶甘露→关闭私密面板→手动选入1号、2号、3号并提交→论道→开启表决→1号投准行，12人通过→出征阵容仍包含目标1号→1号选择并提交成功牌→其余试玩机器人出牌结算。第1难结果为成功、3张成功牌；试玩随后自动进入第2难论道，不把下一难未结算的最后round误当作第1难。选目标、选车队、发起表决与投准行经native-touch；任务牌选择/提交经真实main select处理函数，未绕过PracticeSession或替换core。

最终私密投影实际为：`guanyinGanluResult={targetSeat:1,targetNickname:'法宝专项试玩',success:true}`。再次打开同一观音法宝面板，已由“待随队结算”更新为“净瓶甘露 · 1号 法宝专项试玩 投出成功牌”、“本次出征中投出了【成功牌】”及“第1难…真实投出了【成功牌】”。`native-real-brawl-resolved.png`已保存并逐字查看，目标席位、昵称和成功牌在393宽画面内清楚可读；素材加载失败0、运行时错误0，对局继续到第2难。

本技能按现行契约只查原始任务牌；未提供目标角色真身或阵营，未把视角已知身份冒充法宝查验。此次证明一次完整任务动态回执，不能把一个成功牌场景表述为所有概率/所有任务牌组合真机验收。
