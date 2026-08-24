import { AstronomyAdapter } from "../engines/astronomy.js";
import { CircularAdapter } from "../engines/circular.js";
import { MoonboundProductionAdapter } from "../engines/production.js";
import { evaluateAdapterAccuracy } from "./accuracy.js";

for (const adapter of [new CircularAdapter(), new AstronomyAdapter(), new MoonboundProductionAdapter()]) {
  const report = await evaluateAdapterAccuracy(adapter);
  console.log(JSON.stringify({ adapter: report.adapter.id, summary: report.summary }, null, 2));
}
