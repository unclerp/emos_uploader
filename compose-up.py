"""Start Compose with the mount targets declared for each service."""

import json
import os
import subprocess
import sys


def main(args):
    if args in (["-h"], ["--help"]):
        print("Usage: python3 compose-up.py [Compose options] [-- up options/services]")
        return 0

    if "--" in args:
        separator = args.index("--")
        compose_options = args[:separator]
        up_options = args[separator + 1 :]
    else:
        compose_options, up_options = args, []

    compose = ["docker", "compose", *compose_options]
    config = json.loads(
        subprocess.check_output(
            [*compose, "--profile", "*", "config", "--format", "json"], text=True
        )
    )
    mounts = {
        name: [
            mount["target"]
            for mount in service.get("volumes", [])
            if mount["type"] in ("bind", "volume")
        ]
        for name, service in config["services"].items()
    }
    env = os.environ.copy()
    env["VIDEO_ORGANIZER_COMPOSE_MOUNTS"] = json.dumps(mounts, ensure_ascii=True)
    return subprocess.call([*compose, "up", "-d", *up_options], env=env)


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
