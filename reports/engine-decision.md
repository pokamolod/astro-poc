# AST-9 Engine Decision — Conditional Go

Selected path: **Astronomy Engine 2.1.19 for ten planets; Circular 1.1.0 only for validated ASC/MC and explicit Mean Node; Whole Sign is explicit opt-in only, not the AST-9 default**.

The core ten-planet calculation path is accurate, deterministic, fast and permissively licensed. The decision is conditional because full `astro-facts-v0.1` coverage is not available without weakening the agreed gates.

| Gate | Type | Result | Evidence |
|---|---|---|---|
| Pinned runtime | hard | PASS | Node 24.19.0; ICU 78.3; tz 2026b |
| Fixture/schema suite | hard | PASS | 35 valid payloads; 0 invalid |
| Swiss golden integrity | hard | PASS | v2.10.3final; SHA-256 c44d29554927ad1ba44196b5b274904f012dacaa3b4797f7f4ae6a48618fc1c5 |
| Selected-path available accuracy | hard | PASS | 160/160 positions (16 exact-point fixtures × 10 bodies); max 0.004792° |
| Silent fallback | hard | PASS | High-latitude Placidus output is omitted; no alternative system is substituted |
| Determinism | hard | PASS | 100 runs; 1 canonical hash |
| Warm performance | hard | PASS | P95 16.8423 ms ≤ 200 ms |
| Production dependency licenses | hard | PASS | 73 allowed; 0 review; 0 prohibited |
| Full required capability coverage | coverage | FAIL | True Node, Chiron, Placidus houses and polar angles remain incomplete |

## Explicit capability gaps

- True Node: no permissive accuracy-validated implementation; Mean Node is not substituted.
- Chiron: Circular differed from Swiss by up to 2.4741025° and is disabled.
- Placidus cusps: Circular exceeded the 0.05° gate (up to 2.4702079°) and houses are disabled.
- Polar angles: the Tromsø Circular ASC differed by about 180°; ASC/MC are omitted at |latitude| >= 66°.

## Baseline clarification

AST-9 has **not** silently switched the production default from Placidus to Whole Sign. Placidus and True Node remain the requested defaults. When the selected adapter cannot provide them, the payload records warnings and `missing_facts`; Whole Sign and Mean Node are returned only after an explicit option. Adopting Whole Sign as the MVP baseline is a product decision, not an engine fallback.

## Product decisions pending review

| Decision | Current behavior | Team-lead recommendation | Status |
|---|---|---|---|
| Should Whole Sign replace Placidus as the MVP product baseline? | Placidus remains requested by default; unsupported houses are explicit missing facts. Whole Sign requires an explicit option. | Use Whole Sign for MVP, recorded as an intentional product decision. | pending |
| Are True Node and Chiron excluded from MVP or moved to a follow-up task? | Both are omitted with warnings and missing_facts; Mean Node is never substituted for True Node. | Exclude both from the first version and create follow-up scope if needed. | pending |
| Is the \|latitude\| >= 66° angles/houses limitation accepted for MVP? | ASC, MC and houses are omitted; no silent fallback is used. | Document a clear product limitation or fund a separate validated implementation. | pending |

## Maintenance risk

- **circular-natal-horoscope-js@1.1.0 — high:** The package declares a legacy CommonJS-era stack (moment ^2.24.0, moment-timezone ^0.5.26, tz-lookup ^6.1.24; the lockfile resolves 2.30.1, 0.5.48 and 6.1.25). A permissive Unlicense result is not evidence of active maintenance. Mitigation: Keep Circular isolated behind a narrow adapter, do not use it for planets/houses, and replace or revalidate it before broad production use.

## Production rules

- Swiss Ephemeris remains local reference-only; its values are never copied into production output.
- Circular planet, Chiron and Placidus-cusp output is not used by the selected path.
- Astronomy Engine passed its position gate, so the Skyfield/JPL fallback was not needed in this cycle.
- No hidden house-system, mean-node or approximate-time substitution is permitted.
- Advance beyond Conditional Go only after a permissive True Node + Chiron + house implementation passes the same golden gates.
