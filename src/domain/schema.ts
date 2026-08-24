import { createRequire } from "node:module";

import type { ErrorObject, ValidateFunction } from "ajv";

import schemaV01 from "../../schemas/astro-facts-v0.1.schema.json" with { type: "json" };
import schemaV02 from "../../schemas/astro-facts-v0.2.schema.json" with { type: "json" };
import type { AstroFactsV02 } from "./types.js";

const require = createRequire(import.meta.url);
const ajvModule = require("ajv") as { default?: unknown };
const AjvConstructor = (ajvModule.default ?? ajvModule) as new (options: Record<string, unknown>) => {
  addSchema(inputSchema: object): void;
  compile(inputSchema: object): ValidateFunction;
};
const formatsModule = require("ajv-formats") as { default?: unknown };
const addFormats = (formatsModule.default ?? formatsModule) as (instance: object) => void;

const ajv = new AjvConstructor({ allErrors: true, strict: true });
addFormats(ajv);
ajv.addSchema(schemaV01);
const validate = ajv.compile(schemaV02) as ValidateFunction<AstroFactsV02>;

export function validateAstroFacts(value: unknown): {
  valid: boolean;
  errors: ErrorObject[];
} {
  const valid = validate(value);
  return {
    valid: Boolean(valid),
    errors: validate.errors === null || validate.errors === undefined ? [] : [...validate.errors]
  };
}

export function assertAstroFacts(value: unknown): asserts value is AstroFactsV02 {
  const result = validateAstroFacts(value);
  if (!result.valid) {
    throw new Error(`astro-facts-v0.2 validation failed: ${JSON.stringify(result.errors, null, 2)}`);
  }
}
