import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { parseMediaFeature } from "media-query-parser";
import { solveMediaFeature } from "./solveMediaFeature.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaFeature(s);

test("media feature", () => {
  strictEqual(solveMediaFeature(r``), "false");
  strictEqual(solveMediaFeature(r`((orientation: portrait) and (monochrome))`), "false");
  strictEqual(solveMediaFeature(r`(width > 100px)`, { isMediaTypeScreen: "true" }), "unknown");
  strictEqual(solveMediaFeature(r`general(enclosed)`), "false");
});
