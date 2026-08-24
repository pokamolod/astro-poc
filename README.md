# Moonbound Astrology Engine PoC — AST-9

Воспроизводимый TypeScript PoC для натальных карт, транзитов и синастрии. Итог AST-9: **Conditional Go**.

Подтверждённый production path:

- `astronomy-engine@2.1.19` — Sun, Moon, восемь планет, мгновенный state Луны и gravity propagation;
- Moonbound special-points layer — отдельные True Node и Mean Node, без взаимной подстановки;
- Chiron — 42 закреплённых heliocentric state-vector anchors NASA/JPL Horizons (`JPL#171`, `DE441`, `SB441-N16`) и короткая офлайн-интеграция Astronomy Engine;
- `circular-natal-horoscope-js@1.1.0` — узкий заменяемый adapter только для прошедших gate ASC/MC;
- общий код Moonbound — timezone normalization, знаки, Whole Sign houses от валидированного ASC, house classification, аспекты, orbs, transit phase и uncertainty;
- Swiss Ephemeris — только локальный reference, никогда не источник production payload.

True Node, Mean Node и Chiron проходят accuracy gate на отдельном AST‑29 наборе из 38 точных fixtures. Whole Sign (`W`) принят как default для MVP. Placidus (`P`) сохранён как явная selectable option, но до отдельной валидации возвращает `HOUSES_DISABLED_ACCURACY_GAP` без домов и без подстановки Whole Sign. Для `|latitude| >= 66°` fail-closed отсутствие ASC/MC/houses принято как ограничение MVP. Chiron намеренно ограничен закреплённым диапазоном 1900–2105; вне него возвращается `CHIRON_EPHEMERIS_RANGE_UNAVAILABLE` без подстановки. Коммерческий release Chiron anchors отдельно заблокирован до final legal review или письменного подтверждения прав.

Default settings теперь явно запрашивают Whole Sign и True Node. Для обычного exact fixture с валидированным ASC payload содержит 12 Whole Sign houses, а `missing_facts` не содержит `houses`. Mean Node и Placidus выбираются явно. Запрос `P` остаётся `partial`/fail-closed до отдельного Placidus gate и никогда не меняется на `W` внутри runtime.

Статус остаётся **«На проверке»**, не «Готово»: исходные Placidus gates точности всех cusps и 100% house classification не пройдены. Product decisions по Whole Sign default и high-latitude fail-closed limitation уже приняты; они больше не ожидают решения. Special points не блокируют MVP по engineering accuracy, но JPL data-rights gate требует legal review, а AST‑30 downstream consumers остаются **NOT VERIFIED**.

## Зафиксированная среда

| Компонент | Версия |
|---|---:|
| Node.js | `24.19.0` |
| pnpm | `11.19.0` |
| ICU | `78.3` |
| Node timezone data | `2026b` |
| TypeScript | `5.9.2` |
| Swiss `swetest` reference | `v2.10.3final` / CLI `2.10.03` |
| Chiron data | Horizons API `1.2`, `JPL#171` / `DE441` / `SB441-N16`, 42 anchors |

`package.json`, `.node-version` и `pnpm-lock.yaml` фиксируют runtime и точные версии зависимостей. TypeScript использует strict `NodeNext`.

## Установка с чистого окружения

Требуется Windows PowerShell и Node.js `24.19.0`.

```powershell
corepack enable
corepack prepare pnpm@11.19.0 --activate
pnpm install --frozen-lockfile
pnpm setup:reference
pnpm poc
```

`pnpm setup:reference` скачивает официальный `swetest64.exe` и ephemeris-файлы из неизменяемого тега `v2.10.3final`, проверяет закреплённые SHA-256 и сохраняет manifest в `.local/swisseph/manifest.json`.

`.local/` игнорируется Git. Swiss Ephemeris распространяется по модели `AGPL-3.0-or-later OR Swiss Ephemeris Professional License`; в этом PoC он изолирован как local-only reference и не входит в production dependency graph.

Chiron anchors входят в репозиторий как закреплённые числовые данные и имеют canonical SHA-256 `456c46dfbb47bfd0eeddc636e134708d17c6c9484ac32e79f4d668b2da078c44`. Runtime не обращается к JPL. В `THIRD_PARTY_DATA.md` и `reports/licenses.md` их legal status помечен как **review required**: общая NASA guidance не считается автоматической лицензией для Horizons/JPL, атрибуция обязательна, а коммерческий release требует финального legal review или письменного подтверждения прав.

Закреплённые reference SHA-256:

| Файл | SHA-256 |
|---|---|
| `swetest64.exe` | `c44d29554927ad1ba44196b5b274904f012dacaa3b4797f7f4ae6a48618fc1c5` |
| `ephe/sepl_18.se1` | `20aa1c1d68d98895493aef8a4d67d596823309d55078f6d7a9bdbe0d0c7e8d80` |
| `ephe/semo_18.se1` | `1aca59fbd7f73d3882768a847890304261051c5ed965b952b4c9d7c5951833a4` |
| `ephe/seas_18.se1` | `df4e9a08186f91e2c91f454ee2d404bf5ecbe61500b2324c28d26e6da2076dc6` |

Если любой reference-файл отсутствует или его hash отличается, PoC завершается fail-closed.

## Команды

```powershell
# Полный AST-9 gate и генерация отчётов
pnpm poc

# Строгая типизация
pnpm typecheck

# Полный тестовый набор, включая special points, negative, Swiss accuracy и determinism
pnpm test

# Тот же тестовый прогон с raw JSON для независимого ревью
pnpm test:report

# Один natal payload; без аргумента используется frozen normal-kyiv fixture
pnpm facts
pnpm facts .\path\to\birth-input.json

# Отдельный performance benchmark
pnpm benchmark

# Осознанно пересобрать AST-9 golden и отдельные 38 AST-29 golden после setup:reference
pnpm generate:golden

# Опциональный network check: побитно сверить pinned Chiron anchors с текущим JPL Horizons
pnpm verify:chiron-source

# После чистого Git commit собрать review ZIP с allowlist и secret scan
pnpm review:archive
```

`pnpm poc` выполняет одним запуском:

1. runtime/version gate;
2. 20 natal fixtures, 5 frozen transit horizons и 10 synastry pairs;
3. JSON Schema validation всех 35 payloads;
4. Swiss golden diff для Circular, Astronomy Engine и выбранного production adapter, плюс отдельный AST‑29 gate из 38 exact-time fixtures для True/Mean Node/Chiron;
5. 100 запусков determinism с canonical JSON SHA-256;
6. cold proxy и минимум 100 warm engine-only measurements;
7. полный dependency/license inventory;
8. генерацию accuracy, special-points, consumer-contract, performance, license и decision reports.

Generated fixture payloads находятся в игнорируемом `artifacts/`. Репозиторные golden outputs находятся в `reference/golden/`.

## Входной контракт

`BirthInput` — tagged union.

Exact:

```json
{
  "id": "subject-a",
  "time_accuracy": "exact",
  "local_datetime": "1990-05-17T14:35:00",
  "timezone": "Europe/Kyiv",
  "latitude": 50.4501,
  "longitude": 30.5234
}
```

Approximate:

```json
{
  "id": "subject-b",
  "time_accuracy": "approximate",
  "local_datetime": "2001-08-15T10:30:00",
  "uncertainty_minutes": 45,
  "timezone": "Europe/Kyiv",
  "latitude": 50.4501,
  "longitude": 30.5234
}
```

Unknown:

```json
{
  "id": "subject-c",
  "time_accuracy": "unknown",
  "local_date": "1988-06-10",
  "timezone": "Europe/London",
  "latitude": 51.5074,
  "longitude": -0.1278
}
```

Правила времени:

- local datetime преобразуется в UTC внешним слоем на `Temporal` до вызова любого engine;
- DST gap всегда отклоняется;
- DST overlap требует `"disambiguation": "earlier"` или `"later"`;
- approximate/unknown time вычисляется по временному диапазону;
- нестабильные sign/retrograde значения становятся `null`/range;
- angles и houses для approximate/unknown time не публикуются;
- исходные local time, timezone, coordinates, UTC и time window сохраняются для аудита.

## Выходной контракт

Каждый новый payload проходит `schemas/astro-facts-v0.2.schema.json` и содержит:

- `schema_version`, `context_type`, `status`;
- conventions, engine/runtime versions и machine-readable `data_versions` (включая Chiron solution/SHA-256);
- `fact_sources` для каждого возвращённого body: source ID, model/data version, validation uncertainty и rights status;
- одну natal subject либо две стороны synastry;
- exact positions или uncertainty ranges;
- optional `angles`/`houses`;
- canonical aspects с `orb_deg`;
- для transit — frozen `as_of_utc`, horizon и phase;
- структурированные `warnings`, `errors` и `missing_facts`.

Default conventions:

- tropical;
- geocentric apparent longitude;
- true ecliptic of date;
- Whole Sign (`W`) requested by default;
- Placidus (`P`) — явная selectable option, fail-closed с `HOUSES_DISABLED_ACCURACY_GAP` до отдельной валидации;
- True Node requested by default, Mean Node только явной опцией;
- `western-v0`: conjunction/opposition/trine 8°, square 7°, sextile 6°.
- для Chiron/True Node/Mean Node отдельные настраиваемые defaults: conjunction/opposition 5°, trine/square 4°, sextile 3°; применённые значения сохраняются в `settings.special_point_orbs`.

### Миграция `v0.1` → `v0.2`

- `schema_version` изменён на `astro-facts-v0.2`;
- добавлен обязательный `fact_sources`;
- добавлен обязательный `settings.special_point_orbs`;
- body IDs `true_node`, `mean_node`, `chiron` остаются совместимыми;
- Node mode по-прежнему взаимоисключающий: один payload содержит True Node **или** Mean Node, но не оба сразу.

## Fixtures и acceptance gates

Natal matrix: 8 обычных, 4 DST, 2 date-boundary/leap-day, 2 high-latitude, 2 historical-timezone и 2 unknown-time fixtures. Synastry содержит 10 canonical cross-chart pairs, включая unknown/known combinations. Transit horizons зафиксированы как `-1`, `0`, `+1`, `+7`, `+30` дней от `2026-08-24T12:00:00Z`.

Отдельный AST‑29 dataset содержит 38 synthetic exact-time fixtures: 21 historical, 5 current, 12 future, 9 IANA timezones. 36/38 расположены около середины интервалов между пятилетними Chiron anchors, 2 проверяют границы диапазона, 0 совпадают с anchor epoch. Fixture definitions: `tests/fixtures/ast-29-special-points.json`; Swiss golden: `reference/golden/ast-29-swetest-v2.10.3final.json`.

Accuracy gates:

- longitude ≤ `0.01°`;
- ASC/MC/cusps ≤ `0.05°` для возвращаемых/заявленных capabilities;
- sign, retrograde, house и aspect classification — 100%;
- никаких silent fallbacks.

Performance gate: 100 warm engine-only runs, P95 ≤ `200 ms`. Reference CLI, file I/O, geocoding и network исключены.

Negative gates покрывают invalid zone/coordinates, DST gap, overlap без disambiguation, отсутствующий Swiss reference, отсутствие True Node у Circular, Chiron вне pinned range, explicit Placidus fail-closed, high-latitude Whole Sign без неверных ASC/MC/houses, отсутствие silent fallback и engine exception.

## Результаты текущего frozen run

- Decision: **Conditional Go**.
- Schema: `35/35` payloads.
- Astronomy planets: `160/160`, max diff `0.004792°`.
- Production positions per selected-node run: `192/192` (`10` planets + Chiron + one selected Node), max diff `0.004792°`.
- Union across True/Mean runs: `208` unique body/fixture checks (`192 + 192 - 176` shared planet+Chiron checks).
- Dedicated AST‑29: `114/114` across 38 fixtures. True Node max diff `0.003367°`; Mean Node `0.004976°`; Chiron `0.000175°`; sign and retrograde classification `38/38` for each.
- Determinism: `100` runs, `1` canonical hash.
- Warm P95: `19.6466 ms` на текущем frozen run (gate `≤200 ms`).
- Dependency audit: `73` packages, `0` review, `0` prohibited.
- Tests: `35/35`.

Почему встречаются `160` и `192`, а не `200`: point-longitude golden AST‑9 применяется к 16 из 20 natal fixtures. Два DST-gap fixture намеренно не имеют валидного UTC instant, ещё два unknown-time fixture дают диапазоны за сутки, а не единственную longitude. Поэтому Astronomy planet-only denominator — `16 × 10 = 160`, а один production run — `16 × 12 = 192`, потому что контракт выбирает ровно один Node. True и Mean запускаются отдельно; их объединение даёт 13 уникальных bodies и `208` уникальных checks: `192 + 192 - (16 × 11 общих planets+Chiron)`. Все 20 natal fixtures при этом проходят schema/edge-case suite.

Отчёты:

- `reports/accuracy.md` и `reports/accuracy.json`;
- `reports/special-points.md` и `reports/special-points.json`;
- `reports/performance.json`;
- `reports/dependency-licenses.json` и `reports/licenses.md`;
- `reports/hosted-api-evaluation.md`;
- `reports/consumer-contracts.md` и `reports/consumer-contracts.json`;
- `reports/chiron-source-verification.json` после явного network-check `pnpm verify:chiron-source`;
- `reports/engine-decision.md`;
- `reports/review-notes.md`;
- `reports/vitest-results.json`;
- `reports/poc-summary.json`.

## Почему не Go

- selectable Placidus пока отключён: Circular cusps расходятся до `2.4702079°`, а отдельная permissive реализация ещё не прошла gate;
- принятое MVP-ограничение высоких широт остаётся fail-closed: Circular ASC для Tromsø расходится примерно на `180°`, поэтому при `|latitude| >= 66°` ASC/MC/houses не публикуются;
- Chiron anchors не имеют подтверждённого dataset-specific commercial release clearance и требуют финального legal review или письменного подтверждения прав;
- AST‑30 Ask, Forecast, Match, aspects и Birth Chart consumers остаются **NOT VERIFIED** end to end;
- Circular имеет отдельный maintenance-риск: версия `1.1.0` использует legacy stack `moment`, `moment-timezone` и `tz-lookup`; permissive license не доказывает активную поддержку.

Production adapter публикует только прошедшие accuracy gates факты. True/Mean Node и Chiron прошли engineering gate; это не является commercial rights clearance для Chiron data. Whole Sign — рабочий default MVP, Placidus — последующий переключаемый режим. Для перехода к `Go` остаются отдельная permissive Placidus validation, Chiron data-rights clearance и end-to-end AST‑30 review в основном приложении. Hosted astrology API не считается fallback без доказательств coverage, privacy, cost, version pinning, reproducibility и licensing.

JPL здесь не hosted runtime fallback: Horizons использован только как источник закреплённых Chiron state vectors. Расчёты выполняются локально и воспроизводимо.

## Review archive

`pnpm review:archive` собирает `deliverables/astro-poc-AST-9-review-<commit>.zip` только из allowlist. Внутрь входят `src/`, `tests/`, raw reports, fixtures, 35 generated payloads, schema, golden reference, lockfile, README и конфигурации. `node_modules/`, `.local/`, `.git/`, `.env*`, логи и найденные credential patterns исключаются. `REVIEW_MANIFEST.md` внутри архива фиксирует полный Git commit; рядом создаётся SHA-256 checksum.

## Проверенные исходные ограничения

- Circular [`Origin`](https://github.com/0xStarcat/CircularNatalHoroscopeJS/blob/master/src/Origin.js) сам выводит timezone из координат; adapter поэтому использует только заранее нормализованный UTC и проверяемый UTC bridge.
- Circular [`Horoscope`](https://github.com/0xStarcat/CircularNatalHoroscopeJS/blob/master/src/Horoscope.js) строит Mean Node; его node/Chiron output больше не используется production path.
- True Node вычисляется как восходящее пересечение мгновенной геоцентрической орбитальной плоскости Луны с true ecliptic of date; Mean Node независимо реализует опубликованный polynomial Ω из [IERS Conventions 2010, Eq. 5.43](https://iers-conventions.obspm.fr/content/chapter5/icc5.pdf). Код Swiss/AGPL не копировался и runtime не читает Swiss outputs.
- Chiron anchors воспроизводятся официальным [JPL Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html); API version, orbit solution, DE/SB data versions и SHA-256 проверяются командой `pnpm verify:chiron-source`.
- Происхождение данных документировано по официальной [NASA Science Data license guidance](https://science.data.nasa.gov/about/license) и [JPL API fair-use policy](https://ssd-api.jpl.nasa.gov/). Эти страницы не трактуются как dataset-specific license для Horizons output: требуется атрибуция и финальный legal review, endorsement не подразумевается.
- Swiss reference закреплён на официальном [релизе `v2.10.3final`](https://github.com/aloistr/swisseph/releases/tag/v2.10.3final).
- Изоляция reference учитывает официальные [условия лицензирования Swiss Ephemeris](https://www.astro.com/swisseph/sweph_g.htm).

## Scope

Используются только синтетические данные. UI, интерпретации, AI, геокодинг, mobile integration, deployment, реальные пользователи, provider accounts, платные API и покупка Swiss Professional License не входят в AST-9.
