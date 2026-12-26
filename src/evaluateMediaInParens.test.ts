import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type { ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaInParens } from "./evaluateMediaInParens.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const c = parseMediaCondition(s);
  if (isParserError(c)) throw new Error(`unexpected parse error in test: ${s}`);
  return c.nodes[0];
};

const errorNode = (): ParserError => ({ _errid: "INVALID_QUERY", start: 0, end: 0 });

test("media in parens", () => {
  strictEqual(evaluateMediaInParens(r`(width > 100px)`), "unknown");
  strictEqual(evaluateMediaInParens(r`((orientation: portrait) and (monochrome))`), "unknown");
});

test("media in parens parse errors", () => {
  // "()" and "(???)" are not parser errors: the parser recovers them as
  // general-enclosed, whose v2 default is "false" (closed world).
  strictEqual(evaluateMediaInParens(""), "false");
  strictEqual(evaluateMediaInParens("???"), "false");
  // a genuine parser error on a string input surfaces as "syntax-error"
  strictEqual(evaluateMediaInParens(")("), "syntax-error");
  // node inputs bypass the revision parse check; an error node yields "false"
  strictEqual(evaluateMediaInParens(errorNode() as never), "false");
});

test("media in parens string input", () => {
  strictEqual(evaluateMediaInParens("width > 100px"), "unknown");
});

test("media in parens general-enclosed override", () => {
  strictEqual(
    evaluateMediaInParens("???", { customEvaluateGeneralEnclosed: () => "true" }),
    "true",
  );
});

test("media in parens revision gate", () => {
  strictEqual(
    evaluateMediaInParens("width > 100px", { revision: "mq3@2012-06-19" }),
    "syntax-error",
  );
  strictEqual(evaluateMediaInParens("min-width: 5px", { revision: "mq3@2012-06-19" }), "unknown");
});
