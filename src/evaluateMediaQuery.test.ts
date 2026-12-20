import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { isParserError, parseMediaQuery } from "media-query-parser";
import { evaluateMediaQuery } from "./evaluateMediaQuery.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaQuery(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

test("media query", () => {
  strictEqual(evaluateMediaQuery(r`all`), "true");
  strictEqual(evaluateMediaQuery(r`screen`), "unknown");
  strictEqual(evaluateMediaQuery(r`print`), "unknown");
  strictEqual(evaluateMediaQuery(r`audial`), "false");
  strictEqual(evaluateMediaQuery(r`(width > 100px)`), "unknown");
  strictEqual(evaluateMediaQuery(r`not all`), "false");
  strictEqual(evaluateMediaQuery(r`not screen`), "unknown");
  strictEqual(evaluateMediaQuery(r`not print`), "unknown");
});

test("media query parse errors", () => {
  strictEqual(evaluateMediaQuery(""), "false");
  strictEqual(evaluateMediaQuery("not all, not all"), "false");
  strictEqual(evaluateMediaQuery("not all, all"), "false");
  strictEqual(evaluateMediaQuery("???"), "false");
});

test("media query string input", () => {
  strictEqual(evaluateMediaQuery("screen"), "unknown");
  strictEqual(evaluateMediaQuery("print", { isPrint: "true" }), "true");
});

test("media query print environment", () => {
  strictEqual(evaluateMediaQuery(r`print`, { isPrint: "true" }), "true");
  strictEqual(evaluateMediaQuery(r`print`, { isPrint: "false" }), "false");
  strictEqual(evaluateMediaQuery(r`print`, { isPrint: "unknown" }), "unknown");
  strictEqual(evaluateMediaQuery(r`screen`, { isPrint: "true" }), "false");
  strictEqual(evaluateMediaQuery(r`screen`, { isPrint: "false" }), "true");
  strictEqual(evaluateMediaQuery(r`screen`, { isPrint: "unknown" }), "unknown");
});

test("media query only prefix is a no-op", () => {
  strictEqual(evaluateMediaQuery(r`only screen`), "unknown");
  strictEqual(evaluateMediaQuery(r`only print`), "unknown");
  strictEqual(evaluateMediaQuery(r`only screen`, { isPrint: "true" }), "false");
  strictEqual(evaluateMediaQuery(r`only print`, { isPrint: "true" }), "true");
});
