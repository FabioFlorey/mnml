# Code documentation standard

Approved 2026-12-07. This is a mandatory source-code contract across mnml,
including first-party production, build, verification and test code.

## Mandatory rule

Every function, method, constructor and reusable component must explain its
contract at the declaration. New or modified functions must be documented
before a change is accepted. Do not copy the signature into prose, narrate
individual statements, manufacture references, or use TODO text as a
docstring. Update the documentation when behavior, parameters, ownership,
exceptions or limitations change. Review documentation for accuracy, not
just presence.

Use a concise one-line docstring for a genuinely simple function whose
contract is fully explained in that line. For nontrivial functions use the
full applicable sections below. Python docstrings are the first statement
of the function, not an ordinary comment. Use type annotations for new
Python APIs when the types can be stated accurately.

## Python: Google-style docstrings

Start with a short summary in the imperative voice; do not add a redundant
"Description:" heading. The remaining sections are indented at the same
level, with their entries indented one level.

```python
def within_range(value: int, lower: int, upper: int) -> bool:
    """Determine whether a value falls within an inclusive range.

    Args:
        value: Integer to evaluate.
        lower: Inclusive lower bound.
        upper: Inclusive upper bound.

    Returns:
        True if the value is within the specified range.

    Purpose:
        Validate input before passing it to a bounded operation.

    Raises:
        ValueError: If the lower bound exceeds the upper bound.

    Examples:
        >>> within_range(5, 0, 10)
        True
        >>> within_range(15, 0, 10)
        False
    """
    if lower > upper:
        raise ValueError("Invalid boundaries")
    return lower <= value <= upper
```

| Section | Rule |
| --- | --- |
| Opening summary | Always; explain observable behavior and responsibility. |
| Args | Document meaningful parameters, units, defaults and accepted values. In a simple one-line docstring, the line may cover the whole contract. |
| Returns / Yields | Describe meaningful results, sentinel values, iterator lifetime and ownership. |
| Purpose | Add when architectural intent is not clear from the behavior. |
| Raises | Describe exceptions callers must handle, including validation failure. |
| Examples | Include representative inputs/outputs for nontrivial reusable functions. |
| References | Link real internal source/specification paths, component rules or external standards when relevant. |
| Side effects | Explain writes, transaction ownership, hardware/network use, permission changes and lifecycle. |
| Limitations | Document units, ranges, bounded buffers, platform support, cancellation, security and other relevant boundaries. |

Avoid empty sections. Do not claim that a function performs an operation it
does not perform. For side-effecting code, document who owns persistence
and cleanup. A description is not a substitute for tests.

## Language conventions

| Language | Required construction |
| --- | --- |
| Python | Actual docstrings for every named def/async def, including nested/private/test functions. |
| JavaScript | JSDoc immediately before a function, method, arrow/callback or its owning single declaration/property. Use @param, @returns, @throws and explanatory text where applicable. |
| Java | Javadoc immediately before each explicit method/constructor, including overrides and callbacks implemented as methods. Use @param, @return, @throws where applicable. |
| C/C++ | Doxygen-style /** ... */ on each named function; describe parameters, return/error convention, memory and resource ownership as applicable. |
| CSS | A file/component responsibility and usage contract; document nonobvious component states, shared tokens, overrides, and generated regions. Do not repeat every selector. |
| Jinja | Non-rendered {# ... #} contract on reusable includes and each macro, immediately before its declaration. Explain inputs, caller blocks, DOM hooks and owning JS/CSS; do not introduce user-visible help text. |

Named functions are preferred for logic that needs a reusable contract.
Python/Java/C++ lambda syntax cannot carry a normal declaration docstring;
document their responsibility at the enclosing declaration or adjacent
comment, and extract nontrivial lambdas into named, documented functions.
JavaScript inline callbacks can carry their own JSDoc, including a one-line
contract for simple callbacks. Generated code is documented at the generator
and input contract; do not hand-edit generated files or vendored sources.

Useful references: [Google Python Style Guide](https://google.github.io/styleguide/pyguide.html#38-comments-and-docstrings),
[JSDoc](https://jsdoc.app/), [Javadoc](https://docs.oracle.com/en/java/javase/17/docs/specs/javadoc/doc-comment-spec.html),
[Doxygen](https://www.doxygen.nl/manual/docblocks.html),
[COMPONENTS.md](COMPONENTS.md), [ARCHITECTURE.md](ARCHITECTURE.md),
[BEHAVIOR.md](BEHAVIOR.md).

## Verification and migration

The documentation gate is mandatory for implementation reviews and release
candidates. It uses Python AST, pinned Acorn and the JDK's Java syntax tree
and DocTrees APIs; no project modules are imported/executed, and no user
database is opened. Reusable Jinja macro/include and CSS file contracts
are checked. Native C/C++, embedded script strings/inline HTML JavaScript,
lambda commentary, semantic quality and the completeness of sections
require source review; these are not claimed as automated checks.

Host-only requirements: Python 3, Node/npm and a JDK 17 or newer. Install
the pinned parser separately; it is not an Android or web runtime dependency.

```sh
npm ci --prefix tests/documentation --ignore-scripts
python3 tests/verify.py --tier documentation --out /tmp/mnml-docs
python3 tests/documentation/check.py --list
```

The unfiltered all-tier verification includes the gate. Focused runtime
tiers remain available for independent tests.

Historical omissions are recorded in `tests/documentation/debt.json` as
a multiset of file, declaration name and exact source SHA-256, not as
blanket exemptions. An edited undocumented declaration or an additional
identical callback fails. Moving an unchanged declaration within the same
file does not by itself clear debt. Changes to nested declarations can
also require documenting an enclosing callable. The inventory is
development-only; it must not enter the APK or HTTP asset allowlist.

Whenever documenting existing debt, use:

```sh
python3 tests/documentation/check.py --prune
```

Prune only removes resolved entries; it never creates exemptions. During
review use `--baseline-ref <accepted-base-commit>` to verify that no new
entries were added relative to the accepted base. Ordinary working-tree
checks compare with HEAD when that inventory exists. Never regenerate
the inventory to bypass a violation. New/changed undocumented declarations
are not accepted. The initial legacy backlog must shrink over subsequent
implementation passes; a passing gate means no newly admitted debt, not
that every historic function is already documented.
