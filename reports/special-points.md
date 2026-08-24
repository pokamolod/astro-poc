# AST-9 True/Mean Node and Chiron

All three facts now pass the 0.01° longitude gate. They remain separate astronomical facts: selecting Mean Node never silently replaces True Node.

| Fact | Checks | Passed | Max diff ° | Signs | Retrograde |
|---|---:|---:|---:|---:|---:|
| True Node | 16 | 16 | 0.002402 | 16/16 | 16/16 |
| Mean Node | 16 | 16 | 0.004754 | 16/16 | 16/16 |
| Chiron | 16 | 16 | 0.000080 | 16/16 | 16/16 |

## Runtime models

- **True Node:** Osculating ascending node of the instantaneous geocentric lunar orbit on the true ecliptic of date. Cross product of Astronomy Engine GeoMoonState position/velocity after EQJ→ECT rotation.
- **Mean Node:** Mean longitude of the lunar ascending node; short-period oscillations are intentionally averaged out. Independent TT/J2000 polynomial; never substituted for True Node.
- **Chiron:** Nearest pinned heliocentric JPL anchor + Astronomy Engine GravitySimulator in ≤5-day steps + light-time/aberration correction. The 42 anchors cover JD TDB 2415020.5–2489895.5; outside that range the engine fails closed.

Chiron provenance: NASA/JPL Horizons API 1.2, JPL#171, DE441, canonical anchor SHA-256 `456c46dfbb47bfd0eeddc636e134708d17c6c9484ac32e79f4d668b2da078c44`. Local integrity gate: **PASS**. Runtime network use: **none**. Re-run `pnpm verify:chiron-source` only when intentionally checking the pinned dataset against the current upstream solution.
