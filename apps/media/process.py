"""Run a local media job with bounded time and cooperative cancellation."""
import os
import signal
import subprocess
import time
from shared import native


def run(args, *, timeout, cwd=None, stdout=subprocess.DEVNULL, check_active=None):
    if check_active:
        check_active()
    deadline = time.monotonic() + timeout
    with subprocess.Popen(native.command(args), cwd=cwd, stdin=subprocess.DEVNULL, stdout=stdout,
                          stderr=subprocess.DEVNULL, start_new_session=True) as proc:
        try:
            while True:
                if check_active:
                    check_active()
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise subprocess.TimeoutExpired(args, timeout)
                try:
                    output, _ = proc.communicate(timeout=min(.1, remaining) if check_active else remaining)
                    break
                except subprocess.TimeoutExpired:
                    continue
            if proc.returncode:
                raise subprocess.CalledProcessError(proc.returncode, args)
            if check_active:
                check_active()
            return output
        finally:
            if proc.poll() is None:
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                proc.wait()
