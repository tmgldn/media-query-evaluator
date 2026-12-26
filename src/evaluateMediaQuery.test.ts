import { strictEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import type { ParserError } from "media-query-parser";
import { isParserError, parseMediaQuery } from "media-query-parser";
import { evaluateMediaQuery } from "./evaluateMediaQuery.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaQuery(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

const errorNode = (): ParserError => ({ _errid: "INVALID_QUERY", start: 0, end: 0 });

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
  // string inputs: parser errors surface as "syntax-error"
  strictEqual(evaluateMediaQuery(""), "syntax-error");
  strictEqual(evaluateMediaQuery("not all, not all"), "syntax-error");
  strictEqual(evaluateMediaQuery("not all, all"), "syntax-error");
  strictEqual(evaluateMediaQuery("???"), "syntax-error");
  strictEqual(evaluateMediaQuery("layer"), "syntax-error");
  // node inputs bypass the revision parse check; an error node yields "false"
  strictEqual(evaluateMediaQuery(errorNode()), "false");
});

test("media query string input", () => {
  strictEqual(evaluateMediaQuery("screen"), "unknown");
  strictEqual(evaluateMediaQuery("print", { env: { type: "print" } }), "true");
});

test("media query print environment", () => {
  strictEqual(evaluateMediaQuery(r`print`, { env: { type: "print" } }), "true");
  strictEqual(evaluateMediaQuery(r`print`, { env: { type: "screen" } }), "false");
  strictEqual(evaluateMediaQuery(r`print`, { env: { type: "unknown" } }), "unknown");
  strictEqual(evaluateMediaQuery(r`screen`, { env: { type: "print" } }), "false");
  strictEqual(evaluateMediaQuery(r`screen`, { env: { type: "screen" } }), "true");
  strictEqual(evaluateMediaQuery(r`screen`, { env: { type: "unknown" } }), "unknown");
});

test("media query only prefix is a no-op", () => {
  strictEqual(evaluateMediaQuery(r`only screen`), "unknown");
  strictEqual(evaluateMediaQuery(r`only print`), "unknown");
  strictEqual(evaluateMediaQuery(r`only screen`, { env: { type: "print" } }), "false");
  strictEqual(evaluateMediaQuery(r`only print`, { env: { type: "print" } }), "true");
});

test("media query revision gate", () => {
  // range context does not exist in the mq3 grammar → syntax-error
  strictEqual(
    evaluateMediaQuery("(width > 100px)", { revision: "mq3@2012-06-19" }),
    "syntax-error",
  );
  // MQ3 grammar includes not/only prefixes (present since the first 2001 WD);
  // mqp >= 3.2.0 parses them spec-correctly, so this evaluates, not syntax-errors
  strictEqual(evaluateMediaQuery("not screen", { revision: "mq3@2012-06-19" }), "unknown");
  // mq3-legal queries still evaluate
  strictEqual(
    evaluateMediaQuery("screen and (min-width: 5px)", { revision: "mq3@2012-06-19" }),
    "unknown",
  );
  // mq4+ revisions accept range context
  strictEqual(evaluateMediaQuery("(width > 100px)", { revision: "mq4@2014-06-05" }), "unknown");
});

test("media query env.type validation", () => {
  throws(
    () => evaluateMediaQuery(r`screen`, { env: { type: "yes" as "screen" } }),
    /env\.type option must be "screen", "print", or "unknown"/,
  );
});
