# AST-9 Engine Decision — Conditional Go

Selected path: **Whole Sign (W) default for MVP; Astronomy Engine 2.1.19 for ten planets/lunar state/gravity; Moonbound True/Mean Node; offline NASA/JPL Horizons JPL#171 Chiron anchors (1900–2105); Circular 1.1.0 only for validated ASC/MC; Placidus (P) selectable but fail-closed pending separate validation**.

The ten planets, Chiron, True Node and Mean Node are accuracy-validated, deterministic and offline at runtime. Whole Sign is the accepted MVP default, and the high-latitude fail-closed behavior is an accepted MVP limitation rather than a pending decision. The code path uses permissive software, but the pinned JPL/Horizons Chiron vectors do not yet have dataset-specific commercial rights clearance. The decision remains conditional because of that release gate, unvalidated selectable Placidus mode and AST-30 downstream verification.

| Gate | Type | Result | Evidence |
|---|---|---|---|
| Pinned runtime | hard | PASS | Node 24.19.0; ICU 78.3; tz 2026b |
| Fixture/schema suite | hard | PASS | 35 valid payloads; 0 invalid |
| Swiss golden integrity | hard | PASS | v2.10.3final; SHA-256 c44d29554927ad1ba44196b5b274904f012dacaa3b4797f7f4ae6a48618fc1c5 |
| Pinned Chiron data integrity | hard | PASS | 42 sorted anchors; SHA-256 456c46dfbb47bfd0eeddc636e134708d17c6c9484ac32e79f4d668b2da078c44 |
| AST-29 special-point golden suite | hard | PASS | 114/114 checks across 38 exact fixtures; 36 inter-anchor; 0 exact anchor epochs |
| Selected-path available accuracy | hard | PASS | 192/192 positions (16 exact-point fixtures × 12 bodies); max 0.004792° |
| Alternate Mean Node accuracy | hard | PASS | 16/16 Mean Node checks; max 0.004744° |
| Silent fallback | hard | PASS | The explicit Placidus reference run omits unsupported houses; no Whole Sign substitution is applied |
| Determinism | hard | PASS | 100 runs; 1 canonical hash |
| Warm performance | hard | PASS | P95 19.6466 ms ≤ 200 ms |
| Production dependency licenses | hard | PASS | 73 allowed packages; 0 review; 0 prohibited. External scientific data is evaluated by a separate release condition. |
| Full required capability coverage | condition | FAIL | Selectable Placidus remains incomplete; polar angles are an accepted fail-closed MVP limitation; True/Mean Node and Chiron pass engineering validation |
| Chiron external-data rights clearance | condition | FAIL | No dataset-specific license was identified for the pinned Horizons vectors; attribution and final legal review or written rights clarification are required before commercial release. |
| AST-30 downstream consumer integration | condition | FAIL | Engine contract passes; Ask/Forecast/Match/Birth Chart end-to-end consumers are not present in astro-poc and remain unverified. |

## Explicit capability gaps

- Placidus option: Circular exceeded the 0.05° cusp gate (up to 2.4702079°); P remains selectable but returns HOUSES_DISABLED_ACCURACY_GAP with no houses or fallback until separate validation.
- Accepted high-latitude MVP limitation: the Tromsø Circular ASC differed by about 180°; ASC/MC and houses are omitted at |latitude| >= 66°.
- Chiron range: the pinned offline state-vector set covers 1900-01-01 through 2105-01-01 TDB; dates outside fail closed with CHIRON_EPHEMERIS_RANGE_UNAVAILABLE.
- Chiron data rights: engineering provenance and attribution are pinned, but no dataset-specific commercial reuse license has been identified; final legal review or written clarification is required.

## Accepted MVP baseline

Whole Sign (`W`) is the accepted production default for MVP and is returned for exact inputs when ASC is validated. This is an explicit product decision, not a runtime fallback. Placidus (`P`) remains a selectable future mode, but is disabled until a separate cusp/house validation passes: it returns a partial payload with `HOUSES_DISABLED_ACCURACY_GAP`, `missing_facts: ["houses"]` and no Whole Sign substitution. At `|latitude| >= 66°`, ASC/MC and houses are omitted fail-closed; this limitation is accepted for MVP. True Node remains the node default, while Mean Node remains explicit.

## Product decisions and implementation status

| Decision | Current behavior | Team-lead recommendation | Status |
|---|---|---|---|
| What house system is the MVP default? | Whole Sign (W) is the default. Explicit Placidus (P) remains selectable but returns partial with HOUSES_DISABLED_ACCURACY_GAP and no houses or fallback. | Accepted: use Whole Sign for MVP and activate Placidus only after a separate validation. | implemented |
| Are True Node and Chiron excluded from MVP or moved to a follow-up task? | True Node, Mean Node and Chiron now have separate offline production implementations and pass every applicable golden check; node mode is always explicit. | Engineering inclusion is accepted; Chiron commercial release remains blocked by the separate data-rights legal gate. | implemented |
| How does MVP handle \|latitude\| >= 66°? | The accepted MVP behavior is fail-closed: ASC, MC and houses are omitted and no alternate system is substituted. | Accepted for MVP; a future polar-angle implementation requires separate validation. | implemented |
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
- Placidus can be activated only after a permissive implementation passes a separate cusp and house-classification validation.
- High-latitude output remains fail-closed for MVP; a later polar-angle implementation must pass the same golden gates before activation.
- AST-30 Ask, Forecast, Match, aspects and Birth Chart consumers remain **NOT VERIFIED** end to end.
