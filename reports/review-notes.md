# AST-9 Team-lead Review Notes

Status remains **In review / На проверке**. The implementation is not marked Done because the original Placidus-cusp and house-classification acceptance criteria are not met.

## Independent-review denominator

Astronomy Engine's planet-only `160/160` result is based on 16 applicable exact-instant fixtures × 10 planets. The production result is `192/192`: the same fixtures × 12 required bodies after adding Chiron and the selected node. The two DST gaps have no valid instant; the two unknown-time inputs produce ranges. All 20 natal inputs are still exercised by the fixture suite.

One payload selects exactly one node mode, so 192 = 16 × (10 planets + Chiron + one Node). The True and Mean runs each contain 192 checks, share 176 planet+Chiron checks, and produce 208 unique body/fixture checks in their union.

## AST-29 remediation

- Dedicated golden population: 38 exact-time fixtures (minimum 30), with 114/114 checks passing.
- Chiron interpolation evidence: 36/38 fixtures lie between five-year anchors; 36 are at least 365 days from the nearest anchor; exact anchor epochs: 0.
- Maximum diffs: True Node 0.003367°, Mean Node 0.004976°, Chiron 0.000175°.
- Mean Node provenance: IERS Conventions (2010), chapter 5, equation 5.43, independently transcribed from the published Ω equation. Swiss/AGPL source code is not used.
- Chiron provenance includes the exact Horizons query parameters, response markers, 42 anchor values and canonical checksum in the source and machine-readable report.

## Data-rights correction

NASA's general science-data guidance is not treated as a Horizons/JPL license. The pinned output and API documentation do not identify a dataset-specific reuse license, so the external-data release gate is **PENDING LEGAL REVIEW**. Attribution remains mandatory.

## AST-30 boundary

The `astro-facts-v0.2` contract layer passes every PoC propagation check: selected Node/Chiron, fact-source metadata, five Forecast horizons, Match/synastry roles, configurable aspects and Birth Chart position fields. The actual Ask, Forecast, Match and visual Birth Chart application consumers are not present in this repository, so downstream end-to-end status remains **NOT VERIFIED** and AST-30 remains open. See `reports/consumer-contracts.json`.

## Unmet original acceptance criteria

- Placidus cusps do not meet the ≤ 0.05° golden threshold.
- 100% house classification cannot be claimed without accepted cusps.
- ASC and houses are unavailable at `|latitude| >= 66°` in the selected path; this is an accepted fail-closed MVP limitation, not a pending product decision.

## Accepted product decisions and open release gates

- **What house system is the MVP default?** Accepted: use Whole Sign for MVP and activate Placidus only after a separate validation. Status: `implemented`.
- **Are True Node and Chiron excluded from MVP or moved to a follow-up task?** Engineering inclusion is accepted; Chiron commercial release remains blocked by the separate data-rights legal gate. Status: `implemented`.
- **How does MVP handle |latitude| >= 66°?** Accepted for MVP; a future polar-angle implementation requires separate validation. Status: `implemented`.
- **May the pinned Horizons-derived Chiron anchors ship commercially?** Keep attribution and obtain final legal review or written rights clarification before release. Status: `pending`.

## Dependency posture

Astronomy Engine is the primary position and propagation engine. Moonbound calculates both node modes and propagates Chiron from pinned JPL anchors. Circular is a narrow, replaceable adapter for validated ASC/MC only; it does not supply production planets, nodes, Chiron or Placidus cusps. Its permissive license does not remove the maintenance risk documented in `reports/engine-decision.md`.
