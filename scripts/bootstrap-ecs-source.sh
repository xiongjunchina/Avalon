#!/usr/bin/env bash
# One-time bridge for an ECS checkout whose old updater predates source isolation.
# Run this from the external bootstrap kit, never from inside /opt/avalon.
set -euo pipefail
umask 077
kit_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo="${AVALON_DIR:-/opt/avalon}"
entry="${AVALON_UPDATE_ENTRY:-/root/update-avalon.sh}"
for tool in git python3 flock; do command -v "$tool" >/dev/null || { printf '未安装 %s\n' "$tool" >&2; exit 1; }; done
[[ -f "$kit_dir/configure-ecs-source.py" && -f "$kit_dir/runtime-source-paths.json" && -f "$entry" ]] || { printf '引导包不完整或一键发布入口不存在。\n' >&2; exit 1; }

timer_was_active=false
restore_timer() {
  local status=$?
  trap - EXIT
  if "$timer_was_active"; then
    systemctl start avalon-auto-update.timer || { printf '定时检查未恢复，请执行 systemctl start avalon-auto-update.timer。\n' >&2; (( status != 0 )) || status=1; }
  fi
  exit "$status"
}
trap restore_timer EXIT
if command -v systemctl >/dev/null && systemctl is-active --quiet avalon-auto-update.timer; then
  timer_was_active=true
  systemctl stop avalon-auto-update.timer
fi
# Do not interrupt an existing release or any application/database service.
if command -v systemctl >/dev/null; then
  for ((attempt=0; attempt<600; attempt++)); do
    state="$(systemctl show avalon-auto-update.service -p ActiveState --value 2>/dev/null || true)"
    case "$state" in active|activating|deactivating) ;;
      *) break ;;
    esac
    if (( attempt == 0 )); then printf '等待已在运行的自动检查结束；不会停止游戏服务……\n'; fi
    (( attempt < 599 )) || { printf '自动检查仍在运行，本次未改源码范围；稍后重试。\n' >&2; exit 1; }
    sleep 2
  done
fi
mkdir -p "$repo/deploy/runtime"
exec 9>"$repo/deploy/runtime/update-ecs.lock"
flock -w 30 9 || { printf '发布锁仍被占用，本次未改源码范围；稍后重试。\n' >&2; exit 1; }
python3 "$kit_dir/configure-ecs-source.py" --repo "$repo" --manifest "$kit_dir/runtime-source-paths.json"
flock -u 9
exec 9>&-
printf '源码隔离已配置，继续使用原一键脚本发布……\n'
AVALON_DIR="$repo" bash "$entry" --if-changed
