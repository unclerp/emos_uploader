#!/bin/sh
set -eu

# 由入口脚本配置容器网卡，之后彻底放弃启动权限。
tbf_status="$(python -I /usr/local/libexec/video-organizer-tbf.py "$@")"
export VIDEO_ORGANIZER_TBF_RATE="${tbf_status%% *}"
export VIDEO_ORGANIZER_TBF_SUPPORTED="${tbf_status#* }"
if [ "$(id -u)" -ne 0 ]; then
    exec "$@"
fi
export HOME=/home/appuser
exec setpriv --reuid=appuser --regid=appuser --init-groups \
    --bounding-set=-all --inh-caps=-all --ambient-caps=-all --no-new-privs "$@"
