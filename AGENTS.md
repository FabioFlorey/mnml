# Repository instructions

- Follow [the mandatory code documentation standard](docs/CODE%20DOCUMENTATION.md):
  every new or changed function/method/constructor has a real language-specific
  documentation contract. Reusable UI templates and styles have component
  contracts. Retire legacy documentation debt; never add exemptions to bypass
  the gate.
- Use [COMPONENTS.md](docs/COMPONENTS.md), [VISUAL RULES.md](docs/VISUAL%20RULES.md),
  [ARCHITECTURE.md](docs/ARCHITECTURE.md) and [BEHAVIOR.md](docs/BEHAVIOR.md)
  as the canonical product contracts. Reuse shared components rather than
  introducing independent implementations.
- Update CHANGELOG.md on every pass; follow
  [RELEASE_GATES.md](docs/RELEASE_GATES.md) for verification and local APK upgrades.
  Use isolated synthetic test data; never alter personal data for tests.
- Keep the host filesystem clean. Never create disposable workspaces directly
  under /data or inside unrelated projects. Use scoped temporary directories
  with cleanup on success and failure. Retain only necessary, explicitly
  identified evidence or rollback material in one designated private archive;
  do not leave scattered copies, test databases, build indexes or logs.
  Never delete existing owner data or active workspaces as cleanup.
