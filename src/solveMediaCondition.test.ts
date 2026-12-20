import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { parseMediaCondition } from "media-query-parser";
import { solveMediaCondition } from "./solveMediaCondition.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaCondition(s);

test("media condition", () => {
  strictEqual(solveMediaCondition(r``), "false");
  strictEqual(solveMediaCondition(r`((orientation: portrait) and (monochrome))`), "unknown");
  strictEqual(solveMediaCondition(r`(width > 100px)`, { isMediaTypeScreen: "true" }), "unknown");
});

test("media condition string input", () => {
  strictEqual(solveMediaCondition("(width > 100px)"), "unknown");
  strictEqual(solveMediaCondition("???"), "false");
});
