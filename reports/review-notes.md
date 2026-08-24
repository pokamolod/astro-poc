# AST-9 Team-lead Review Notes

Status remains **In review / На проверке**. The implementation is not marked Done because the original Placidus-cusp and house-classification acceptance criteria are not met.

## Independent-review denominator

Astronomy Engine's `160/160` result is based on 16 applicable exact-instant fixtures × 10 supported bodies. The two DST gaps have no valid instant; the two unknown-time inputs produce ranges. All 20 natal inputs are still exercised by the fixture suite.

## Unmet original acceptance criteria

- Placidus cusps do not meet the ≤ 0.05° golden threshold.
- 100% house classification cannot be claimed without accepted cusps.
- True Node and Chiron have no permissive accuracy-validated production implementation.
- ASC and houses are unavailable at `|latitude| >= 66°` in the selected path.

## Decisions required before Done

- **Should Whole Sign replace Placidus as the MVP product baseline?** Use Whole Sign for MVP, recorded as an intentional product decision. Status: `pending`.
- **Are True Node and Chiron excluded from MVP or moved to a follow-up task?** Exclude both from the first version and create follow-up scope if needed. Status: `pending`.
- **Is the |latitude| >= 66° angles/houses limitation accepted for MVP?** Document a clear product limitation or fund a separate validated implementation. Status: `pending`.

## Dependency posture

Astronomy Engine is the primary position engine. Circular is a narrow, replaceable adapter for validated ASC/MC and explicit Mean Node only; it is not the primary candidate and does not supply production planets, Chiron or Placidus cusps. Its permissive license does not remove the maintenance risk documented in `reports/engine-decision.md`.
