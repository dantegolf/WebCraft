# Component-first: source code before imagination

The installed `components.json` in an app is shadcn's config. `docs/webcraft/components.json` is WebCraft's independent source ledger. Do not confuse them. `webcraft.config.json` controls scan roots, approved external registries and justified exact-path exceptions.

## Order

1. Look at local components, story/demo states and token files. If suitable, reuse them and register any pre-existing unrecorded primitive with source and license. Never create a second Button to fix a one-page style mismatch. If an exact registry component was installed previously, use its existing API and styles.
2. Look at shadcn MCP's available registries and use search. Official registry is enabled by default. External sources require explicit review of namespace, HTTPS JSON template, license, dependencies and actual API; add the same namespace/template to `components.json` and `webcraft.config.json` registries (objects `{name,url,license}`). Never store tokens in either file. Use only registries that permit your project usage. Candidates: Origin UI, 21st.dev, Magic UI, Tailark, Aceternity UI, React Bits, Motion Primitives, shadcnblocks.com. Some are not shadcn-compatible or are paid; a candidate is not an approved registry. Use `WC registry list` and `WC registry enable --name magic-ui --license "reviewed item terms" --approve` for documented namespaces. The catalog also records manual sources. For 21st.dev use its official CLI search/get or the provider’s source preview and exact install command; verify license and compatibility. For non-registry source, inspect and import lawful code manually, save the unmodified reviewed source under `.webcraft/sources/`, copy it into the app, and register it with `--kind imported --source HTTPS_URL --upstream-file .webcraft/sources/FILE --file APP_FILE --license LICENSE --reason REASON --approve`. The hashes must match before adaptation. Review source, not a screenshot. Avoid private registry responses in tracked receipts.
3. Use this repeatable CLI (from app root, short alias WC denotes `node .webcraft/runtime/bin/webcraft.mjs`):

```text
WC component search --id button --query button
WC component preview --id button --item button
WC component install --id button --item button --file src/components/ui/button.tsx --license MIT --reason "Shared action primitive" --primitive --approve
WC component audit
```

The preview calls `shadcn view` (source) and `shadcn add --dry-run` (planned changes); review output before install. `--approve` is an explicit approval flag, not proof of human consent by itself. Agent must obtain authorization where required. `install` checks preview/search receipt hashes, rejects existing target files and does not request overwrite. It verifies files actually exist after install, stores content SHA-256, command results, source item and license. Read the actual diff: shadcn may also add helper/dependency files, and package scripts may run. Register dependency primitives separately. Do not invoke arbitrary URL or script strings from untrusted sources. If no suitable component exists, record actual successful searches with meaningful query variants and alternatives. Add bespoke source only for real product-specific needs, then register:

```text
WC component search --id pizza-builder --query "product customization" --query "option selector"
WC component record --id pizza-builder --kind custom --source internal --file src/components/commerce/pizza-builder.tsx --license internal --reason "No equivalent domain composition; uses registered dialog and controls" --approve
```

Existing code:

```text
WC component record --id existing-button --kind existing --source https://ui.shadcn.com/docs/components/button --file src/components/ui/button.tsx --license MIT --reason "Verified previously installed primitive" --primitive
```

Record existing as `existing`, not registry-install proof. It must match the initial source inventory captured by init. A new handcrafted file cannot be registered as pre-existing; import reviewed original code or use the custom path. If provenance is unknown state it honestly, do not claim MIT/source you cannot verify. For deliberate edits to approved source, review git diff, get approval and run:

```text
WC component accept-change --id existing-button --reason "Approved shared focus-state fix" --approve
```

## Enforcement and limits

The AST gate checks raw JSX/React.createElement interactive tags outside explicitly registered primitives, unregistered files in configured `components/ui` roots, missing evidence, missing files, duplicate ownership, content hash drift and registry install receipts. It is intentionally conservative: it cannot prove that every possible component was searched, detect all custom button-like divs, prove licensing, or validate a forged receipt. Static findings plus visible comparison and code review are necessary. Never bypass it by moving a component to an unscanned path, renaming tags or blanket exceptions. Exact-path exceptions must name tags and reason; avoid exceptions for whole folders. In an existing app initially register established primitives and document unavoidable native controls.

Use theme variables and a small set of approved variants. Build a component catalog with project Storybook if installed; otherwise create a local design-system route showing default, hover, focus, disabled, loading, error and selected states with stable test data. Include it in `visual.routes`. Storybook setup is optional and project-specific; it is not installed silently by WebCraft.

For approved design plans, set `requiredUsages` in `webcraft.config.json`, e.g. `[{"path":"src/app/page.tsx","component":"button"}]`. The AST check resolves the import via tsconfig, then requires direct JSX usage of that registered component. Prefer direct imports; barrel exports and dynamic aliases require manual review rather than silently claiming verified coverage.
