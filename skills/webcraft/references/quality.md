# Quality gates and visual regression

Start the target app locally, typically `npm run dev`. Set `visual.baseURL`, `routes`, and expected states in `webcraft.config.json`. Use realistic stable test data and no real payments, orders, credentials or customer information. Configure a component-catalog route if possible. Each route is a state, so use distinct IDs for initial/cart-open/checkout states. Example:

```json
{
  "id": "cart-open",
  "path": "/menu",
  "readySelector": "[data-testid=menu-ready]",
  "steps": [{"action":"click","selector":"[data-testid=add-pizza]"},{"action":"click","selector":"[data-testid=open-cart]"},{"action":"text","selector":"[data-testid=cart-count]","value":"1"}],
  "assertVisible": ["[data-testid=cart]"],
  "mask": [],
  "snapshot": true
}
```

Desktop and mobile are both mandatory. Use `selector` for a component screenshot, otherwise full-page. Supported steps: click, fill, press, hover, visible, text. The runner checks HTTP success, visible ready state, expected elements, uncaught page errors, horizontal overflow, and screenshot differences. Masks are for genuinely nondeterministic content only. Use consistent browser/OS/font versions for snapshots; pixel differences across platforms require review. Create baselines only after inspecting approved design:

```text
node .webcraft/runtime/bin/webcraft.mjs visual --update --approve
node .webcraft/runtime/bin/webcraft.mjs visual
node .webcraft/runtime/bin/webcraft.mjs gate
```

No snapshot auto-update in gate. `gate --static` still checks code and architecture but explicitly skips visuals and exits incomplete. Default gate runs audit, lint, typecheck, build, optional test/build-storybook scripts if present, deslop with JSON output, then Playwright. Gate exit status: 0 pass; 1 findings/test failures; 2 blocked/incomplete. Setup exit 0 only when all configured steps pass; 2 blocked, 3 skipped. An empty route or coverage of home alone is not a full business test. Add meaningful workflows and verify functional logic independently. No performance/WCAG/security certification; audit accessibility, auth, payments, data validation and backend integration separately.

For existing architecture debt, run `deslop-please --lang ts --json` first; read findings. A human-reviewed initial allowlist can be created with `deslop-please --lang ts --update-allow .deslop-please.allow` from target root and committed after review. Set `architecture.allowFile` to `.deslop-please.allow`. The gate runs `--allow` without changing the file. Do not baseline new findings, automatically change approved hashes, or set `architecture.required:false` merely to make green status. Vendor code or framework-required patterns may need a documented exception, not destructive refactoring.
