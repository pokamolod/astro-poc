# AST-9 Accuracy Report

Reference: Swiss Ephemeris swetest v2.10.3final, binary SHA-256 `c44d29554927ad1ba44196b5b274904f012dacaa3b4797f7f4ae6a48618fc1c5`. The reference is local-only and never contributes values to production payloads.

Thresholds: positions ≤ 0.01°, ASC/MC/cusps ≤ 0.05°, sign/retrograde/house/aspect classification = 100%.

The Swiss AST-9 golden dataset is Placidus, so adapter accuracy rows intentionally use an explicit `house_system: "P"` request. This does not change the accepted product default: normal MVP payloads use Whole Sign (`W`). The production `P` path remains selectable and returns houses fail-closed.

| Adapter | House request | Position checks | Max diff ° | Signs | Retrograde | Aspects | Claimed angles/houses | Required position coverage |
|---|---:|---:|---:|---|---|---|---|---|
| circular-natal-horoscope-js (true node) | P | 174/192 | 2.474102 | pass | pass | fail | fail | fail |
| astronomy-engine (true node) | P | 160/160 | 0.004792 | pass | pass | pass | n/a | fail |
| moonbound-conditional-v0.2 (true node) | P | 192/192 | 0.004792 | pass | pass | pass | pass | pass |
| moonbound-conditional-v0.2 (mean node) | P | 192/192 | 0.004792 | pass | pass | pass | pass | pass |

## Why the reports contain 160 and 192 checks

- The suite contains 20 natal fixtures in total.
- Point-longitude golden comparisons apply to 16 fixtures.
- Astronomy Engine alone covers ten planets: 16 × 10 = 160 checks.
- The production path adds Chiron and the explicitly selected node: 16 × 12 = 192 required checks.
- Therefore `192/192` describes one selected-node run, not a simultaneous 13-body payload. The True Node run has 192 checks and the Mean Node run has 192 checks.
- Across both modes, 176 planet+Chiron checks overlap. The union is 192 + 192 - 176 = **208 unique body/fixture checks**.
- Two DST-gap fixtures are expected normalization failures and therefore have no UTC instant to compare.
- Two unknown-time fixtures produce day-range uncertainty facts, not a single point longitude.
- All 20 natal fixtures still participate in the fixture/schema/edge-case suite. The four exclusions apply only to the point-accuracy denominator.

## Findings

- Astronomy Engine passed all 160 available planet checks; maximum longitude difference was 0.004792°.
- Moonbound True Node passed 16/16 with maximum difference 0.002402°; Mean Node passed 16/16 with maximum difference 0.004744°.
- Offline JPL-seeded Chiron passed 16/16 with maximum difference 0.000080°; retrograde classification matched every fixture.
- The dedicated AST-29 suite separately passed 114/114 True Node/Mean Node/Chiron checks across 38 exact-time fixtures; 36 fixtures lie between Chiron anchors and none is an exact anchor epoch.
- Circular failed position checks for: chiron, moon. Its maximum position difference was 2.474102°.
- Circular Placidus cusps reached a maximum difference of 2.470208°, above the 0.05° gate.
- Production ASC/MC values that are returned have a maximum difference of 0.023175°. Polar angles are omitted after the Tromsø ASC failure; no correction is inferred from Swiss.
- Production returns Chiron plus the selected True or Mean Node. Whole Sign is the accepted MVP default and is returned for exact inputs with a validated ASC.
- Explicit Placidus remains selectable, returns `HOUSES_DISABLED_ACCURACY_GAP`, publishes no houses and never substitutes Whole Sign.
- At `|latitude| >= 66°`, default Whole Sign fails closed because the required ASC/MC are not validated: angles and houses are omitted, with no polar correction or alternate house system inferred.

Machine-readable fixture-level results are in `reports/accuracy.json`.
