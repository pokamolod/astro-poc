# AST-9 Team-lead Review Notes

Status remains **In review / На проверке**. The implementation is not marked Done because the original Placidus-cusp and house-classification acceptance criteria are not met.

## Independent-review denominator

Astronomy Engine's planet-only `160/160` result is based on 16 applicable exact-instant fixtures × 10 planets. The production result is `192/192`: the same fixtures × 12 required bodies after adding Chiron and the selected node. The two DST gaps have no valid instant; the two unknown-time inputs produce ranges. All 20 natal inputs are still exercised by the fixture suite.

## Unmet original acceptance criteria

- Placidus cusps do not meet the ≤ 0.05° golden threshold.
- 100% house classification cannot be claimed without accepted cusps.
- ASC and houses are unavailable at `|latitude| >= 66°` in the selected path.

## Decisions/status before Done

- **Should Whole Sign replace Placidus as the MVP product baseline?** Use Whole Sign for MVP, recorded as an intentional product decision. Status: `pending`.
- **Are True Node and Chiron excluded from MVP or moved to a follow-up task?** The earlier exclusion recommendation can be revisited after code/data-provenance review; no paid engine is required. Status: `implemented`.
- **Is the |latitude| >= 66° angles/houses limitation accepted for MVP?** Document a clear product limitation or fund a separate validated implementation. Status: `pending`.

## Dependency posture

Astronomy Engine is the primary position and propagation engine. Moonbound calculates both node modes and propagates Chiron from pinned JPL anchors. Circular is a narrow, replaceable adapter for validated ASC/MC only; it does not supply production planets, nodes, Chiron or Placidus cusps. Its permissive license does not remove the maintenance risk documented in `reports/engine-decision.md`.
