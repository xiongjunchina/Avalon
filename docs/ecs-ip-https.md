# ECS 公网 IP HTTPS 入口

适用于已在 ECS 成功运行的 `avalon-ecs` 实例，切换入口至 `https://47.112.7.117`。不启动本地 Docker/ngrok，不改变 DNS。

阿里云说明：内地服务器上，通过 IP 访问的网站同样受备案要求约束；定向分享本身不等于获得豁免。技术配置不保证云平台不会拦截，具体开放条件应向备案接入方确认：
https://www.alibabacloud.com/help/en/icp-filing/basic-icp-service/product-overview/icp-filing-requirements-for-a-regular-website

## 入口配置

安全组需允许 TCP 80、443。已有 Caddy 镜像需为 2.10.2 或以上，本项目固定的部署版本为 2.11.4。使用独立 override，保留原数据库、数据库密码、镜像标签与证书卷，无需重新构建应用。

在 ECS 终端执行，先备份现有配置。此备份只创建一次；不打印数据库密码：

```bash
cd /opt/avalon && bash /root/update-avalon.sh --source-only || exit 1
if [ ! -f deploy/.env.ecs.before-ip ]; then cp -p deploy/.env.ecs deploy/.env.ecs.before-ip; fi
sed -i \
  -e 's|^APP_ORIGIN=.*|APP_ORIGIN=https://47.112.7.117|' \
  -e 's|^GATEWAY_PORT=.*|GATEWAY_PORT=443|' \
  -e 's|^COOKIE_SECURE=.*|COOKIE_SECURE=true|' \
  -e '/^PUBLIC_IP=/d' deploy/.env.ecs
printf '\nPUBLIC_IP=47.112.7.117\n' >> deploy/.env.ecs
chmod 600 deploy/.env.ecs
```

核对网关版本并切换服务：

```bash
docker compose --env-file deploy/.env.ecs -f deploy/compose.yaml exec -T gateway caddy version
docker compose --env-file deploy/.env.ecs -f deploy/compose.yaml -f deploy/compose.ip.example.yaml up -d --wait --wait-timeout 180
docker compose --env-file deploy/.env.ecs -f deploy/compose.yaml -f deploy/compose.ip.example.yaml logs --tail 40 gateway
```

这会替换原回环 8088 端口映射。Caddy 使用 Let's Encrypt 的 shortlived 配置申请公开可信 IP 证书并自动续期，有效期 160 小时；签发需要 CA 从公网验证 IP 的控制权。容器启动成功不代表证书已经签发，需从外部客户端确认：

```bash
curl --noproxy '*' --connect-timeout 10 --max-time 20 -fsS https://47.112.7.117/api/health
```

若证书申请失败，保留网关日志定位原因；不使用跳过证书校验的结果宣称可供手机正常使用，也不自动切换为自签证书或修改安全组。

## 回退

如需回到原 SSH 隧道测试入口，在 ECS 执行：

```bash
cd /opt/avalon
cp -p deploy/.env.ecs.before-ip deploy/.env.ecs
docker compose --env-file deploy/.env.ecs -f deploy/compose.yaml up -d --wait --wait-timeout 180
```

保持 `PROJECT=avalon-ecs`，不删除任何数据卷。回退时不再叠加 IP override。

## 后续域名切换

备案通过后，配置 DNS、将 `APP_ORIGIN` 改为正式 HTTPS 域名，改用 `compose.public.example.yaml` 作为 override，申请域名证书。原数据库保留，但浏览器不会将 IP 地址的访客 Cookie 自动迁移到域名，迁移前应说明账号恢复方式。

## 一键更新 GitHub 代码

### 2026-12-11 起：仅检出 ECS 构建及运行源码

现有服务器应先运行一次仓库外的源码隔离引导包，再使用下方的一键入口。不要为了安装引导工具先执行全量 `git pull`。引导包只包含 `bootstrap-ecs-source.sh`、`configure-ecs-source.py` 和 `runtime-source-paths.json` 三份文本源码；上传到 `/tmp` 解压后执行：

```sh
bash /tmp/avalon-source-bootstrap/bootstrap-ecs-source.sh
```

引导工具保留原 `/root/update-avalon.sh`，暂停后续定时检查、等待已有检查自然结束，在同一发布锁内核对干净的 `main` 后配置 `blob:none` 和非 cone 源码白名单，再调用原一键入口；结束时仅恢复原来处于活动状态的定时器。不停止游戏或数据库服务，不删除环境文件、备份、证书、运行状态或历史数据。发布本身仍会按原流程替换应用容器，可能触发短暂重连。

白名单由 `deploy/runtime-source-paths.json` 维护，覆盖网页、服务器、共享规则、数据库迁移及必要部署文件；不检出截图、原画、测试、文档、规范附件和微信打包素材。配置 `merge.stat=false`、`diff.renames=false`、`status.renames=false`，避免旧脚本的统计/重命名检测触发图片对象补下载；这些均为 ECS 仓库本地 Git 配置，不改变远端地址或提交历史。之后继续执行 `bash /root/update-avalon.sh`。

当前版本删除过程产物不会缩小既有 Git 对象库；本方案防止后续无关文件下载和检出。历史对象清理或改写须另行确定范围，不能使用强制重置、清库或删除卷代替。

仓库提供 [ECS 更新脚本](../scripts/update-ecs.sh)。已完成上述隔离配置后，如需重新安装一键入口，在 ECS 终端执行；这里只安装启动器，不启动发布：

```bash
install -m 700 /opt/avalon/scripts/ecs-launcher.sh /root/update-avalon.sh
```

后续需要发布时执行：

```bash
/root/update-avalon.sh
```

脚本在 `/opt/avalon` 将干净的 `main` 快进至本次获取的 `origin/main` 提交，使用提交编号构建 `server` 和 `gateway`，构建成功后保存 `IMAGE_TAG`，启动容器并最多等待 180 秒。它根据 Compose 实际解析的 `APP_ORIGIN` 自动选择 IP 或域名 override，公网 IP 使用 `compose.ip.example.yaml`，完整域名使用 `compose.public.example.yaml`。入口须为标准 HTTPS，不带端口或路径。

因此，备案后切换域名无需替换 `/root/update-avalon.sh`。完成 DNS 指向，并将 `deploy/.env.ecs` 中的 `APP_ORIGIN` 改为实际 HTTPS 域名后，保持 `COOKIE_SECURE=true`、`GATEWAY_PORT=443`、原 `PROJECT` 和数据库配置，再执行同一脚本即可。已有 `PUBLIC_IP` 可保留，域名模式不使用它。切换后需另外确认域名证书、公网 `/api/health`、网页和 WebSocket；容器健康等待不能证明公网证书或 DNS 已生效。

脚本拒绝并发发布和包含未提交改动的仓库；Git 拉取或镜像构建失败时不会启动新版容器。配置更新前会将上一份私密环境文件保存至 `deploy/runtime/.env.ecs.before-update`（权限 0600，仅保留最近一次）；这不是数据库备份。进入容器替换阶段后失败时，脚本会尝试恢复上一版配置和应用镜像，仍返回非零退出码；回退失败会明确报错。手动发布也会在构建前和构建后各核对一次进行中房间数，要求现有 PostgreSQL 服务可用。任一次发现对局仍在进行、查询失败或结果无效，脚本都会以非零状态退出，保留环境配置、运行容器和上次成功记录。待对局结束或核验恢复后再重试。此保护适用于更新脚本，首次安装仍按上文执行。

`/root/update-avalon.sh` 是固定入口，调用仓库内的更新脚本，后续拉取代码即可使用脚本的新版本。旧版直接复制完整脚本的用户需执行一次上方安装命令更换入口；普通代码发布和 IP 切换域名无需重新安装。此脚本仅用于已有 ECS 实例，不启动本机 Docker 或 ngrok。

脚本通过普通 `docker compose config` 的解析结果读取入口，不依赖 `config --environment`。若已安装的旧脚本提示 `unknown flag: --environment`，执行上方安装命令更新 `/root/update-avalon.sh` 后重试；仅拉取仓库不会替换 `/root` 中的脚本副本。

### 断网重试与首次升级

手动更新、定时检查和仅同步源码共用同一把发布锁。脚本先核对本地版本，再分两步下载，先获取提交和目录树，再按白名单批量补齐缺失的运行文件。两步均使用 IPv4，每步最多尝试三次。后一次获取对象可能改写 `FETCH_HEAD`，所以脚本始终使用第一次获取的完整提交编号。

第一步保留增量协商。第二步仅对缺失文件的这一次请求设置 `-c fetch.negotiationAlgorithm=noop`。部分克隆已有目标提交和目录树，但可能还没有文件内容。如果把该提交作为 `have` 告知远端，即使显式请求了文件对象，远端仍可能省略它，导致 `bad revision` 和 `did not send all necessary objects`。每批传输后会离线检查白名单内的对象，返回成功但缺件也会进入下载重试。不要把此设置写入全局或仓库配置，否则分支拉取也会失去增量协商。

旧脚本若卡在上述错误，首次升级时先核对干净的工作区、目标提交的快进关系及其 main 检查结果。在发布锁内用同样的一次性 `noop` 设置按对象编号预取经审查的新版 `scripts/configure-ecs-source.py`，在工作区外核对其内容摘要，调用新版工具的 `--stage-revision` 预取该目标的运行文件。释放锁后通过原定时服务发布。此过程无需覆盖工作区、修改分支指针或清空索引。

脚本在临时目录中用独立索引禁网试检出，核对运行文件和本地路径冲突。通过后才禁用 Git 传输并快进正式工作区。下载中断时可能已有对象进入缓存，但不会切换到新版本，也不会启动构建或推进成功记录。网络恢复后重跑原命令即可，已启用定时器的主机也可等下一轮。

如果当前版本的目录树缺失，脚本用临时索引重建，并核对根目录树与当前提交完全一致。缺少的运行文件对象只从内容与索引一致的原文件补回。发现本地改动、分支分叉或路径冲突时会停止，请保留现场核查。不要用强制重置或清理工作区的方式处理。

仅需同步源码时执行 `bash /root/update-avalon.sh --source-only`。该命令不构建镜像、不切换服务、不更新发布记录，也不会停用既有定时器。后续定时检查仍按实际发布版本判断是否需要发布。

旧脚本首次升级仍使用旧流程。已启用最小检出的机器如需从首次升级就启用保护，可从同一个已审核的提交取出 `scripts/update-ecs.sh` 和 `scripts/configure-ecs-source.py`，一起放在仓库外的独立目录。执行 `bash /该目录/update-ecs.sh --source-only`，成功后继续使用原固定入口。无需覆盖仓库内的脚本或修改运行配置。

## 每 10 分钟检查并自动发布

在 ECS 网页终端以 root 身份安装并启用：

```bash
cd /opt/avalon && bash scripts/update-ecs.sh --source-only && bash scripts/install-ecs-auto-update.sh
```

安装器保留 `deploy/.env.ecs` 和已有发布记录，将固定入口放入 `/root/update-avalon.sh`，将 service／timer 安装到 `/etc/systemd/system`，校验配置并启用定时器。需要 Bash、Git、Docker Compose、flock 和运行中的 systemd；Git 访问须支持无人值守认证。安装器不会单独执行一次发布；定时器启动后按计划检查，若存在关机期间错过的检查，systemd 可能立即补跑一次。以后修改 service 或 timer 配置时，重新执行本节安装命令应用配置。

定时器在 ECS 本地时间每小时的 00、10、20、30、40、50 分检查 `origin/main`。自动检查只允许在干净的 `main` 分支上运行，先 fetch，再以快进方式更新到本次获取的确切提交；分支分叉或存在本地改动时停止并记录错误。无更新时不调用 Docker；有待发布版本时，在构建前和构建后分别通过 PostgreSQL 只读查询核对进行中房间数量，查询限时 5 秒。任一次发现进行中的对局，本轮正常延后至下次检查，不替换应用、不修改环境配置或成功记录；查询失败或结果无效则报错停止。自动和手动更新共用发布锁；已有发布在运行时，本次自动检查跳过，下一轮再检查。

自动发布和仅同步源码支持可选的提交核验。默认关闭，不需要额外凭证。启用前应先确保目标机已安装包含核验逻辑的脚本、`gh` 可用，且已通过独立的只读身份获得目标仓库的 Actions 读取权限。在执行环境中将 `AVALON_CI_REPOSITORY` 设为与 origin 一致的 `组织名/仓库名`。不要向仓库、应用环境文件或命令行写入令牌。

启用后，脚本在快进合并前核对 GitHub 上 `repo-hygiene.yml` 和 `behavior.yml` 两个工作流。两者都必须来自指定仓库 `main` 上本次 fetch 所得完整提交的 push，且最新运行已完成并成功。任一运行缺失、等待、失败或无法查询都会停止本轮发布，下次定时检查再试。合并后还会复核实际提交。行为检查按变更路径选择规则、双端、服务端纯内存用例与模拟发布测试，无法确定基准提交时覆盖全部这些用例。持久化、协议或门禁本身变更时，另启独立的 Actions 作业，在该作业私有的 PostgreSQL 服务中验证并发、重连、广播与命令幂等。作业按运行编号与重试轮次隔离数据库，在日志中列出测试创建的 UUID 及清理结果。测试失败时仍执行残留检查。作业不读取部署凭据，不使用现有环境的数据库。

GitHub 首页返回 HTTP 200 只证明该次网页请求可达，仍需以实际 Git 拉取结果确认仓库访问。若 SSH 443 提示缺少已知主机密钥，表示尚未完成主机校验，不能据此认为 GitHub 仓库的 SSH 认证已通过。

成功记录保存在 `deploy/runtime/last-successful-deploy`，只有容器健康等待和状态查询均成功后才写入完整提交编号。构建或启动失败不更新成功记录；即使代码已经拉取，下次仍会重试。旧的 `IMAGE_TAG` 不是成功证明，因此首次检查没有成功记录时，会发布一次建立基线。手动执行 `/root/update-avalon.sh` 也会更新成功记录。替换失败后的自动回退属于恢复尝试，应结合退出码和日志核对，不能视为发布成功。单次自动运行最多 30 分钟，超时后同样不会推进成功记录。

查看下一次检查时间、日志，或立即检查一次：

```bash
systemctl list-timers --all avalon-auto-update.timer
journalctl -u avalon-auto-update.service -n 80 --no-pager
systemctl start avalon-auto-update.service
```

停止后续自动检查（不打断已开始的发布）：

```bash
systemctl disable --now avalon-auto-update.timer
```

恢复自动检查：

```bash
systemctl enable --now avalon-auto-update.timer
```

启用后，推送到 `main` 的代码会在后续空闲检查中自动发布。两次只读核验不会阻止玩家在最后一次核验后开局，仍不能保证严格零中断；实际发布会重建应用服务。安装和配置检查不代表已完成目标 ECS 的实际发布验收；需核对上述 timer、运行日志及发布后的公网入口。

依据：
- https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability
- https://caddyserver.com/docs/caddyfile/directives/tls
- https://github.com/caddyserver/caddy/issues/7399

## 验证边界

该 override 已静态解析检查端口覆盖、Secure Cookie 和 ACME profile；尚未在目标 ECS 上申请 IP 证书或验证公网连通性。用户提供服务器执行结果后再确认。
