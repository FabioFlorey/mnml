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
    """Build and cache the trusted Jinja environment for a source root.

    Args:
        root: Absolute path containing the repository templates.

    Returns:
        A strict, autoescaping Jinja environment with lazy imports.

    Purpose:
        Keep pre-rendered Android views independent of a Jinja runtime.

    References:
        docs/ARCHITECTURE.md; shared/templates/base.html.
    """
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
    """Return UTF-8 HTML for a repository-controlled view.

    Args:
        file: View path beneath root.
        android: Include Android-only launcher entries when true.
        root: Repository root used for template resolution.

    Returns:
        Rendered HTML bytes, or the unchanged bytes of an already-rendered view.

    Raises:
        ValueError: If the layout prefix is unknown or the view escapes root.

    References:
        shared/templates/base.html; docs/COMPONENTS.md.
    """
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
