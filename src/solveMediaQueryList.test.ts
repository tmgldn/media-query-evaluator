import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type { FeatureNode } from "media-query-parser";
import { isParserError, parseMediaFeature, parseMediaQueryList } from "media-query-parser";
import {
  createSolverConfig,
  solveMediaQueryList,
  solveMediaQueryList_,
} from "./solveMediaQueryList.ts";
import { isValueRatio } from "./valueHelpers.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaQueryList(s);

const solveUnknownFeature = (f: FeatureNode) => {
  if (f.feature === "aspect-ratio" && f.context === "value") {
    const n =
      isValueRatio(f.value) &&
      (f.value._t === "number" ? f.value.value : f.value.left / f.value.right);
    return n === 2 ? "true" : "false";
  }
  return "unknown";
};

test("simple", () => {
  strictEqual(solveMediaQueryList(r``), "true");
  strictEqual(solveMediaQueryList(r`all`), "true");
  strictEqual(solveMediaQueryList(r`screen`), "unknown");
  strictEqual(solveMediaQueryList(r`print`), "unknown");
  strictEqual(solveMediaQueryList(r`not all`), "false");
  strictEqual(solveMediaQueryList(r`screen`, { isMediaTypeScreen: "true" }), "true");
  strictEqual(solveMediaQueryList(r`screen`, { isMediaTypeScreen: "false" }), "false");
  strictEqual(solveMediaQueryList(r`print`, { isMediaTypeScreen: "true" }), "false");
  strictEqual(solveMediaQueryList(r`print`, { isMediaTypeScreen: "false" }), "true");
});

test("mql combos", () => {
  strictEqual(solveMediaQueryList(r`not all, not all`), "false");
  strictEqual(solveMediaQueryList(r`not all, all`), "true");
  strictEqual(solveMediaQueryList(r`all, screen`), "true");
  strictEqual(solveMediaQueryList(r`screen, screen`), "unknown");
});

test("unknown type", () => {
  strictEqual(solveMediaQueryList(r`audial`), "false");
});

test("unknown feature", () => {
  strictEqual(solveMediaQueryList(r`(ainsley: harriott)`), "false");
});

test("boolean features", () => {
  strictEqual(solveMediaQueryList(r`(width)`), "unknown");
  strictEqual(solveMediaQueryList(r`(orientation)`), "true");
  strictEqual(solveMediaQueryList(r`(aspect-ratio)`), "unknown");
  strictEqual(
    solveMediaQueryList(r`(aspect-ratio)`, {
      solveUnknownFeature: (f) =>
        f.feature === "aspect-ratio" && f.context === "boolean" ? "true" : "false",
    }),
    "true",
  );
});

test("display-mode values", () => {
  strictEqual(solveMediaQueryList(r`(display-mode: application)`), "unknown");
  strictEqual(solveMediaQueryList(r`(display-mode: fullscreen)`), "unknown");
  strictEqual(solveMediaQueryList(r`(display-mode: picture-in-picture)`), "unknown");
  strictEqual(solveMediaQueryList(r`(display-mode: browser)`), "unknown");
  strictEqual(solveMediaQueryList(r`(display-mode: villain)`), "false");
});

test("ua-color-scheme", () => {
  strictEqual(solveMediaQueryList(r`(ua-color-scheme: light)`), "unknown");
  strictEqual(solveMediaQueryList(r`(ua-color-scheme: dark)`), "unknown");
  strictEqual(solveMediaQueryList(r`(ua-color-scheme: sepia)`), "false");
  strictEqual(solveMediaQueryList(r`(ua-color-scheme)`), "true");
});

test("prefers-bold-text", () => {
  strictEqual(solveMediaQueryList(r`(prefers-bold-text: bold)`), "unknown");
  strictEqual(solveMediaQueryList(r`(prefers-bold-text: no-preference)`), "unknown");
  strictEqual(solveMediaQueryList(r`(prefers-bold-text: bolder)`), "false");
  strictEqual(solveMediaQueryList(r`(prefers-bold-text)`), "unknown");
});

test("no-preference evaluates false in boolean context", () => {
  strictEqual(solveMediaQueryList(r`(prefers-reduced-motion)`), "unknown");
  strictEqual(solveMediaQueryList(r`(prefers-reduced-transparency)`), "unknown");
  strictEqual(solveMediaQueryList(r`(prefers-contrast)`), "unknown");
  strictEqual(solveMediaQueryList(r`(prefers-reduced-data)`), "unknown");
  strictEqual(solveMediaQueryList(r`(prefers-color-scheme)`), "true");
});

test("value features", () => {
  strictEqual(solveMediaQueryList(r`(aspect-ratio: 2/1)`), "unknown");
  strictEqual(solveMediaQueryList(r`(aspect-ratio: 2/1)`, { solveUnknownFeature }), "true");
  strictEqual(solveMediaQueryList(r`(aspect-ratio: 2)`, { solveUnknownFeature }), "true");
  strictEqual(solveMediaQueryList(r`(aspect-ratio: 4/2)`, { solveUnknownFeature }), "true");
  strictEqual(solveMediaQueryList(r`(aspect-ratio: 3)`, { solveUnknownFeature }), "false");
  strictEqual(solveMediaQueryList(r`(aspect-ratio: 6/2)`, { solveUnknownFeature }), "false");
  strictEqual(solveMediaQueryList(r`(aspect-ratio: -2/-1)`, { solveUnknownFeature }), "false");
  strictEqual(solveMediaQueryList(r`(aspect-ratio: 2e5/1e5)`, { solveUnknownFeature }), "true");
});

test("range features", () => {
  strictEqual(solveMediaQueryList(r`(width > 1000px)`), "unknown");
  strictEqual(solveMediaQueryList(r`(width > -1px)`), "true");
  strictEqual(solveMediaQueryList(r`(min-width: -1px)`), "true");
  strictEqual(solveMediaQueryList(r`(width < -1px)`), "false");
  strictEqual(solveMediaQueryList(r`(max-width: -1px)`), "false");
});

test("mq conditions (and)", () => {
  strictEqual(solveMediaQueryList(r`(width >= 0) and (resolution >= 0x)`), "true");
  strictEqual(solveMediaQueryList(r`(width >= 0) and (resolution = 0x)`), "unknown");
  strictEqual(solveMediaQueryList(r`(width >= 0) and (resolution = -1x)`), "false");
  strictEqual(solveMediaQueryList(r`(width > 0) and (resolution = 0x)`), "unknown");
  strictEqual(solveMediaQueryList(r`(width >= 0) and (resolution = -1x)`), "false");
  strictEqual(solveMediaQueryList(r`(width < 0) and (resolution = -1x)`), "false");
});

test("mq conditions (or)", () => {
  strictEqual(solveMediaQueryList(r`((width >= 0) or (resolution >= 0x))`), "true");
  strictEqual(solveMediaQueryList(r`((width >= 0) or (resolution = 0x))`), "true");
  strictEqual(solveMediaQueryList(r`((width >= 0) or (resolution = -1x))`), "true");
  strictEqual(solveMediaQueryList(r`((width > 0) or (resolution = 0x))`), "unknown");
  strictEqual(solveMediaQueryList(r`((width > 0) or (resolution = -1x))`), "unknown");
  strictEqual(solveMediaQueryList(r`((width < 0) or (resolution = -1x))`), "false");
});

test("mq conditions (not)", () => {
  strictEqual(solveMediaQueryList(r`(not (width >= 0))`), "false");
  strictEqual(solveMediaQueryList(r`(not (width > 0))`), "unknown");
  strictEqual(solveMediaQueryList(r`(not (width < 0))`), "true");
});

test("query list string input", () => {
  strictEqual(solveMediaQueryList("(width > 100px)"), "unknown");
  strictEqual(solveMediaQueryList("???"), "false");
});

test("query list parser error input", () => {
  const err = parseMediaFeature("???");
  if (!isParserError(err)) throw new Error("expected a parser error");
  strictEqual(solveMediaQueryList(err), "false");
});

test("query list with no queries", () => {
  strictEqual(solveMediaQueryList_({ _t: "query-list", nodes: [] }, createSolverConfig()), "true");
});

test("query list with empty queries", () => {
  strictEqual(solveMediaQueryList(r`,`), "false");
  strictEqual(solveMediaQueryList(r`screen,,print`), "unknown");
});

test("general enclosed", () => {
  strictEqual(solveMediaQueryList(r`(aspect-ratio: -2/-1)`), "false");
  strictEqual(
    solveMediaQueryList(r`(aspect-ratio: -2/-1)`, { solveGeneralEnclosed: () => "true" }),
    "true",
  );
});

test("discrete feature without values (js runtime)", () => {
  strictEqual(
    solveMediaQueryList(r`(my-discrete: x)`, {
      features: {
        "my-discrete": { type: "discrete" } as unknown as { type: "discrete"; values: string[] },
      },
    }),
    "false",
  );
});
