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

Pinned request parameters (also exported as `CHIRON_HORIZONS_QUERY` and emitted by `pnpm verify:chiron-source`):

| Parameter | Value |
|---|---|
| `COMMAND` | `'2060;'` |
| `OBJ_DATA` | `'NO'` |
| `MAKE_EPHEM` | `'YES'` |
| `EPHEM_TYPE` | `'VECTORS'` |
| `CENTER` | `'500@10'` |
| `REF_PLANE` / `REF_SYSTEM` | `'FRAME'` / `'ICRF'` |
| `OUT_UNITS` | `'AU-D'` |
| `VEC_TABLE` / `VEC_CORR` | `'2'` / `'NONE'` |
| `START_TIME` / `STOP_TIME` | `'1900-01-01'` / `'2105-01-02'` |
| `STEP_SIZE` | `'5y'` |

Expected response markers are `source: JPL#171`, `source: DE441` and `source: SB441-N16`. The committed set contains exactly 42 TDB epochs. The verifier requires byte-for-value equality with the pinned array and SHA-256 before accepting an upstream check.

Attribution: **Chiron state vectors computed by NASA/JPL Horizons; target solution JPL#171, DE441.**

The production runtime does not call JPL. `pnpm verify:chiron-source` performs one intentional, sequential upstream verification request and fails if the API version, orbit/data versions, vector values or checksum change.

Data-rights status: **legal review required; no dataset-specific reuse license has been identified in the pinned Horizons response or API documentation.** NASA's [scientific-data guidance](https://science.data.nasa.gov/about/license) has separate categories: its CC0 default applies to qualifying NASA-led mission data, while other data requires users to validate the original source and usage rights. Moonbound does not infer that the Horizons-derived vectors automatically fall under CC0. The [JPL SSD API policy](https://ssd-api.jpl.nasa.gov/) governs fair use of the service but is not treated as a copyright/data license.

No NASA, JPL or Caltech endorsement is stated or implied. Attribution must remain in every distribution. Commercial release of the 42 anchors is blocked pending final legal review or written confirmation of applicable reuse rights. This is a release gate, even though the offline numerical implementation passes the engineering accuracy gate.

## Swiss Ephemeris

Swiss Ephemeris is not production data. Its executable and ephemeris files remain under ignored `.local/` and are used only to generate/verify local golden references under its AGPL-or-Professional dual-license terms. No Swiss value is read by the production adapter.
