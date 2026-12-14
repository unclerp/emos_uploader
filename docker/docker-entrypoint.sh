#!/bin/sh
set -eu

# 由入口脚本配置容器网卡，之后彻底放弃启动权限。
tbf_status="$(python -I /usr/local/libexec/video-organizer-tbf.py "$@")"
export VIDEO_ORGANIZER_TBF_RATE="${tbf_status%% *}"
export VIDEO_ORGANIZER_TBF_SUPPORTED="${tbf_status#* }"
if [ "$(id -u)" -ne 0 ]; then
    exec "$@"
fi
runtime_uid="${VIDEO_ORGANIZER_RUN_UID:-1000}"
runtime_gid="${VIDEO_ORGANIZER_RUN_GID:-1000}"
case "$runtime_uid" in
    [1-9]* ) ;;
    * ) echo "VIDEO_ORGANIZER_RUN_UID 必须是非零的数字 UID" >&2; exit 1 ;;
esac
case "$runtime_uid:$runtime_gid" in
    *[!0-9:]* | *:*:* ) echo "运行 UID 和 GID 必须是数字" >&2; exit 1 ;;
esac
case "$runtime_gid" in
    [1-9]* ) ;;
    * ) echo "VIDEO_ORGANIZER_RUN_GID 必须是非零的数字 GID" >&2; exit 1 ;;
esac
export HOME="$(getent passwd "$runtime_uid" | cut -d: -f6)"
export HOME="${HOME:-/app/data}"
exec setpriv --reuid="$runtime_uid" --regid="$runtime_gid" --clear-groups \
    --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs "$@"
