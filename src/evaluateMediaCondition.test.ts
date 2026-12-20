import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { parseMediaCondition } from "media-query-parser";
import { evaluateMediaCondition } from "./evaluateMediaCondition.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaCondition(s);

test("media condition", () => {
  strictEqual(evaluateMediaCondition(r``), "false");
  strictEqual(evaluateMediaCondition(r`((orientation: portrait) and (monochrome))`), "unknown");
  strictEqual(evaluateMediaCondition(r`(width > 100px)`, { isMediaTypeScreen: "true" }), "unknown");
});

test("media condition string input", () => {
  strictEqual(evaluateMediaCondition("(width > 100px)"), "unknown");
  strictEqual(evaluateMediaCondition("???"), "false");
});
