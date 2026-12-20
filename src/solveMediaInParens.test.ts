import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { solveMediaInParens } from "./solveMediaInParens.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const c = parseMediaCondition(s);
  return isParserError(c) ? c : c.nodes[0];
};

test("media in parens", () => {
  strictEqual(solveMediaInParens(r``), "false");
  strictEqual(solveMediaInParens(r`((orientation: portrait) and (monochrome))`), "unknown");
  strictEqual(solveMediaInParens(r`(width > 100px)`, { isMediaTypeScreen: "true" }), "unknown");
});

test("media in parens string input", () => {
  strictEqual(solveMediaInParens("width > 100px"), "unknown");
  strictEqual(solveMediaInParens("???"), "false");
  strictEqual(solveMediaInParens(")("), "false");
});
