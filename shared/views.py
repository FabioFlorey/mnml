"""Single trusted-source Jinja renderer for HTTP, laptop and APK staging.

The Android build pre-renders every view. Already-rendered HTML is returned
unchanged, without importing Jinja or exposing templates as public assets.
Only repository-controlled template names and configuration enter Jinja.
"""
from functools import lru_cache
from pathlib import Path

from shared import routes

ROOT = Path(__file__).resolve().parents[1]
PREFIX = '{% extends "shared/templates/base.html" %}'


@lru_cache(maxsize=4)
def environment(root):
    # Lazy import keeps the staged Android runtime free of Jinja dependencies.
    from jinja2 import Environment, FileSystemLoader, StrictUndefined

    return Environment(
        loader=FileSystemLoader(str(root)),
        autoescape=True,
        undefined=StrictUndefined,
        keep_trailing_newline=True,
        trim_blocks=True,
        lstrip_blocks=True,
        auto_reload=True,
    )


def render_view(file, *, android=False, root=ROOT):
    file = Path(file)
    raw = file.read_text(encoding="utf-8")
    if not raw.startswith(PREFIX):
        if raw.lstrip().startswith("{%"):
            raise ValueError(f"Unknown view layout: {file}")
        return raw.encode("utf-8")
    name = file.resolve().relative_to(Path(root).resolve()).as_posix()
    return environment(Path(root).resolve()).get_template(name).render(
        android=android, launcher_routes=routes.LAUNCHER
    ).encode("utf-8")
