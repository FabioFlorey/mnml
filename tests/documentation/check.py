#!/usr/bin/env python3
"""Reject undocumented new/changed declarations while retiring explicit legacy debt.

The gate reads source only, not project data or runtime modules. Its debt
inventory is a multiset of exact declaration fingerprints, not a file-level
exemption: a changed undocumented function no longer matches the baseline.
"""

import argparse
import ast
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile

TOOL_DIR = Path(__file__).resolve().parent
ROOT = TOOL_DIR.parents[1]
SUFFIXES = {".py", ".js", ".cjs", ".mjs", ".java", ".css", ".html", ".inc"}
MACRO = re.compile(r"\{%[-+]?\s*macro\s+(\w+)\s*\(")
JINJA_DOC = re.compile(r"\{#[-+]?(.*?)[-+]?#\}", re.S)


def source_paths(root):
    """Enumerate admitted first-party tracked/new files; exclude vendors and generated builds."""
    data = subprocess.check_output(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=root,
    ).decode()
    files = []
    for name in sorted(set(filter(None, data.split("\0")))):
        path = Path(name)
        if path.suffix not in SUFFIXES or "vendor" in path.parts or "node_modules" in path.parts:
            continue
        if path.parts[:2] in {("android", "build"), ("android", "native-libs"),
                             ("android", "python-wheels"), ("android", "libs")}:
            continue
        full = root / path
        if full.is_file() and not full.is_symlink():
            files.append(name)
    return files


def fingerprint(source):
    """Return a deterministic SHA-256 digest of exact source text."""
    return hashlib.sha256(source.encode("utf-8")).hexdigest()


def record(path, name, line, source, documented):
    """Construct a common declaration record for the debt multiset and diagnostics."""
    return dict(path=path, name=name, line=line, digest=fingerprint(source),
                documented=bool(documented))


def python_declarations(path, source):
    """Find every Python def/async def, including nested functions and methods.

    Args:
        path: Repository-relative diagnostic filename.
        source: Source text to parse, never import or execute.

    Returns:
        Records with actual AST docstring presence and exact source digests.
    """
    rows = []
    lines = source.splitlines(keepends=True)
    tree = ast.parse(source, filename=path)

    def visit(node, parents=()):
        """Record declarations recursively with class/function-qualified names."""
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                names = (*parents, child.name)
                if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    start = min([child.lineno, *(d.lineno for d in child.decorator_list)])
                    # Include decorators and the complete function; line moves do not change its hash.
                    segment = "".join(lines[start - 1:child.lineno - 1])
                    segment += ast.get_source_segment(source, child) or ""
                    doc = ast.get_docstring(child)
                    rows.append(record(path, ".".join(names), child.lineno, segment, doc and doc.strip()))
                visit(child, names)
            else:
                visit(child, parents)

    visit(tree)
    return rows


def template_declarations(path, source):
    """Check Jinja macro contracts and file-level reusable component contracts."""
    rows = []
    comments = list(JINJA_DOC.finditer(source))
    macros = list(MACRO.finditer(source))
    for macro in macros:
        preceding = None
        for comment in comments:
            if comment.end() > macro.start():
                break
            preceding = comment
        documented = (preceding is not None
                      and not source[preceding.end():macro.start()].strip()
                      and preceding.group(1).strip())
        # An exact macro body fingerprint means undocumented changed macros
        # cannot borrow an old exemption. Jinja macros here are not nested.
        end = re.search(r"\{%[-+]?\s*endmacro\s*[-+]?%\}", source[macro.end():])
        if not end:
            raise ValueError(f"{path}: missing endmacro")
        body = source[macro.start():macro.end() + end.end()]
        rows.append(record(path, macro.group(1), source.count("\n", 0, macro.start()) + 1,
                           body, documented))
    if not macros and ("/components/" in path or path.startswith("shared/templates/") or path.endswith(".inc")):
        first = JINJA_DOC.match(source.lstrip())
        rows.append(record(path, "<component>", 1, source,
                           first and first.group(1).strip()))
    return rows


def javascript_declarations(root, files):
    """Run the pinned Acorn syntax scanner and return its records; fail closed on errors."""
    if not files:
        return []
    request = json.dumps({"root": str(root), "files": files})
    process = subprocess.run(
        ["node", str(TOOL_DIR / "js-declarations.cjs")],
        input=request, text=True, capture_output=True, check=True,
    )
    return json.loads(process.stdout)


def java_declarations(root, files):
    """Use the host JDK parser to find methods and constructors without compiling Android."""
    if not files:
        return []
    process = subprocess.run(
        ["java", str(TOOL_DIR / "JavaDeclarations.java"), str(root)],
        input="\n".join(files) + "\n", text=True, capture_output=True, check=True,
    )
    rows = []
    for line in process.stdout.splitlines():
        path, number, name, digest, documented = line.split("\t")
        rows.append(dict(path=path, line=int(number), name=name, digest=digest,
                         documented=documented == "true"))
    return rows


def scan(root, files=None):
    """Collect all automated documentation checks in a source checkout.

    Args:
        root: Repository root, independent from the installed scanner.
        files: Explicit relative source paths for self-tests, or None to discover.

    Returns:
        List of declaration/component records with documentation status.
    """
    root = Path(root).resolve()
    files = source_paths(root) if files is None else files
    rows, js, java = [], [], []
    for path in files:
        suffix = Path(path).suffix
        if suffix in {".js", ".cjs", ".mjs"}:
            js.append(path)
        elif suffix == ".java":
            java.append(path)
        else:
            source = (root / path).read_text(encoding="utf-8")
            if suffix == ".py":
                rows.extend(python_declarations(path, source))
            elif suffix in {".html", ".inc"}:
                rows.extend(template_declarations(path, source))
            elif suffix == ".css":
                header = re.match(r"\s*/\*(.*?)\*/", source, re.S)
                rows.append(record(path, "<stylesheet>", 1, source,
                                   header and header.group(1).strip()))
    rows.extend(javascript_declarations(root, js))
    rows.extend(java_declarations(root, java))
    return rows


def debt_key(row):
    """Identify an undocumented declaration by file, symbol and exact source digest."""
    return (row["path"], row["name"] + " " + row["digest"])


def debt_inventory(rows):
    """Count undocumented declarations, preserving duplicate identical callbacks."""
    return Counter(debt_key(row) for row in rows if not row["documented"])


def parse_inventory(data):
    """Decode a versioned debt inventory into its exact declaration multiset."""
    data = json.loads(data)
    if data["version"] != 1:
        raise ValueError("Unsupported documentation debt inventory")
    return Counter((file, entry) for file, entries in data["files"].items() for entry in entries)


def load_baseline(path):
    """Read the committed debt inventory from disk."""
    return parse_inventory(path.read_text(encoding="utf-8"))


def write_inventory(path, inventory):
    """Serialize a sorted multiset for review; the normal gate can only prune it."""
    files = {}
    for (file, entry), count in sorted(inventory.items()):
        files.setdefault(file, []).extend([entry] * count)
    path.write_text(json.dumps({"version": 1, "files": files}, indent=2, ensure_ascii=False) + "\n",
                    encoding="utf-8")


def violations(rows, baseline):
    """Return undocumented declarations not covered by the exact historical multiset."""
    remaining = baseline.copy()
    missing = []
    for row in rows:
        if row["documented"]:
            continue
        key = debt_key(row)
        if remaining[key]:
            remaining[key] -= 1
        else:
            missing.append(row)
    return missing


def self_test():
    """Exercise all parsers, strict change detection and duplicate debt accounting."""
    with tempfile.TemporaryDirectory(prefix="mnml-doc-gate-") as directory:
        root = Path(directory)
        fixtures = {
            "fixture.py": 'def good(x):\n    """Return x."""\n    return x\n\ndef old():\n    return 1\n',
            "fixture.js": '/** Return x. */\nconst good = x => x;\nfunction old() {return 1;}\nconst cb = [1].map(x => x);\n',
            "Fixture.java": 'class Fixture { /** Return x. */ int good(int x) {return x;} int old() {return 1;} }',
            "shared/templates/fixture.html": '{# Render text. #}\n{% macro good(x) %}{{ x }}{% endmacro %}\n{% macro old() %}x{% endmacro %}',
            "fixture.css": '/* Shared geometry. */\n.x {display:block;}',
        }
        for name, source in fixtures.items():
            path = root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(source)
        rows = scan(root, list(fixtures))
        baseline = debt_inventory(rows)
        assert sum(baseline.values()) == 5, rows
        assert not violations(rows, baseline)
        for file in ("fixture.py", "fixture.js", "Fixture.java"):
            original = (root / file).read_text()
            (root / file).write_text(original.replace("return 1", "return 2"))
            assert len(violations(scan(root, list(fixtures)), baseline)) == 1, file
            (root / file).write_text(original)
        (root / "fixture.js").write_text(fixtures["fixture.js"] + "\nconst another = [2].map(x => x);")
        assert violations(scan(root, list(fixtures)), baseline)
        (root / "fixture.js").write_text(fixtures["fixture.js"])
        (root / "fixture.py").write_text(fixtures["fixture.py"].replace("def old():\n", 'def old():\n    """Return one."""\n'))
        assert sum(debt_inventory(scan(root, list(fixtures))).values()) == 4
        assert not violations(scan(root, list(fixtures)), baseline)
    print("Documentation gate self-test passed")


def main():
    """Run the documentation gate; report legacy debt separately from new violations."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--list", action="store_true", help="List all remaining undocumented declarations")
    parser.add_argument("--prune", action="store_true", help="Remove resolved debt entries; never add exemptions")
    parser.add_argument("--self-test", action="store_true", help="Check parser and debt regression fixtures first")
    parser.add_argument("--baseline-ref", help="Git ref containing the accepted debt inventory; reject any added exemption")
    args = parser.parse_args()
    if args.self_test:
        self_test()
    rows = scan(args.root)
    baseline_path = args.root / "tests/documentation/debt.json"
    baseline = load_baseline(baseline_path)
    # Compare against an accepted base revision during review. A normal
    # working-tree edit may only remove entries from the checked-in inventory.
    ref = args.baseline_ref
    if ref is None:
        probe = subprocess.run(["git", "cat-file", "-e", "HEAD:tests/documentation/debt.json"],
                               cwd=args.root, capture_output=True)
        if probe.returncode == 0:
            ref = "HEAD"
    if ref is not None:
        accepted = parse_inventory(subprocess.check_output(
            ["git", "show", ref + ":tests/documentation/debt.json"], cwd=args.root, text=True))
        added = baseline - accepted
        if added:
            for (file, entry), count in added.items():
                print(f"UNAPPROVED DEBT ADDITION: {file}: {entry} ({count})", file=sys.stderr)
            return 1
    current = debt_inventory(rows)
    missing = violations(rows, baseline)
    totals = Counter()
    undocumented = Counter()
    for row in rows:
        suffix = Path(row["path"]).suffix
        language = {".py": "Python", ".js": "JavaScript", ".cjs": "JavaScript", ".mjs": "JavaScript",
                    ".java": "Java", ".html": "Jinja", ".inc": "Jinja", ".css": "CSS"}[suffix]
        totals[language] += 1
        undocumented[language] += not row["documented"]
        if args.list and not row["documented"]:
            print(f"{row['path']}:{row['line']}: {row['name']}")
    for language in sorted(totals):
        print(f"{language}: {totals[language] - undocumented[language]}/{totals[language]} documented; {undocumented[language]} outstanding")
    for row in missing:
        print(f"UNDOCUMENTED NEW/CHANGED: {row['path']}:{row['line']}: {row['name']}", file=sys.stderr)
    print(f"Legacy debt: {sum(current.values())}; new/changed undocumented: {len(missing)}")
    if missing:
        return 1
    if args.prune:
        write_inventory(baseline_path, current)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as error:
        print(error.stderr or str(error), file=sys.stderr)
        sys.exit(1)
