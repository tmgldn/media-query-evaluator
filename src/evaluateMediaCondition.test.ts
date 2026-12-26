import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type { ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaCondition } from "./evaluateMediaCondition.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaCondition(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

const errorNode = (): ParserError => ({ _errid: "INVALID_QUERY", start: 0, end: 0 });

test("media condition", () => {
  strictEqual(evaluateMediaCondition(r`(width > 100px)`), "unknown");
  strictEqual(evaluateMediaCondition(r`((orientation: portrait) and (monochrome))`), "unknown");
});

test("media condition parse errors", () => {
  // string inputs: parser errors surface as "syntax-error"
  strictEqual(evaluateMediaCondition(""), "syntax-error");
  strictEqual(evaluateMediaCondition("???"), "syntax-error");
  // node inputs bypass the revision parse check; an error node yields "false"
  strictEqual(evaluateMediaCondition(errorNode()), "false");
});

test("media condition string input", () => {
  strictEqual(evaluateMediaCondition("(width > 100px)"), "unknown");
});

test("media condition revision gate", () => {
  strictEqual(
    evaluateMediaCondition("(width > 100px)", { revision: "mq3@2012-06-19" }),
    "syntax-error",
  );
  strictEqual(
    evaluateMediaCondition("((a) or (b))", { revision: "mq3@2012-06-19" }),
    "syntax-error",
  );
  strictEqual(
    evaluateMediaCondition("(min-width: 5px)", { revision: "mq3@2012-06-19" }),
    "unknown",
  );
});
