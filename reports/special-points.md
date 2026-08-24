# AST-29 True Node, Mean Node and Chiron Validation

The independent AST-29 suite contains **38 exact-time golden fixtures** (minimum 30). All three facts pass the 0.01° longitude gate. True Node and Mean Node remain separate facts; each production calculation selects exactly one node mode.

| Fact | Checks | Passed | Max diff ° | Signs | Retrograde |
|---|---:|---:|---:|---:|---:|
| True Node | 38 | 38 | 0.003367 | 38/38 | 38/38 |
| Mean Node | 38 | 38 | 0.004976 | 38/38 | 38/38 |
| Chiron | 38 | 38 | 0.000175 | 38/38 | 38/38 |

Total: **114/114** raw special-point checks. Gate: **PASS**.

## Chiron interpolation coverage

- 36/38 fixtures (94.7%) lie near midpoints between the five-year anchors.
- 36/38 fixtures are at least 365 days from the nearest anchor.
- Exact anchor epochs: 0; range-boundary fixtures: 2.
- Time coverage: 21 historical, 5 current, 12 future; 9 IANA timezones.

Every fixture row in `reports/special-points.json` records its previous/next anchor, distance to the nearest anchor, expected and actual longitude, raw angular diff, sign and retrograde result.

## Why 192 is correct for one run, and 208 across both modes

Each production payload selects exactly one node mode: 10 planets + Chiron + True Node or Mean Node = 12 bodies, so 16 × 12 = 192 checks per run. Across both runs, the 176 planet+Chiron checks overlap; 192 + 192 - 176 = 208 unique body/fixture checks.

## Runtime models

- **True Node:** Osculating ascending node of the instantaneous geocentric lunar orbit on the true ecliptic of date. Cross product of Astronomy Engine GeoMoonState position/velocity after EQJ→ECT rotation.
- **Mean Node:** Mean longitude of the lunar ascending node; short-period oscillations are intentionally averaged out. IERS Conventions (2010), equation 5.43, independently transcribed from the published Ω polynomial; never substituted for True Node. Source: https://iers-conventions.obspm.fr/content/chapter5/icc5.pdf. Swiss source code and Swiss outputs are not used by the runtime implementation.
- **Chiron:** Nearest pinned heliocentric JPL anchor + Astronomy Engine GravitySimulator in ≤5-day steps + light-time/aberration correction. The 42 anchors cover JD TDB 2415020.5–2489895.5; outside that range the engine fails closed.

Chiron engineering provenance: NASA/JPL Horizons API 1.2, JPL#171, DE441, canonical anchor SHA-256 `456c46dfbb47bfd0eeddc636e134708d17c6c9484ac32e79f4d668b2da078c44`. Local integrity gate: **PASS**. Runtime network use: **none**. This record does not itself resolve commercial data rights; attribution and final legal review remain mandatory.
