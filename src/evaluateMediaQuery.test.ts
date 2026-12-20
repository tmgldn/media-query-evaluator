import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { parseMediaQuery } from "media-query-parser";
import { evaluateMediaQuery } from "./evaluateMediaQuery.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaQuery(s);

test("media query", () => {
  strictEqual(evaluateMediaQuery(r``), "false");
  strictEqual(evaluateMediaQuery(r`all`), "true");
  strictEqual(evaluateMediaQuery(r`screen`, { isMediaTypeScreen: "true" }), "true");
  strictEqual(evaluateMediaQuery(r`not all, not all`), "false");
  strictEqual(evaluateMediaQuery(r`not all, all`), "false");
});

test("media query string input", () => {
  strictEqual(evaluateMediaQuery("screen"), "unknown");
  strictEqual(evaluateMediaQuery("???"), "false");
});

test("media query print type", () => {
  strictEqual(evaluateMediaQuery(r`print`, { isMediaTypeScreen: "true" }), "false");
  strictEqual(evaluateMediaQuery(r`print`, { isMediaTypeScreen: "false" }), "true");
});

test("media query legacy browser with only prefix", () => {
  strictEqual(evaluateMediaQuery(r`only screen`, { isLegacyBrowser: "true" }), "false");
  strictEqual(evaluateMediaQuery(r`only screen`, { isLegacyBrowser: "false" }), "unknown");
  strictEqual(evaluateMediaQuery(r`screen`, { isLegacyBrowser: "true" }), "unknown");
});
