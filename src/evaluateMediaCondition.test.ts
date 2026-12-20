import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaCondition } from "./evaluateMediaCondition.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaCondition(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

test("media condition", () => {
  strictEqual(evaluateMediaCondition(r`(width > 100px)`), "unknown");
  strictEqual(evaluateMediaCondition(r`((orientation: portrait) and (monochrome))`), "unknown");
});

test("media condition parse errors", () => {
  strictEqual(evaluateMediaCondition(""), "false");
  strictEqual(evaluateMediaCondition("???"), "false");
});

test("media condition string input", () => {
  strictEqual(evaluateMediaCondition("(width > 100px)"), "unknown");
});
