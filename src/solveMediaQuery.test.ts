import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { parseMediaQuery } from "media-query-parser";
import { solveMediaQuery } from "./solveMediaQuery.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaQuery(s);

test("media query", () => {
  strictEqual(solveMediaQuery(r``), "false");
  strictEqual(solveMediaQuery(r`all`), "true");
  strictEqual(solveMediaQuery(r`screen`, { isMediaTypeScreen: "true" }), "true");
  strictEqual(solveMediaQuery(r`not all, not all`), "false");
  strictEqual(solveMediaQuery(r`not all, all`), "false");
});
