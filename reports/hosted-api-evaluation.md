# Hosted Astrology API Evaluation

No hosted astrology-provider account was created and no free or paid natal API request was made. NASA/JPL Horizons was used only to acquire pinned Chiron scientific state-vector anchors; it is not called by the runtime calculation path.

| Criterion | Required evidence before adoption | AST-9 status |
|---|---|---|
| Coverage | Tropical apparent longitudes, speed/retrograde, True Node, Chiron, ASC/MC, Placidus and explicit high-latitude errors | Not established |
| Privacy | DPA, retention/deletion controls, processing region and prohibition on secondary use of birth data | Not established |
| Cost | Published price for natal, transit and synastry workloads plus rate-limit behavior | Not established |
| Version pinning | Immutable engine/ephemeris version returned in every response and a migration policy | Not established |
| Reproducibility | Replayable frozen inputs with stable output and an incident/change log | Not established |
| Licensing | Contract permits storage of derived facts and does not contaminate the Moonbound codebase | Not established |

Decision: a hosted API is not an automatic fallback. It can be reconsidered only if a named provider supplies evidence for every row and passes the same golden fixtures without weakening accuracy gates.
