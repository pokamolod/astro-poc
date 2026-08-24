# Third-party scientific data

## 2060 Chiron state-vector anchors

- Provider: NASA/JPL Solar System Dynamics, Horizons API
- Target/orbit solution: `2060 Chiron (1977 UB)`, `JPL#171`
- Planetary/small-body data: `DE441`, `SB441-N16`
- Frame/center/units: ICRF, Sun (`500@10`), AU and AU/day
- Corrections in anchors: geometric (`VEC_CORR=NONE`)
- Coverage/cadence: 1900-01-01 through 2105-01-01 TDB, five calendar years
- Canonical anchor SHA-256: `456c46dfbb47bfd0eeddc636e134708d17c6c9484ac32e79f4d668b2da078c44`
- Source: [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html)

Attribution: **Chiron state vectors computed by NASA/JPL Horizons; target solution JPL#171, DE441.**

The production runtime does not call JPL. `pnpm verify:chiron-source` performs one intentional, sequential upstream verification request and fails if the API version, orbit/data versions, vector values or checksum change.

The engineering data-rights assessment follows [NASA scientific-data guidance](https://science.data.nasa.gov/about/license) and the [JPL SSD API fair-use policy](https://ssd-api.jpl.nasa.gov/). No NASA, JPL or Caltech endorsement is stated or implied. Final commercial distribution should retain this notice and receive normal product-counsel review.

## Swiss Ephemeris

Swiss Ephemeris is not production data. Its executable and ephemeris files remain under ignored `.local/` and are used only to generate/verify local golden references under its AGPL-or-Professional dual-license terms. No Swiss value is read by the production adapter.
