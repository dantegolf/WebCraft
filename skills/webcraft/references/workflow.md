# Mode matrix and handoffs

| Stage | original-design | exact-clone (owned/authorized) | polish |
|---|---|---|---|
| Preflight | project + scope | rights + route map | preserve existing behavior |
| Research | Awwwards catalog if permitted; Cloner inspection | Cloner source states, Awwwards supplemental | only needed references |
| Component plan | approved registry/variants first | reuse primitive when it can match actual look, otherwise documented custom | preserve local components |
| Implementation | original content and composition | local editable code; scoped routes | small approved changes |
| Unslop | selective guidance | audit only | apply bounded polish |
| Architecture | deslop + type/lint/build | same | baseline debt only if reviewed |
| Visual | approved local baseline + local scenarios | matching source and local state comparisons + local baseline | before/after + existing scenarios |
| Handoff | provenance, test evidence, residual issues | remaining divergence + rights | before/after changes and behavior |

## Evidence conventions

- `docs/webcraft/brief.md`: scope, mode, permissions, desktop/mobile states, target pages, acceptance criteria, constraints.
- `docs/webcraft/references.md`: source URL, date, qualities adopted, rights/limitations, screenshot location (private captures should stay ignored in `.webcraft/`). For Awwwards catalog use only within its permitted purpose and terms; for commercial work verify authorization or skip catalog.
- `docs/webcraft/design-system.md`: tokens, typography, spacing, colors, component API and variants, why selected. Do not change global brand decisions ad hoc.
- `docs/webcraft/components.json` + evidence receipts: actual source files, hash, registry item, license, reason. Source code from restricted registries may need redaction or private storage; don't publish without license review. No credentials in docs.
- `tests/webcraft/baselines`: user-approved golden screenshots of local test fixture with no personal data. Do not compare against an unapproved new screenshot.
- `.webcraft/gate-report.json`: real statuses and commands, private logs; CI should archive after review or keep private.

## Conflict precedence

User-approved scope and brand; legal rights; preserved functionality and accessibility; actual installed component contract; source fidelity in exact-clone; design-system consistency; stylistic preferences. A user-approved accessibility change to a replica is disclosed rather than silently made. Unslop does not override source fidelity or approved controls. deslop does not override upstream license or framework-required architecture. Never claim source behavior from a static screenshot. Never claim `verify_build` measures pixels: use matched captures to inspect visible differences.

For exact-clone reference comparisons capture source and local pages at same viewport, device scale, fonts, scroll position and interaction state. Track unresolved states, timings, image rights, and unavailable behavior. Third-party sites are evidence, not test targets for real purchases, logins, bypasses, scraping at scale, or writes. Local test scripts may only use the local mock/staging fixture; local code must not forward real transactions.
