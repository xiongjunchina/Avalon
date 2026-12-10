# ECS口令恢复功能发布核验

2026-12-10，按用户“继续部署和线上核验，不影响真实玩家和历史战绩”授权执行。核验快照时间为北京时间11:23:43；本次未在正式环境运行有状态功能测试，正式玩家操作仍待用户验收。

## 发布结果

- 应用提交：`32d3545cc88fa7286ab29246c85fe2598b185cbc`。GitHub main由`dc00eff`快进至该提交；功能分支此前已推送。
- `/opt/avalon` HEAD、`deploy/runtime/last-successful-deploy`、运行server/gateway镜像标签均对应`32d3545`。
- `/root/update-avalon.sh --if-changed`退出码0；server健康、gateway运行，公网`/api/health`返回`status=ok, storage=postgresql`。
- 公网根页面加载`/assets/index-DBZCcirx.js`（904667字节）和`/assets/index-691Z7bnj.css`（474797字节），与运行gateway内文件逐字节相同。完整SHA256保存在服务器私有核验记录中。
- 未登录`GET /api/me`返回401；新server启动后检查范围内未见JSON error/fatal级日志。此检查不替代独立PostgreSQL已验证的完整登录/强改流程。
- 原自动更新timer为active，发布期间暂停，核验后恢复active。

## 数据保全

发布前没有开放房间、room_members为空；三个非finished对局实际均为已有ended_at的aborted记录，无正在进行的真实对局。

完整数据库备份`predeploy.dump`为579285字节，`pg_restore -l`可解析，SHA256复核通过。发布前后使用只读、可重复读事务导出全表行快照，仅在比较users时排除本次新增的两个状态列；两列另行断言全部为false。

| 对象 | 发布前后数量 | 核验结果 |
| --- | ---: | --- |
| users | 50 | 原有全部字段逐行相同，包括UUID、玩家号、昵称及凭据字段 |
| games | 63 | 全行及state相同 |
| game_participants | 560 | 全行相同 |
| favorites | 2 | 全行相同 |
| dedicated_rooms | 1 | 全行及归属相同 |
| rooms | 123 | 全行相同，均已关闭 |
| sessions | 33 | 全行相同，本次未撤销任何登录 |

其他原有业务表（含command_receipts、内容安全记录、玩家号审计/预留、设置、朋友及私信等）均逐行相同。PostgreSQL容器ID和挂载信息发布前后完全相同。

迁移仅新增`015_account_passphrases.sql`一条记录，总迁移数14→15。`has_passphrase`与`must_change_passphrase`均为NOT NULL/default false；约束`passphrase_change_requires_passphrase`、新表及索引`account_security_audit_user`均存在。全部50个既有账号新增标记为false，新安全审计表0行，本次未重置任何真实口令、未创建测试数据。

## 证据和边界

原始私有证据留在ECS `/root/avalon-passphrase-release-20261210/`（目录700），包括数据库备份、校验和、归档目录、部署日志及退出码、完整发布前后数据快照、PG容器/挂载记录、`verify.py`、`verification.json`和timer前后状态。包含账号资料或凭据哈希的原始快照不复制到GitHub。

部署前终端历史显示用户已运行此前的旧长密钥恢复命令；此动作发生在本轮快照之前。本轮没有再次执行、读取或分发该密钥，也未改变该账号既有凭据。后续可通过新管理后台重置临时口令，由玩家登录后自设私密口令。

新功能完整写入流程已在独立一次性PG18.4实例验证并清理，见主交付记录。本次线上核验以数据保全、迁移、运行镜像、授权边界和公网资源为范围；未用真实账号执行重置/强改，待用户实际验收。

微信源码已更新，但未上传、提审或发布微信包；Canvas截图不等于微信真机键盘验收。
