import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaInParens } from "./evaluateMediaInParens.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const c = parseMediaCondition(s);
  return isParserError(c) ? c : c.nodes[0];
};

test("media in parens", () => {
  strictEqual(evaluateMediaInParens(r``), "false");
  strictEqual(evaluateMediaInParens(r`((orientation: portrait) and (monochrome))`), "unknown");
  strictEqual(evaluateMediaInParens(r`(width > 100px)`, { isMediaTypeScreen: "true" }), "unknown");
});

test("media in parens string input", () => {
  strictEqual(evaluateMediaInParens("width > 100px"), "unknown");
  strictEqual(evaluateMediaInParens("???"), "false");
  strictEqual(evaluateMediaInParens(")("), "false");
});
