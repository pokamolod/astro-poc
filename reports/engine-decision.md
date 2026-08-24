# AST-9 Engine Decision — Conditional Go

Selected path: **Astronomy Engine 2.1.19 for ten planets/lunar state/gravity; Moonbound True/Mean Node; offline NASA/JPL Horizons JPL#171 Chiron anchors (1900–2105); Circular 1.1.0 only for validated ASC/MC; Whole Sign remains explicit opt-in**.

The ten planets, Chiron, True Node and Mean Node are accuracy-validated, deterministic and offline at runtime. The code path uses permissive software, but the pinned JPL/Horizons Chiron vectors do not yet have dataset-specific commercial rights clearance. The decision remains conditional because of that release gate plus the Placidus and polar-angle gaps.

| Gate | Type | Result | Evidence |
|---|---|---|---|
| Pinned runtime | hard | PASS | Node 24.19.0; ICU 78.3; tz 2026b |
| Fixture/schema suite | hard | PASS | 35 valid payloads; 0 invalid |
| Swiss golden integrity | hard | PASS | v2.10.3final; SHA-256 c44d29554927ad1ba44196b5b274904f012dacaa3b4797f7f4ae6a48618fc1c5 |
| Pinned Chiron data integrity | hard | PASS | 42 sorted anchors; SHA-256 456c46dfbb47bfd0eeddc636e134708d17c6c9484ac32e79f4d668b2da078c44 |
| AST-29 special-point golden suite | hard | PASS | 114/114 checks across 38 exact fixtures; 36 inter-anchor; 0 exact anchor epochs |
| Selected-path available accuracy | hard | PASS | 192/192 positions (16 exact-point fixtures × 12 bodies); max 0.004792° |
| Alternate Mean Node accuracy | hard | PASS | 16/16 Mean Node checks; max 0.004744° |
| Silent fallback | hard | PASS | High-latitude Placidus output is omitted; no alternative system is substituted |
| Determinism | hard | PASS | 100 runs; 1 canonical hash |
| Warm performance | hard | PASS | P95 24.0934 ms ≤ 200 ms |
| Production dependency licenses | hard | PASS | 73 allowed packages; 0 review; 0 prohibited. External scientific data is evaluated by a separate release condition. |
| Full required capability coverage | condition | FAIL | Placidus houses and polar angles remain incomplete; True/Mean Node and Chiron now pass |
| Chiron external-data rights clearance | condition | FAIL | No dataset-specific license was identified for the pinned Horizons vectors; attribution and final legal review or written rights clarification are required before commercial release. |
| AST-30 downstream consumer integration | condition | FAIL | Engine contract passes; Ask/Forecast/Match/Birth Chart end-to-end consumers are not present in astro-poc and remain unverified. |

## Explicit capability gaps

- Placidus cusps: Circular exceeded the 0.05° gate (up to 2.4702079°) and houses are disabled.
- Polar angles: the Tromsø Circular ASC differed by about 180°; ASC/MC are omitted at |latitude| >= 66°.
- Chiron range: the pinned offline state-vector set covers 1900-01-01 through 2105-01-01 TDB; dates outside fail closed with CHIRON_EPHEMERIS_RANGE_UNAVAILABLE.
- Chiron data rights: engineering provenance and attribution are pinned, but no dataset-specific commercial reuse license has been identified; final legal review or written clarification is required.

## Baseline clarification

AST-9 has **not** silently switched the production default from Placidus to Whole Sign. True Node remains the default and is now returned; Mean Node remains an explicit option. Unsupported Placidus houses are recorded in warnings and `missing_facts`; Whole Sign is returned only after an explicit option. Adopting Whole Sign as the MVP baseline is still a product decision, not an engine fallback.

## Product decisions and implementation status

| Decision | Current behavior | Team-lead recommendation | Status |
|---|---|---|---|
| Should Whole Sign replace Placidus as the MVP product baseline? | Placidus remains requested by default; unsupported houses are explicit missing facts. Whole Sign requires an explicit option. | Use Whole Sign for MVP, recorded as an intentional product decision. | pending |
| Are True Node and Chiron excluded from MVP or moved to a follow-up task? | True Node, Mean Node and Chiron now have separate offline production implementations and pass every applicable golden check; node mode is always explicit. | The earlier exclusion recommendation can be revisited after code/data-provenance review; no paid engine is required. | implemented |
| Is the \|latitude\| >= 66° angles/houses limitation accepted for MVP? | ASC, MC and houses are omitted; no silent fallback is used. | Document a clear product limitation or fund a separate validated implementation. | pending |
| May the pinned Horizons-derived Chiron anchors ship commercially? | The runtime is offline and attribution is pinned, but the dataset-specific rights status is unresolved. | Keep attribution and obtain final legal review or written rights clarification before release. | pending |

## Maintenance risk

- **circular-natal-horoscope-js@1.1.0 — high:** The package declares a legacy CommonJS-era stack (moment ^2.24.0, moment-timezone ^0.5.26, tz-lookup ^6.1.24; the lockfile resolves 2.30.1, 0.5.48 and 6.1.25). A permissive Unlicense result is not evidence of active maintenance. Mitigation: Keep Circular isolated behind a narrow ASC/MC adapter, do not use it for planets/nodes/Chiron/houses, and replace or revalidate it before broad production use.

## Production rules

- Swiss Ephemeris remains local reference-only; its values are never copied into production output.
- Circular planet, Chiron and Placidus-cusp output is not used by the selected path.
- Chiron uses pinned NASA/JPL Horizons JPL#171 state-vector anchors and Astronomy Engine gravity propagation; runtime performs no network request.
- The general NASA science-data guidance is not treated as an automatic license for the Horizons vectors. Attribution and final legal review or written rights clarification are required before commercial release.
- True Node comes from the Moon's instantaneous orbital plane; Mean Node comes from an independent TT polynomial. Neither is substituted for the other.
- No hidden house-system, mean-node or approximate-time substitution is permitted.
- Advance beyond Conditional Go only after a permissive Placidus/polar-angle implementation passes the same golden gates.
