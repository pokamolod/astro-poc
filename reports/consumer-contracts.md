# AST-30 Consumer Contract Propagation

Contract layer: **PASS**. Downstream end-to-end: **NOT VERIFIED**. AST-30 overall gate: **OPEN**.

| Contract check | Result |
|---|---|
| natal_true_node_and_chiron | PASS |
| natal_mean_node_and_chiron | PASS |
| fact_source_metadata | PASS |
| forecast_all_horizons | PASS |
| match_both_subjects | PASS |
| aspects_include_special_points | PASS |
| special_point_orbs_configurable | PASS |
| birth_chart_position_fields | PASS |

| Consumer | Engine contract | Product consumer | Evidence |
|---|---|---|---|
| Ask | verified | not-present-in-astro-poc | Natal astro-facts-v0.2 contains the selected Node and Chiron with source/version/uncertainty metadata; the Ask application consumer is outside this repository. |
| Forecast | verified | not-present-in-astro-poc | All five frozen transit horizons contain the selected Node and Chiron; the product Forecast consumer is outside this repository. |
| Match | verified | not-present-in-astro-poc | Synastry carries the selected Node and Chiron for both subject roles without symmetric duplication; the product Match consumer is outside this repository. |
| Aspects | verified | not-present-in-astro-poc | Natal, transit and cross-chart aspect functions accept special points; a separate configurable special-point orb profile is regression-tested. |
| Birth Chart | verified | not-present-in-astro-poc | The payload exposes id, sign, longitude, degree-in-sign, house/null, retrograde and fact-source metadata; the visual Birth Chart renderer is outside this repository. |

The PoC proves that `astro-facts-v0.2` carries the selected Node and Chiron through natal, five transit horizons, synastry and configurable aspects. It does not contain the actual Ask, Forecast, Match or visual Birth Chart application modules, so it cannot claim end-to-end delivery.

## Remaining work

- Wire astro-facts-v0.2 into the real Ask consumer and add an end-to-end assertion.
- Wire transit special points into the real Forecast consumer and add an end-to-end assertion.
- Wire synastry special points into the real Match consumer and add an end-to-end assertion.
- Render Node/Chiron in the real Birth Chart and verify direction, nullable house and unknown-time states.
- Run downstream schema/migration regression tests in the main application repository.
