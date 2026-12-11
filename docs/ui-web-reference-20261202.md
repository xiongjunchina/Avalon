# 按用户认可的网页版校正布局与羽化

> 2026-12-11 资料清理说明：本文引用的取证产物已按确认清单从当前版本删除；历史验证结论保留，不代表本轮重新验收。原路径仅用于识别历史记录；后续应使用保留脚本在仓库外生成新证据。

用户明确确认保留B透视桌，按其提供的原网页截图调整比例、布局与羽化；C独立按钮继续使用。本轮承接源码f12b1c4，修正上一轮桌面偏小、融入不足；旧轮次的截图与包不能代表本轮。

| 要求 | 当前状态与结果 | 当前实图 |
| --- | --- | --- |
| R01/R13：以原网页构图为基准 | 已实现并浏览器渲染核验。横向围桌与B自然比例保留；按实体桌轮廓留空，透明角不再迫使整张图过度缩小。12人当前样本桌实体占环宽约55%–60%，短屏/终局优先头像和首屏操作，不硬凑比率。 | 网页手机（原路径：`docs/ui-web-reference-20261202/web-live-393.webp`）、网页电脑（原路径：`docs/ui-web-reference-20261202/web-desktop-1440.webp`）、Canvas电脑（原路径：`docs/ui-web-reference-20261202/canvas-desktop-1280.webp`） |
| R05：桌沿羽化、云层融合 | 已实现并浏览器渲染核验。去掉黑色投影，保留远端杯盘，用偏上椭圆遮罩柔化近端桌沿；底部透明暖雾四周归零，无矩形截边。DOM和Canvas遮罩中心/半径/停点相同；Canvas离屏处理一次并缓存。 | Canvas手机（原路径：`docs/ui-web-reference-20261202/canvas-live-393.webp`）、网页任务（原路径：`docs/ui-web-reference-20261202/web-task-320.webp`） |
| R08/R09/R11/R13：玩家顺序与桌外留白 | 已实现并浏览器渲染核验。1号顶部顺时针连续，全员完整卡盒与高不透明度桌面凸包之间留空，头像档不因放桌而缩小。提名、任务、警告、投票弹窗及终局按首屏预算检查，超长昵称和短屏少量长角色名仍按前轮边界单行省略。 | 终局（原路径：`docs/ui-web-reference-20261202/web-result-393.webp`）、430任务（原路径：`docs/ui-web-reference-20261202/canvas-task-430.webp`） |
| R03/R04/R10/R15：C独立按钮 | 已实现并浏览器渲染核验。保留语义色、各自细金边，底层无重复框；微信两上下文动作也改为均分一行，按钮动作/禁用保持。 | 320论道（原路径：`docs/ui-web-reference-20261202/canvas-discussion-320.webp`）、393点将（原路径：`docs/ui-web-reference-20261202/canvas-live-393.webp`） |
| R40：资源及真实来源 | 已实现，真机待核验。运行图片没有新增或重编码，仍为网页79,808B WebP、微信55,192B PNG。只新增当前源图轮廓元数据；`generate-table-footprint.py --check`证明源hash和逐像素alpha生成结果一致。场景缓存限128项；首次搜索与缓存重绘的本机成本已审查，不宣称为真机性能结论。 | 检查摘要（原路径：`docs/ui-web-reference-20261202/checks.json`） |

比例口径为“源图alpha≥192凸包水平宽／座位环水平轴”，不是PNG外矩形，也不是羽化后每个屏幕像素的亮度测量。形状用凸包做保守碰撞，最终仍按实图审看；透明角与雾层允许落入玩家卡矩形，但实体桌面不允许。

验证：小游戏425/425、网页相关15/15、上下文按钮末轮相关17/17通过；TypeScript/网页构建通过，保留原有Vite大chunk提示。两模式、默认6人及12人、六个视口的Canvas真实main→PracticeSession共70阶段样本，另14初始身份阶段；均无实体桌/卡碰撞、玩家互盖、席号乱序、坏图、竖字和菜单越界。末轮按钮补16幅手机点将/论道实渲染。网页36样本覆盖两模式、六尺寸、点将/任务/终局，检查同上。自动批量检查不等于每张都已人工验收，人工代表图见表。

当前证据来自本地真实Canvas/React浏览器渲染，未替代微信真机验收。代码提交`010f12e3d86d61d0b8e7438b11333adb104cff8d`已推送`origin/main`；ECS部署、正式微信Upload及提审未执行。

## 微信预览交接

- 独立候选工程：`dist/phone-previews/ui-010f12e-KyP8AV/project`，工程名`AvalonUI_010f12e`，只用于临时预览。
- 源码提交：`010f12e3d86d61d0b8e7438b11333adb104cff8d`。bundle SHA-256：`d1d5fdd2cd29c45abf762a2ffa0990c07a6023dc15f976e36d8ac67b73a17074`。
- 主包4,035,819B；总包8,839,934B，含既有按需原画/字体分包。表图仍为55,192B的480×320透明PNG。
- 开发者工具导入表单已确认最新目录、工程名及现有AppID；导入被拒，界面返回`Login user is not the developer of the Mini Program`。没有更换AppID、启用测试账号或生成新二维码。
- 导入尝试后再次核对bundle与全部33项手机素材，指纹一致。原始清单及核对记录位于候选工程上级的`preview-manifest.json`和`after-devtools.json`。
- 原生运行效果、预览二维码及微信手机验收均为待完成，不能沿用旧二维码或将浏览器渲染称为真机通过。

### 2026-12-02 上午：AppID不一致的新证据

当前开发者工具登录名为熊军。展开`Available AppID`后，同名正式小游戏“嘻游.谁是真悟空”对应`wx85ca3e7b46062c4e`，另有一个明确标记的测试号；原预览包的`wxdb4e422c14adab3f`不在该可用列表中。选中同名正式小游戏后，导入表单的权限错误消失，但尚未创建或预览该工程。这推翻了“应先让用户换账号”这一未经充分核实的处理顺序；已确认的是当前可用同名小游戏与旧包AppID不一致，最终备案/上线对象仍待用户确认。

仓库默认配置及历史发布清单均沿用旧AppID，未查到新AppID的受控配置。`apps/server/src/app.ts`的小游戏登录、原生语音及微信内容安全读取服务端`WECHAT_MINIGAME_APP_ID`和配套私密配置；`deploy/compose.portal.yaml`和内容安全安装脚本也有旧AppID默认值或校验。因此不能仅在导入框换AppID就宣称登录已修复。尚未读取或修改线上私密配置，未更换仓库AppID，旧候选包和历史清单保留。下一步须先确认本次备案的正确AppID，再核对客户端和服务端配套配置。

### 2026-12-02：临时预览推进结果

用户授权继续解决测试问题。已说明AppID是微信账号真实标识，Preview会将临时测试包发送到微信；它与工具栏的正式Upload、版本提审及发布分别记录。本轮仅为独立预览指定当前账号可用的同名小游戏AppID，未修改仓库生产默认值或ECS运行配置。

| 项目 | 结果 |
| --- | --- |
| 候选工程 | `dist/phone-previews/ui-996d959-nG8GWT/project`，工程名`AvalonUI_996d959` |
| 源码版本 | `996d959537121a18315b25517571ff706dc96c18`，与上一UI候选包的bundle完全一致 |
| 构建参数 | 仅本次进程指定`WECHAT_MINIGAME_APP_ID=wx85ca3e7b46062c4e`；源码默认AppID仍是`wxdb4e422c14adab3f` |
| bundle SHA-256 | `d1d5fdd2cd29c45abf762a2ffa0990c07a6023dc15f976e36d8ac67b73a17074` |
| 资源检查 | 主包4,035,819B，总包8,839,934B；导入后bundle和全部33项手机素材校验一致，无重新压图或UI源码改动 |
| 原生导入和启动 | 已成功，工程URL、工程名和AppID一致；原生Canvas已显示人物首页及域名错误提示。对局点击未取得阶段切换证据，不记作原生玩法通过或完整首页视觉验收 |
| 临时Preview | 点击的是工具栏`Preview`；观察到二维码及`Upload Code Done`，属于此次预览包传输。界面代码包8698KB，二维码显示12月2日11:25过期 |
| 联网阻断 | 控制台明确报告`https://game.ccnepower.com`不在此账号的request合法域名列表，列表仅见腾讯云默认域名。保留`urlCheck:true`，未关闭校验绕过 |
| 线上状态 | 公开health返回服务正常、内容安全开启，但不暴露AppID；无法据此判断ECS配套AppID是否一致。ECS Workbench会话已过期，未读取或更改线上私密配置 |
| 发布状态 | 正式Upload、提审、发布均未执行；微信真机验收待完成 |

微信公众平台登录页和ECS恢复登录入口已打开，均需用户恢复登录，才能继续核对合法域名与服务端配套配置。后续需验证新的微信登录，不能将本地离线试玩、旧session刷新或二维码生成成功等同于联机登录成功。候选包原始清单与导入后核验记录见该候选目录的`preview-manifest.json`及`after-devtools.json`。

### 2026-12-02 中午：域名通过，登录凭据阻断已定位

- 用户手动完成服务器域名配置后，已在原生开发者工具重新载入同一工程。request域名拦截不再出现，真实`POST /avalon/api/sessions/minigame`已到达ECS并返回401；页面显示登录凭证失效提示。当前不能记作登录或联机测试通过。
- 已通过恢复的ECS Workbench只读核查当前`avalon-ecs-server-1`，容器ID`14419831c9f3`、Compose项目`avalon-ecs`、服务`server`。实际Compose文件为`/opt/avalon/deploy/compose.yaml`和`compose.portal.yaml`，私有环境文件为`/opt/avalon/deploy/.env.ecs`。
- 运行容器和实际环境文件均为`wxdb4e422c14adab3f`，密钥已设置；微信原生语音与内容安全开关为true。只输出这些指定字段，没有输出密钥、全量环境或令牌。
- 在容器内将现有密钥与当前测试AppID`wx85ca3e7b46062c4e`配对调用微信`stable_token`，HTTP200，`credentialsAccepted:false`，微信错误码`40125`。响应只保留布尔结果和数字错误码；没有输出Secret、access_token或完整微信响应。现有密钥不能据此用于85账号，尚未更改运行配置或重启服务。
- 已在ECS安装`/root/avalon-preview-secret-20261202.py`，SHA-256为`9b1f20205145bc2bd8961757e5e082f42731a949bd5e4670411e1a03ccc3c340`。该工具只供用户本人在TTY隐藏输入85账号的配套AppSecret：验证成功后暂存于Git目录外`/root/.config/avalon/wechat-preview-credentials.json`，权限0600；不自动覆盖既有候选、不修改生产环境文件、不重启服务。没有录入实际新密钥。
- 输入工具已做离线mock核验：拒绝无保护TTY、校验拒绝/网络异常/无效响应均不写入、输出不含测试Secret/token、环境代理禁用、302/307/308跳转拒绝、成功文件0600、既有候选不覆盖及临时文件清理。实际网络目标固定为微信API，保持TLS证书校验。
- 已再次点击`Preview`生成新临时二维码，开发者工具显示12月2日12:45过期。正式Upload、提审和发布均未执行。扫码登录仍需先补齐配套凭据，不能以二维码生成成功代替登录验收。

下一步为用户在ECS隐藏输入提示中提交正确AppSecret，工具验证并暂存后，再核对运行中对局情况、备份并校正该项目的私有配置，在合适时点应用配置，随后使用新微信登录进行扫码和房间连接验证。旧私有配置和运行服务当前保留。


### 2026-12-02 下午：ECS 配套凭据已应用，原生登录及双模式开房验证

- 用户在 ECS 隐藏输入工具中第二次输入的凭据已被微信接受并以0600暂存；随后重复运行显示`CANDIDATE_ALREADY_EXISTS`属于防覆盖保护。没有从用户截图、日志或工具输出提取Secret。
- 应用前在共用更新锁内重新检查：进行中对局0、在线连接0。私有环境文件先备份到Git目录外0600文件，再仅替换`WECHAT_MINIGAME_APP_ID`、`WECHAT_MINIGAME_APP_SECRET`。当前测试账号为`wx85ca3e7b46062c4e`。
- 使用原镜像`avalon-server:eb8e957`、原`APP_BASE_PATH`及同一Compose项目，仅重建server；未构建/拉取镜像。预检和应用后均比较完整环境，仅上述两键变化；镜像tag与运行不可变ID一致。应用成功容器`acee68f2afeb`，镜像ID未变，内部和公开HTTPS health均正常。本机独立访问公开health也返回`status:ok`、内容安全开启。
- 运行容器内对固定微信`stable_token`端点使用POST、TLS验证、拒绝重定向，仅输出脱敏结果：HTTP200、`credentialsAccepted:true`、`errcode:0`。旧40125凭据阻断已消除；未输出access_token、Secret或全量私密配置。
- 原生开发者工具重新载入`AvalonUI_996d959`后显示微信账号昵称。经典模式创建测试房`452337`，服务端只读核验`waiting / members:1 / connected:1`。随后退出本地会话、完整Reload，再成功创建乱斗房`387780`，服务端核验`brawl:true / waiting / members:1 / connected:1`。这些是开发者工具原生联网证据，不能扩大为手机扫码、多人完整对局或语音验收。
- 顺带发现旧包退出登录`DELETE /api/sessions`返回400。本地finally仍清会话，因此后续完整Reload会执行新的`wx.login`和`POST /sessions/minigame`，不是旧token refresh。最小客户端修复为退出请求显式发送JSON空对象；未改共享传输层及其他接口。
- 该修复的真实Fastify解析回归先失败、再通过，覆盖空JSON400、成功撤销及失败仍清本地会话。小游戏API和服务端微信会话相关测试12/12，类型检查、diff空白检查通过。原生新包退出复测与新二维码待继续完成。
- 进行最终截图时Mac锁屏，已请求用户手动解锁。新Preview候选包准备、原生复测、临时二维码生成分别记录；正式Upload、版本提审及发布均未执行。


### 2026-12-02 14:22：修复版已生成新 Preview 二维码

- 用户解锁Mac后，已从独立目录`dist/phone-previews/ui-6efa79c-i1YxhL/project`导入`AvalonUI_6efa79c`。原生工程URL显示此目录和AppID`wx85ca3e7b46062c4e`。导入后再次编译，新工程已恢复已有乱斗房会话；这只证明本次观察到的启动/会话恢复，不记作新版退出登录完成原生复测。
- 并行只读核验153/153项文件字节与SHA-256匹配；bundle为`8bf52591e486d2018402ec7ccc2ea2987b130d65714c52b010bc384498920140`，33项美术素材相对上一候选不变，域名校验保持开启，API地址为ECS公开HTTPS路径。
- 用户要求提高效率，仅检查改动直接影响范围，不重复测试无关能力，交付后自行验收。本轮据此停止追加双模式开房及全UI回归；退出登录修复保留上一轮相关12项测试和类型检查证据，原生退出与手机扫码结果由用户验收，不宣称已通过。
- 点击的是工具栏`Preview`。开发者工具显示`Upload Code Done`和`Code Package 8692 KB`，这是此次临时预览传输；二维码显示2026-12-02 14:42过期。正式工具栏`Upload`、版本提审、发布均未执行。
- 本地扫码图：`output/wechat-login-20261202/preview-6efa79c-qr.png`，完整原生截图同目录`preview-6efa79c-full.png`；这些临时图不加入Git。小游戏源码仍对应已推送`6efa79c`。
