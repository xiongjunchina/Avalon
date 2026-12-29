#!/usr/bin/env bash
# Manual: no arguments. Scheduled: --if-changed. Upgrade tooling: --source-only.
set -euo pipefail
umask 077

fail() {
  printf '错误：%s\n' "$*" >&2
  exit 1
}

env_tmp=''
state_tmp=''
published=false
cleanup() {
  local status=$?
  trap - EXIT
  if (( status != 0 )) && "$published"; then
    printf '更新失败，恢复上一版 Avalon 配置和镜像……\n' >&2
    cp -p deploy/runtime/.env.ecs.before-update "$env_file"
    unset IMAGE_TAG
    dc up -d --no-deps --no-build --wait --wait-timeout 180 server gateway || printf '自动回退失败，请检查 Avalon 容器。\n' >&2
  fi
  if [[ -n "$env_tmp" ]]; then rm -f -- "$env_tmp" || true; fi
  if [[ -n "$state_tmp" ]]; then rm -f -- "$state_tmp" || true; fi
  if (( status != 0 )); then
    printf '发布未完成（退出码 %s）。请查看上方错误，修复后重试。\n' "$status" >&2
  fi
  exit "$status"
}
trap cleanup EXIT

automatic=false
source_only=false
usage='用法：update-avalon.sh [--if-changed|--source-only]'
(( $# <= 1 )) || fail "$usage"
case "${1:-}" in
  '') [[ $# -eq 0 ]] || fail "$usage" ;;
  --if-changed) automatic=true ;;
  --source-only) source_only=true ;;
  *) fail "$usage" ;;
esac

helper="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/configure-ecs-source.py"
cd "${AVALON_DIR:-/opt/avalon}"
env_file=deploy/.env.ecs
[[ -f "$env_file" ]] || fail "缺少 $PWD/$env_file"
for tool in git flock python3; do
  command -v "$tool" >/dev/null || fail "未安装 $tool"
done
"$source_only" || command -v docker >/dev/null || fail '未安装 docker'

# The lock is released by the OS even if the process exits unexpectedly.
mkdir -p deploy/runtime
exec 9>deploy/runtime/update-ecs.lock
if ! flock -n 9; then
  if "$automatic"; then printf '已有发布正在运行，本次检查跳过。\n'; exit 0; fi
  fail '已有发布脚本正在运行，请等待其结束。'
fi
export GIT_TERMINAL_PROMPT=0 GIT_NO_LAZY_FETCH=1
offline_git() { GIT_ALLOW_PROTOCOL='' git "$@"; }
require_clean() {
  local status
  status="$(offline_git status --porcelain)"
  [[ -z "$status" ]] || fail '仓库存在未提交改动，请先处理，脚本不会覆盖。'
}
[[ "$(offline_git symbolic-ref --short HEAD)" == main ]] || fail '发布只允许在 main 分支运行。'

[[ -f "$helper" ]] || fail '缺少 ECS 源码隔离工具，请先安装源码隔离引导包。'
source_tool=(python3 "$helper" --repo "$PWD" --manifest "$PWD/deploy/runtime-source-paths.json")
"${source_tool[@]}" --prepare-update
require_clean

state_file=deploy/runtime/last-successful-deploy

# Optional for hosts with a separately provisioned, read-only GitHub CLI.
# Verify the fetched commit before running any code from that revision.
check_release_ci() {
  local repo="${AVALON_CI_REPOSITORY:-}" sha="$1" workflow
  [[ -n "$repo" ]] || return 0
  [[ "$repo" =~ ^[a-zA-Z0-9_-]+/[a-zA-Z0-9_.-]+$ && "$sha" =~ ^[a-f0-9]{40}$ ]] || fail '自动发布 CI 仓库或提交编号无效。'
  command -v gh >/dev/null || fail '已启用 CI 核验，但缺少 gh。'
  for workflow in repo-hygiene.yml behavior.yml; do
    if ! GH_PROMPT_DISABLED=1 gh api --hostname github.com \
      "repos/$repo/actions/workflows/$workflow/runs?event=push&branch=main&head_sha=$sha" 2>/dev/null |
      python3 -c '
import json, sys
repo, sha = sys.argv[1:]
runs = json.load(sys.stdin)["workflow_runs"]
latest = max(runs, key=lambda r: r["run_number"], default=None)
ok = (latest and latest["event"] == "push" and latest["head_branch"] == "main"
      and latest["head_sha"] == sha and latest["head_repository"]["full_name"].lower() == repo.lower()
      and latest["status"] == "completed" and latest["conclusion"] == "success")
sys.exit(0 if ok else 1)
' "$repo" "$sha" 2>/dev/null; then
      fail "无法确认 $sha 的 $workflow 已通过，停止本次自动发布。"
    fi
  done
}

# Only downloads can be retried. The helper returns 75 for a failed batch
# transfer, and a different status for local validation errors.
download() {
  local attempt result
  for attempt in 1 2 3; do
    if "$@"; then return 0; else result=$?; fi
    if [[ "$1" != git && "$result" != 75 ]]; then return "$result"; fi
    (( attempt < 3 )) || fail '源码下载失败，尚未切换版本。网络恢复后直接重跑同一命令。'
    printf '源码下载中断，%s 秒后重试……\n' "$attempt" >&2
    sleep "$attempt"
  done
}

printf '检查 origin/main 是否有新版本……\n'
current_revision="$(offline_git rev-parse HEAD)"
download git fetch --ipv4 --no-tags --recurse-submodules=no --filter=blob:none origin main
target_revision="$(offline_git rev-parse FETCH_HEAD)"
offline_git merge-base --is-ancestor "$current_revision" "$target_revision" || fail '本地 main 与远端不满足快进条件，请人工检查。'
if "$automatic"; then
  deployed_revision=''
  if [[ -f "$state_file" ]]; then deployed_revision="$(cat "$state_file")"; fi
  if [[ "$target_revision" == "$deployed_revision" && "$current_revision" == "$target_revision" ]]; then
    printf '没有待发布的新版本，本次检查结束。\n'
    exit 0
  fi
fi
if "$automatic" || "$source_only"; then check_release_ci "$target_revision"; fi
download "${source_tool[@]}" --stage-revision "$target_revision"
# The batch fetch can change FETCH_HEAD. Only merge the original pinned SHA.
require_clean
[[ "$(offline_git symbolic-ref --short HEAD)" == main && "$(offline_git rev-parse HEAD)" == "$current_revision" ]] || fail '下载期间本地分支发生变化。'
offline_git merge --ff-only --no-stat --no-overwrite-ignore "$target_revision"
revision="$(offline_git rev-parse HEAD)"
[[ "$revision" == "$target_revision" ]] || fail '合并后提交与发布目标不一致。'
require_clean
if "$source_only"; then
  printf '源码已更新至 %s，未构建、未切换容器、未修改发布记录。\n' "$revision"
  exit 0
fi
if "$automatic" && [[ -n "$deployed_revision" ]]; then
  # Rename detection can lazily download removed media blobs in a partial clone.
  changed_files="$(offline_git diff --no-renames --name-only "$deployed_revision" "$revision")"
  portal_only=true
  [[ -n "$changed_files" ]] || portal_only=false
  while IFS= read -r changed; do
    case "$changed" in deploy/portal/*|docs/game-portal.md|docs/ecs-ip-https.md|scripts/deploy/portal*.test.*|scripts/update-ecs.sh|scripts/configure-ecs-source.py|scripts/deploy/ecs-source.test.mjs|scripts/deploy/update-ecs.test.mjs) ;; *) portal_only=false ;; esac
  done <<< "$changed_files"
  if "$portal_only"; then
    printf '仅公共入口或发布脚本发生变化，Avalon 无需重新部署；保留实际部署版本记录。\n'
    exit 0
  fi
fi
IMAGE_TAG="$(offline_git rev-parse --short HEAD)"
export IMAGE_TAG

env_value() { awk -F= -v key="$1" '$1==key {value=substr($0,index($0,"=")+1)} END {print value}' "$env_file"; }
portal_mode=false
if [[ "$(env_value PUBLIC_INGRESS_MODE)" == portal ]]; then
  portal_mode=true
fi

base_dc() {
  if "$portal_mode"; then
    APP_BASE_PATH=/ docker compose --env-file "$env_file" -f deploy/compose.yaml "$@"
  else
    docker compose --env-file "$env_file" -f deploy/compose.yaml "$@"
  fi
}

# Read the resolved YAML using the basic config command for Compose compatibility.
# Consume the whole stream; only the first APP_ORIGIN reaches the script output.
app_origin="$(base_dc config | awk '
  $1 == "APP_ORIGIN:" && !found {
    sub(/^[[:space:]]*APP_ORIGIN:[[:space:]]*/, "")
    sub(/[[:space:]]*$/, "")
    print
    found = 1
  }
')"
case "$app_origin" in
  \"*\") app_origin="${app_origin#\"}"; app_origin="${app_origin%\"}" ;;
  \'*\') app_origin="${app_origin#\'}"; app_origin="${app_origin%\'}" ;;
esac
if [[ "$app_origin" =~ ^https://([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]; then
  IFS=. read -r -a octets <<< "${app_origin#https://}"
  for octet in "${octets[@]}"; do
    (( 10#$octet <= 255 )) || fail 'APP_ORIGIN 中的 IPv4 地址无效。'
  done
  override=deploy/compose.ip.example.yaml
  mode='IP HTTPS'
elif [[ "$app_origin" =~ ^https://([[:alnum:]]([[:alnum:]-]*[[:alnum:]])?\.)+[[:alpha:]]([[:alnum:]-]*[[:alnum:]])?$ ]]; then
  override=deploy/compose.public.example.yaml
  mode='域名 HTTPS'
else
  fail 'APP_ORIGIN 必须是 https://公网IPv4 或 https://完整域名，不带路径或端口。'
fi

# Keep the optional, locally approved Mafia ingress overlay on future releases.
mafia_overlay=deploy/runtime/compose.mafia.yaml
if "$portal_mode"; then
  portal_base="$(env_value APP_BASE_PATH)"
  [[ "$portal_base" == / || "$portal_base" == /avalon/ ]] || fail '公共入口模式要求 APP_BASE_PATH=/。'
  override=deploy/compose.portal.yaml
  mode='独立公共入口'
elif [[ -f "$mafia_overlay" ]]; then
  sha256sum --check deploy/runtime/mafia-caddy-source.sha256 >/dev/null || fail '共享入口的 Caddy 基线已变化，请先同步 Mafia 路由配置。'
fi
dc() {
  if ! "$portal_mode" && [[ -f "$mafia_overlay" ]]; then
    base_dc -f "$override" -f "$mafia_overlay" "$@"
  else
    base_dc -f "$override" "$@"
  fi
}

release_is_idle() {
  local active_games
  # PostgreSQL applies these options before the SELECT's implicit transaction.
  # Only the aggregate count is returned; no player or game details are read.
  if ! active_games="$(dc exec -T -e 'PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=5000' postgres psql -U avalon -d avalon -X -A -t -w -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM rooms WHERE phase='playing';")"; then
    fail '无法核对进行中对局，停止发布。'
  fi
  [[ "$active_games" =~ ^(0|[1-9][0-9]*)$ ]] || fail '进行中对局核验结果无效，停止发布。'
  if [[ "$active_games" != 0 ]]; then
    if ! "$automatic"; then fail "当前有 $active_games 局进行中，请在对局结束后重试手动发布。"; fi
    printf '当前有 %s 局进行中，自动发布延后至下次检查。\n' "$active_games"
    return 1
  fi
}

dc config --quiet
if ! release_is_idle; then exit 0; fi
printf '发布版本：%s；入口：%s（%s）\n' "$IMAGE_TAG" "$app_origin" "$mode"
dc build server gateway
if ! release_is_idle; then exit 0; fi

# Persist the new tag only after both images have built successfully.
# Keep the previous private configuration and replace the env file atomically.
cp -p "$env_file" deploy/runtime/.env.ecs.before-update
chmod 600 deploy/runtime/.env.ecs.before-update
env_tmp="$(mktemp "${env_file}.tmp.XXXXXX")"
if "$portal_mode"; then
  awk '!/^[[:space:]]*(export[[:space:]]+)?(IMAGE_TAG|APP_BASE_PATH)[[:space:]]*=/' "$env_file" > "$env_tmp"
  printf '\nAPP_BASE_PATH=/\nIMAGE_TAG=%s\n' "$IMAGE_TAG" >> "$env_tmp"
else
  awk '!/^[[:space:]]*(export[[:space:]]+)?IMAGE_TAG[[:space:]]*=/' "$env_file" > "$env_tmp"
  printf '\nIMAGE_TAG=%s\n' "$IMAGE_TAG" >> "$env_tmp"
fi
chmod 600 "$env_tmp"
mv -f -- "$env_tmp" "$env_file"
env_tmp=''

published=true
if "$portal_mode"; then
  dc up -d --no-deps --wait --wait-timeout 180 server gateway
  curl -fsS --noproxy '*' --resolve "${app_origin#https://}:443:127.0.0.1" --connect-timeout 5 --max-time 15 "$app_origin/avalon/api/health" > deploy/runtime/avalon-health.json
  python3 -c 'import json; assert json.load(open("deploy/runtime/avalon-health.json"))["status"] == "ok"'
  if [[ -f /opt/game-portal/state.json && -f deploy/portal/runtime.py ]]; then
    printf '检测到公共入口网关，同步重载 Caddy 路由到根路径……\n'
    exec 9>&- || true
    AVALON_UPDATE_LOCK_HELD=1 python3 deploy/portal/runtime.py release || printf '公共网关热重载跳过或已是最新。\n'
  fi
else
  dc up -d --wait --wait-timeout 180
fi
dc ps
state_tmp="$(mktemp "${state_file}.tmp.XXXXXX")"
printf '%s\n' "$revision" > "$state_tmp"
chmod 600 "$state_tmp"
mv -f -- "$state_tmp" "$state_file"
state_tmp=''
published=false
printf '\n容器更新及健康等待已完成：%s\n访问地址：%s\n' "$IMAGE_TAG" "$app_origin"
