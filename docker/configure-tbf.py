"""容器启动阶段的 TBF 配置，由入口脚本以网络管理权限执行。"""

import argparse
import configparser
import json
from pathlib import Path
import subprocess
import sys

HANDLE = "10e0:"


def run(*command):
    return subprocess.check_output(command, text=True, timeout=5)


def configure(rate):
    caps = next(
        line.split()[1] for line in Path("/proc/self/status").read_text().splitlines()
        if line.startswith("CapEff:")
    )
    if not int(caps, 16) & (1 << 12):  # CAP_NET_ADMIN
        if rate:
            raise ValueError("容器出口限速需要 CAP_NET_ADMIN")
        return False
    routes = json.loads(run("ip", "-j", "route", "show", "default"))
    routes += json.loads(run("ip", "-6", "-j", "route", "show", "default"))
    devices = {route["dev"] for route in routes if "dev" in route}
    links = json.loads(run("ip", "-j", "-d", "link", "show"))
    container_links = [link for link in links if link.get("ifname") != "lo"]

    if (
        len(devices) != 1 or len(container_links) != 1
        or container_links[0].get("ifname") not in devices
        or container_links[0].get("linkinfo", {}).get("info_kind") != "veth"
    ):
        if rate:
            raise ValueError("出口限速需要拥有独立 veth 网卡的单网卡 Docker 容器")
        return False

    device = devices.pop()
    queue = next(
        (q for q in json.loads(run("tc", "-j", "qdisc", "show", "dev", device)) if q.get("root")),
        {},
    )
    managed = queue.get("kind") == "tbf" and queue.get("handle") == HANDLE
    if not rate:
        if managed:
            run("tc", "qdisc", "del", "dev", device, "root", "handle", HANDLE)
        return True
    if not managed and queue.get("handle") not in (None, "0:"):
        raise ValueError("出站网卡已有独立配置的队列规则，请先检查现有配置")

    # 单位 Mbit/s。突发额度保留约 2 ms，并至少容纳常见的 64 KiB GSO 包。
    burst = max(64 * 1024, rate * 250)
    run(
        "tc", "qdisc", "change" if managed else "add", "dev", device,
        "root", "handle", HANDLE, "tbf", "rate", f"{rate}mbit",
        "burst", str(burst), "latency", "20ms",
    )
    return True


def main():
    parser = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
    parser.add_argument("-c", "--config", default="/app/config.ini")
    args, _ = parser.parse_known_args()
    config = configparser.ConfigParser(interpolation=None)
    config.read(args.config, encoding="utf-8")
    rate = config.getint("network_limit", "egress_mbit", fallback=0)
    if rate < 0:
        raise ValueError("容器出口限速不能为负数")
    available = configure(rate)
    print(f"{rate} {int(available)}")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, configparser.Error, OSError, subprocess.SubprocessError) as error:
        sys.exit(f"设置容器出口限速失败：{error}")
