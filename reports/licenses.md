# AST-9 Dependency and License Inventory

Production dependency gate: **PASS**.
Commercial external-data release gate: **PENDING LEGAL REVIEW**.

| Package | Version | License | Scope | Assessment |
|---|---|---|---|---|
| @esbuild/win32-x64 | 0.25.12 | MIT | transitive | allowed |
| @esbuild/win32-x64 | 0.28.2 | MIT | transitive | allowed |
| @jridgewell/sourcemap-codec | 1.5.5 | MIT | transitive | allowed |
| @js-temporal/polyfill | 0.5.1 | ISC | production | allowed |
| @rollup/rollup-win32-x64-gnu | 4.62.5 | MIT | transitive | allowed |
| @rollup/rollup-win32-x64-msvc | 4.62.5 | MIT | transitive | allowed |
| @types/chai | 5.2.3 | MIT | transitive | allowed |
| @types/deep-eql | 4.0.2 | MIT | transitive | allowed |
| @types/estree | 1.0.9 | MIT | transitive | allowed |
| @types/node | 24.3.0 | MIT | development | allowed |
| @vitest/expect | 3.2.4 | MIT | transitive | allowed |
| @vitest/mocker | 3.2.4 | MIT | transitive | allowed |
| @vitest/pretty-format | 3.2.4 | MIT | transitive | allowed |
| @vitest/pretty-format | 3.2.7 | MIT | transitive | allowed |
| @vitest/runner | 3.2.4 | MIT | transitive | allowed |
| @vitest/snapshot | 3.2.4 | MIT | transitive | allowed |
| @vitest/spy | 3.2.4 | MIT | transitive | allowed |
| @vitest/utils | 3.2.4 | MIT | transitive | allowed |
| ajv | 8.17.1 | MIT | production | allowed |
| ajv-formats | 3.0.1 | MIT | production | allowed |
| assertion-error | 2.0.1 | MIT | transitive | allowed |
| astronomy-engine | 2.1.19 | MIT | production | allowed |
| cac | 6.7.14 | MIT | transitive | allowed |
| chai | 5.3.3 | MIT | transitive | allowed |
| check-error | 2.1.3 | MIT | transitive | allowed |
| circular-natal-horoscope-js | 1.1.0 | Unlicense | production | allowed |
| debug | 4.4.3 | MIT | transitive | allowed |
| deep-eql | 5.0.2 | MIT | transitive | allowed |
| es-module-lexer | 1.7.0 | MIT | transitive | allowed |
| esbuild | 0.25.12 | MIT | transitive | allowed |
| esbuild | 0.28.2 | MIT | transitive | allowed |
| estree-walker | 3.0.3 | MIT | transitive | allowed |
| expect-type | 1.4.0 | Apache-2.0 | transitive | allowed |
| fast-deep-equal | 3.1.3 | MIT | transitive | allowed |
| fast-uri | 3.1.6 | BSD-3-Clause | transitive | allowed |
| fdir | 6.5.0 | MIT | transitive | allowed |
| get-tsconfig | 4.14.3 | MIT | transitive | allowed |
| js-tokens | 9.0.1 | MIT | transitive | allowed |
| jsbi | 4.3.2 | Apache-2.0 | transitive | allowed |
| json-schema-traverse | 1.0.0 | MIT | transitive | allowed |
| loupe | 3.2.1 | MIT | transitive | allowed |
| magic-string | 0.30.21 | MIT | transitive | allowed |
| moment | 2.30.1 | MIT | transitive | allowed |
| moment-timezone | 0.5.48 | MIT | transitive | allowed |
| ms | 2.1.3 | MIT | transitive | allowed |
| nanoid | 3.3.18 | MIT | transitive | allowed |
| pathe | 2.0.3 | MIT | transitive | allowed |
| pathval | 2.0.1 | MIT | transitive | allowed |
| picocolors | 1.1.1 | ISC | transitive | allowed |
| picomatch | 4.0.5 | MIT | transitive | allowed |
| postcss | 8.5.26 | MIT | transitive | allowed |
| require-from-string | 2.0.2 | MIT | transitive | allowed |
| resolve-pkg-maps | 1.0.0 | MIT | transitive | allowed |
| rollup | 4.62.5 | MIT | transitive | allowed |
| siginfo | 2.0.0 | ISC | transitive | allowed |
| source-map-js | 1.2.1 | BSD-3-Clause | transitive | allowed |
| stackback | 0.0.2 | MIT | transitive | allowed |
| std-env | 3.10.0 | MIT | transitive | allowed |
| strip-literal | 3.1.0 | MIT | transitive | allowed |
| tinybench | 2.9.0 | MIT | transitive | allowed |
| tinyexec | 0.3.2 | MIT | transitive | allowed |
| tinyglobby | 0.2.17 | MIT | transitive | allowed |
| tinypool | 1.1.1 | MIT | transitive | allowed |
| tinyrainbow | 2.0.0 | MIT | transitive | allowed |
| tinyspy | 4.0.4 | MIT | transitive | allowed |
| tsx | 4.20.5 | MIT | development | allowed |
| typescript | 5.9.2 | Apache-2.0 | development | allowed |
| tz-lookup | 6.1.25 | CC0-1.0 | transitive | allowed |
| undici-types | 7.10.0 | MIT | transitive | allowed |
| vite | 7.3.6 | MIT | transitive | allowed |
| vite-node | 3.2.4 | MIT | transitive | allowed |
| vitest | 3.2.4 | MIT | development | allowed |
| why-is-node-running | 2.3.0 | MIT | transitive | allowed |

## Swiss Ephemeris isolation

Swiss Ephemeris v2.10.3final is licensed under AGPL-3.0-or-later OR Swiss Ephemeris Professional License. It is kept under ignored `.local/`, is used only as a local reference, and is not linked, bundled, imported or queried by the production adapter.

## Pinned external scientific data

- **2060 Chiron state-vector anchors** — Horizons API 1.2 / JPL#171 / DE441 / SB441-N16; legal-review-required. Rights status: unresolved-no-dataset-specific-license-found. The pinned Horizons response and API documentation identify the provider, computation model and fair-use rules but do not state a dataset-specific reuse license. NASA's general science-data guidance distinguishes NASA-led mission data from all other data and explicitly tells users to validate source rights for the latter. Therefore CC0 is not inferred for these JPL-computed vectors; attribution is retained and commercial release requires final legal review or written rights clarification. Required credit: “Chiron state vectors computed by NASA/JPL Horizons; target solution JPL#171, DE441.” Runtime network use: no. Final legal review required: yes. Sources: [official](https://ssd.jpl.nasa.gov/api/horizons.api), [official](https://ssd-api.jpl.nasa.gov/doc/horizons.html), [official](https://ssd-api.jpl.nasa.gov/), [official](https://science.data.nasa.gov/about/license).

This is an engineering license/data-rights inventory, not a substitute for final product counsel review.
