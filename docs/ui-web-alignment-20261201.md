# 微信 UI 向网页深度对齐：2026-12-01 第二轮

本记录取代上一轮“几何不越界即可视为视觉通过”的判断。依据用户六张真机截图，重做共享字体、阅读层级、主次操作、顶部避让及同心同比围桌。状态为已实现并经浏览器实渲染核验，最终微信真机效果仍待验收。

## 逐项整改

| 用户反馈 / 要求 | 整改结果 | 实际证据 |
| --- | --- | --- |
| 首页标题、副标题与头发近色（R07/R20） | 深朱砂标题、深色副标题配细纸白描边；乱斗下方宣传句也补相同处理，无整块深红背景 | [经典首页](ui-web-alignment-20261201/aligned-classic-home-393x844.png)、[乱斗首页](ui-web-alignment-20261201/aligned-brawl-home-393x844.png) |
| 字体风格与网页不一致（R06） | 实际加载网页 ZCOOL XiaoWei、Noto Sans SC 字族；不再把 display 错指向 Ma Shan Zheng。书法用于标题，正文/昵称保持可读常规字体 | 56个逐页记录包含实际 FontFace 加载结果；新字体分包失败可回退及重试 |
| 建房排版、图标、提示杂乱（R02/R08/R10/R22） | 模式和房型正确图标；14px标题/11px说明独立排；人数40–44px；青蓝创建主按钮与短文字试玩；完整语音说明和房规后置。试玩短字局部浅底，避免落在深色原画上 | [建房](ui-web-alignment-20261201/aligned-brawl-setup-393x844.png)、[320px建房](ui-web-alignment-20261201/aligned-brawl-setup-320x568.png) |
| 等待页昵称/状态与占位混乱（R08/R23/R24） | 12人四列三排，42px头像，昵称12px单行、状态11px独立；仅房主徽章，其他成员管理移到房间工具，保留功能；五难配置直接展示 | [等待](ui-web-alignment-20261201/aligned-brawl-waiting-393x844.png) |
| 规则页全是大块卡片（R02/R04/R26） | 乱斗改一个阅读纸面，章节/细线/正文层级；完整保留胜负、私密信息、流局、奇劫、军令状及所有30角色。选中页签有实底；滚动时标题和正文裁切稳定 | [规则](ui-web-alignment-20261201/aligned-brawl-rules-393x844.png)、[滚动](ui-web-alignment-20261201/aligned-brawl-rules-scrolled-393x844.png) |
| 房间工具全是同等大金按钮（R02/R04/R09） | 自己状态为说明；准备/开始为主按钮；房间管理、邀请沟通、成员、离开分组；其他为次按钮；最后单个按钮使用整行，避免孤字 | [工具](ui-web-alignment-20261201/aligned-brawl-tools-393x844.png) |
| 桌面横扁、座位纵长（R13） | 网页和Canvas共享 fitRoundTableScene：同一中心、960:570长短轴比、相同方向，仙桌是轨迹的统一缩放；不再以剩余屏高独立拉长环。自然场景后紧跟操作，余下位置给任务进度 | [微信Canvas](ui-web-alignment-20261201/aligned-brawl-game-393x844.png)、[电脑Canvas](ui-web-alignment-20261201/aligned-brawl-game-1280x800.png) |
| 全局顶部大空白（R12/R21） | 将状态栏与胶囊矩形分开：左侧按钮与胶囊同行，正文在下方；返回可见32px但命中区至少44px。无完整胶囊信息时保留保守安全回退；电脑导航与720px内容居中 | 320/393/430/1280实际节点无胶囊交叠；[电脑规则](ui-web-alignment-20261201/aligned-brawl-rules-1280x800.png) |
| 短屏、长ID与终局（R08–R11/R31） | 姓名保持横排，超长时省略，席号保留。12人主场景和操作可见；投票弹窗、蓝方失败警告不会覆盖提交。320终局保留11px姓名、10px角色和24px头像外圈，393以上不随之缩小 | [320终局](ui-web-alignment-20261201/real-brawl-12p-finished-320x568.png)、[投票](ui-web-alignment-20261201/real-brawl-12p-team_vote-393x844.png)、[警告](ui-web-alignment-20261201/real-brawl-12p-mission-393x844-warning.png) |
| 后续迭代仍需遵循（R40） | 已同步共享 avalon-ui skill：网页真实字体与层级、同心同比、胶囊同行、六页面逐图对照。Codex/Antigravity/Gemini既有安装入口不变 | skills/avalon-ui/references/requirements.md 与 verification.md |

## 本轮验证及边界

- `npm run test:minigame`：417/417；相关网页几何测试6/6；`npm run build`通过（含TypeScript）。网页既有大chunk提示仍在，不是新增高清资源。
- Canvas生产main真实试玩100状态：经典/乱斗、5/6/8/10/12人、320×568、393×650、393×844、430×932、1280×800、1440×900；提名、论道、投票、任务、终局。80为桌面场景、20为真实自动投票弹窗。检查未见越界、竖排、玩家重叠、坏图或JS错误；选择投票/提交、蓝方失败警告后成功提交均有交互记录。见 [100状态摘要](ui-web-alignment-20261201/practice-summary.json)。
- 六类页面加规则滚动，双模式×四尺寸=56幅Canvas实渲染。逐页数据：[320](ui-web-alignment-20261201/aligned-320x568.json)、[393](ui-web-alignment-20261201/aligned-393x844.json)、[430](ui-web-alignment-20261201/aligned-430x932.json)、[1280](ui-web-alignment-20261201/aligned-1280x800.json)。无胶囊碰撞、横向越界、竖字或素材失败。保存的JSON保留 `visualReview: pending` 自动标签；人工实际审看的代表截图及发现后修正内容以本表为准，不能将批量检查解释成每一幅都人工验收。
- 网页12人经典/乱斗对局与终局，320/393/1280共12幅实渲染检查并审看代表画面，未见玩家碰撞、短字换行、坏图，名单与对应主要操作首屏可见。微信六类页面对照使用真实网页组件/CSS及实际字体；乱斗建房角色预览仍为蓝红两组说明，未逐像素复制网页角色chips。
- 等待房使用真实main→lobbyScreen和真实PracticeSession头像生成的本地等待数据，工具由实际“设置”按钮打开；未联入生产ECS房间。在线多人同步及微信原生语音不由本轮UI验证证明。
- 背景/人物/30头像素材没有增加像素或高清下载。新增实际display/粗体加载使用已有web-fonts分包，同时去掉未使用的500/600字重产物及许可证副本，保持原主包4MiB、总包9MiB限制；最终包字节与指纹在新独立预览记录中追加。
- 本轮没有部署ECS、上传开发版本、提审或发布。开发者工具预览和微信真机结果单列，不把Canvas浏览器画面当作真机已验收。

## 新预览

源码首批提交为 b63b522；随后开发者工具实测发现 safeArea.top=47、胶囊top=44，旧校验错误要求胶囊必须完全在安全区下方，因此仍走top91回退。已新增先红后绿回归并接受完整有效矩形，左侧按钮仍以safeArea.top约束，正文避开胶囊。追加10项头部/缓存回归和14页真实参数Canvas检查通过；这次运行时发现不能由之前的合成矩形检查替代。最终独立预览工程与指纹继续补记。
