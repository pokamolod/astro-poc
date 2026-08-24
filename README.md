# Moonbound Astrology Engine PoC — AST-9

Воспроизводимый TypeScript PoC для натальных карт, транзитов и синастрии. Итог AST-9: **Conditional Go**.

Подтверждённый production path:

- `astronomy-engine@2.1.19` — Sun, Moon и восемь планет;
- `circular-natal-horoscope-js@1.1.0` — узкий заменяемый adapter только для прошедших gate ASC/MC и Mean Node по явной опции;
- общий код Moonbound — timezone normalization, знаки, дома (только классификация при наличии валидных cusps), аспекты, orbs, transit phase и uncertainty;
- Swiss Ephemeris — только локальный reference, никогда не источник production payload.

True Node, Chiron, Placidus houses и полярные angles остаются явными capability gaps. Значения не подменяются Mean Node, Porphyry, Whole Sign или Swiss output.

AST-9 **не переключал baseline на Whole Sign**: по умолчанию по-прежнему запрашиваются Placidus и True Node, а недоступные факты возвращаются через warnings/`missing_facts`. Whole Sign существует только как явная опция. Сделать его baseline для MVP можно лишь отдельным продуктовым решением.

Статус остаётся **«На проверке»**, не «Готово»: исходные gates точности всех Placidus cusps и 100% house classification не пройдены. Перед закрытием нужны решения по MVP house system, True Node/Chiron и ограничению высоких широт.

## Зафиксированная среда

| Компонент | Версия |
|---|---:|
| Node.js | `24.19.0` |
| pnpm | `11.19.0` |
| ICU | `78.3` |
| Node timezone data | `2026b` |
| TypeScript | `5.9.2` |
| Swiss `swetest` reference | `v2.10.3final` / CLI `2.10.03` |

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

# 27 тестов, включая negative, Swiss accuracy и 100-run determinism
pnpm test

# Тот же тестовый прогон с raw JSON для независимого ревью
pnpm test:report

# Один natal payload; без аргумента используется frozen normal-kyiv fixture
pnpm facts
pnpm facts .\path\to\birth-input.json

# Отдельный performance benchmark
pnpm benchmark

# Осознанно пересобрать repository golden после setup:reference
pnpm generate:golden

# После чистого Git commit собрать review ZIP с allowlist и secret scan
pnpm review:archive
```

`pnpm poc` выполняет одним запуском:

1. runtime/version gate;
2. 20 natal fixtures, 5 frozen transit horizons и 10 synastry pairs;
3. JSON Schema validation всех 35 payloads;
4. Swiss golden diff для Circular, Astronomy Engine и выбранного production adapter;
5. 100 запусков determinism с canonical JSON SHA-256;
6. cold proxy и минимум 100 warm engine-only measurements;
7. полный dependency/license inventory;
8. генерацию accuracy, performance, license и decision reports.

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

Каждый payload проходит `schemas/astro-facts-v0.1.schema.json` и содержит:

- `schema_version`, `context_type`, `status`;
- conventions и engine/runtime versions;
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
- Placidus requested by default, Whole Sign только явной опцией;
- True Node requested by default, Mean Node только явной опцией;
- `western-v0`: conjunction/opposition/trine 8°, square 7°, sextile 6°.

## Fixtures и acceptance gates

Natal matrix: 8 обычных, 4 DST, 2 date-boundary/leap-day, 2 high-latitude, 2 historical-timezone и 2 unknown-time fixtures. Synastry содержит 10 canonical cross-chart pairs, включая unknown/known combinations. Transit horizons зафиксированы как `-1`, `0`, `+1`, `+7`, `+30` дней от `2026-08-24T12:00:00Z`.

Accuracy gates:

- longitude ≤ `0.01°`;
- ASC/MC/cusps ≤ `0.05°` для возвращаемых/заявленных capabilities;
- sign, retrograde, house и aspect classification — 100%;
- никаких silent fallbacks.

Performance gate: 100 warm engine-only runs, P95 ≤ `200 ms`. Reference CLI, file I/O, geocoding и network исключены.

Negative gates покрывают invalid zone/coordinates, DST gap, overlap без disambiguation, отсутствующий Swiss reference, unsupported True Node, high-latitude Placidus failure и engine exception.

## Результаты текущего frozen run

- Decision: **Conditional Go**.
- Schema: `35/35` payloads.
- Astronomy positions: `160/160`, max diff `0.004792°`.
- Determinism: `100` runs, `1` canonical hash.
- Warm P95: `16.8423 ms` на финальном frozen run; точное значение хранится в performance report.
- Dependency audit: `73` packages, `0` review, `0` prohibited.

Почему `160/160`, а не `200/200`: point-longitude golden применяется к 16 из 20 natal fixtures. Два DST-gap fixture намеренно не имеют валидного UTC instant, ещё два unknown-time fixture дают диапазоны за сутки, а не единственную longitude. Поэтому `16 fixtures × 10` поддерживаемых Astronomy bodies = `160` сравнений. Все 20 natal fixtures при этом проходят schema/edge-case suite.

Отчёты:

- `reports/accuracy.md` и `reports/accuracy.json`;
- `reports/performance.json`;
- `reports/dependency-licenses.json` и `reports/licenses.md`;
- `reports/hosted-api-evaluation.md`;
- `reports/engine-decision.md`;
- `reports/review-notes.md`;
- `reports/vitest-results.json`;
- `reports/poc-summary.json`.

## Почему не Go

- Circular Chiron расходится со Swiss до `2.4741025°`;
- Circular Placidus cusps расходятся до `2.4702079°`;
- Circular не предоставляет True Node;
- Circular ASC для Tromsø расходится примерно на `180°`;
- Astronomy Engine не закрывает Chiron, nodes и houses.
- Circular имеет отдельный maintenance-риск: версия `1.1.0` использует legacy stack `moment`, `moment-timezone` и `tz-lookup`; permissive license не доказывает активную поддержку.

Поэтому production adapter публикует только прошедшие gates факты. Для перехода к `Go` нужен permissive implementation True Node + Chiron + houses/полярных angles, прошедший тот же golden suite. Hosted API не считается fallback без доказательств coverage, privacy, cost, version pinning, reproducibility и licensing.

Astronomy Engine прошёл position gate, поэтому дополнительный Skyfield/JPL fallback в этом цикле не потребовался.

## Review archive

`pnpm review:archive` собирает `deliverables/astro-poc-AST-9-review-<commit>.zip` только из allowlist. Внутрь входят `src/`, `tests/`, raw reports, fixtures, 35 generated payloads, schema, golden reference, lockfile, README и конфигурации. `node_modules/`, `.local/`, `.git/`, `.env*`, логи и найденные credential patterns исключаются. `REVIEW_MANIFEST.md` внутри архива фиксирует полный Git commit; рядом создаётся SHA-256 checksum.

## Проверенные исходные ограничения

- Circular [`Origin`](https://github.com/0xStarcat/CircularNatalHoroscopeJS/blob/master/src/Origin.js) сам выводит timezone из координат; adapter поэтому использует только заранее нормализованный UTC и проверяемый UTC bridge.
- Circular [`Horoscope`](https://github.com/0xStarcat/CircularNatalHoroscopeJS/blob/master/src/Horoscope.js) строит Mean Node; True Node не заявляется и не подменяется.
- Swiss reference закреплён на официальном [релизе `v2.10.3final`](https://github.com/aloistr/swisseph/releases/tag/v2.10.3final).
- Изоляция reference учитывает официальные [условия лицензирования Swiss Ephemeris](https://www.astro.com/swisseph/sweph_g.htm).

## Scope

Используются только синтетические данные. UI, интерпретации, AI, геокодинг, mobile integration, deployment, реальные пользователи, provider accounts, платные API и покупка Swiss Professional License не входят в AST-9.
