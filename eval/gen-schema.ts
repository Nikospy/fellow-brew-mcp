import { z } from "zod";
import { writeFileSync } from "node:fs";
import { coffeePrepareInputSchema } from "../src/domain.ts";
const out = process.argv[2];
const v2 = z.toJSONSchema(coffeePrepareInputSchema, { io: "input" }) as any;
writeFileSync(`${out}/v2/schema.json`, JSON.stringify(v2, null, 1));
// v1 = schema before this change: no diagnosis/lever/predictedCup/falsifiedIf, defaults on bloom and pulses.
const v1 = JSON.parse(JSON.stringify(v2));
delete v1.properties.coffeeDiagnosis; delete v1.properties.coffeeId;
v1.required = v1.required.filter((key: string) => !["coffeeDiagnosis", "coffeeId"].includes(key));
const item = v1.properties.proposals.items;
for (const key of ["primaryLever", "predictedCup", "falsifiedIf"]) delete item.properties[key];
const defaults: Record<string, unknown> = { bloomEnabled: true, bloomRatio: 2, bloomDurationS: 35, pulseCount: 3, pulseIntervalS: 30 };
for (const [key, value] of Object.entries(defaults)) item.properties[key].default = value;
item.required = item.required.filter((key: string) => !["primaryLever", "predictedCup", "falsifiedIf", ...Object.keys(defaults)].includes(key));
writeFileSync(`${out}/v1/schema.json`, JSON.stringify(v1, null, 1));
console.log("v1 req", item.required.length, "v2 req", v2.properties.proposals.items.required.length);
