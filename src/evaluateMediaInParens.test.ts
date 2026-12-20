import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaInParens } from "./evaluateMediaInParens.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const c = parseMediaCondition(s);
  if (isParserError(c)) throw new Error(`unexpected parse error in test: ${s}`);
  return c.nodes[0];
};

test("media in parens", () => {
  strictEqual(evaluateMediaInParens(r`(width > 100px)`), "unknown");
  strictEqual(evaluateMediaInParens(r`((orientation: portrait) and (monochrome))`), "unknown");
});

test("media in parens parse errors", () => {
  strictEqual(evaluateMediaInParens(""), "false");
  strictEqual(evaluateMediaInParens("???"), "false");
  strictEqual(evaluateMediaInParens(")("), "false");
});

test("media in parens string input", () => {
  strictEqual(evaluateMediaInParens("width > 100px"), "unknown");
});
