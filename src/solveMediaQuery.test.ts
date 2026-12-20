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

test("media query string input", () => {
  strictEqual(solveMediaQuery("screen"), "unknown");
  strictEqual(solveMediaQuery("???"), "false");
});

test("media query print type", () => {
  strictEqual(solveMediaQuery(r`print`, { isMediaTypeScreen: "true" }), "false");
  strictEqual(solveMediaQuery(r`print`, { isMediaTypeScreen: "false" }), "true");
});

test("media query legacy browser with only prefix", () => {
  strictEqual(solveMediaQuery(r`only screen`, { isLegacyBrowser: "true" }), "false");
  strictEqual(solveMediaQuery(r`only screen`, { isLegacyBrowser: "false" }), "unknown");
  strictEqual(solveMediaQuery(r`screen`, { isLegacyBrowser: "true" }), "unknown");
});
