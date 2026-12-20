import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type { FeatureNode } from "media-query-parser";
import { isParserError, parseMediaFeature, parseMediaQueryList } from "media-query-parser";
import {
  createEvaluatorConfig,
  evaluateMediaQueryList,
  evaluateMediaQueryList_,
} from "./evaluateMediaQueryList.ts";
import { isValueRatio } from "./valueHelpers.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaQueryList(s);

const evaluateUnknownFeature = (f: FeatureNode) => {
  if (f.feature === "aspect-ratio" && f.context === "value") {
    const n =
      isValueRatio(f.value) &&
      (f.value._t === "number" ? f.value.value : f.value.left / f.value.right);
    return n === 2 ? "true" : "false";
  }
  return "unknown";
};

test("simple", () => {
  strictEqual(evaluateMediaQueryList(r``), "true");
  strictEqual(evaluateMediaQueryList(r`all`), "true");
  strictEqual(evaluateMediaQueryList(r`screen`), "unknown");
  strictEqual(evaluateMediaQueryList(r`print`), "unknown");
  strictEqual(evaluateMediaQueryList(r`not all`), "false");
  strictEqual(evaluateMediaQueryList(r`screen`, { isMediaTypeScreen: "true" }), "true");
  strictEqual(evaluateMediaQueryList(r`screen`, { isMediaTypeScreen: "false" }), "false");
  strictEqual(evaluateMediaQueryList(r`print`, { isMediaTypeScreen: "true" }), "false");
  strictEqual(evaluateMediaQueryList(r`print`, { isMediaTypeScreen: "false" }), "true");
});

test("mql combos", () => {
  strictEqual(evaluateMediaQueryList(r`not all, not all`), "false");
  strictEqual(evaluateMediaQueryList(r`not all, all`), "true");
  strictEqual(evaluateMediaQueryList(r`all, screen`), "true");
  strictEqual(evaluateMediaQueryList(r`screen, screen`), "unknown");
});

test("unknown type", () => {
  strictEqual(evaluateMediaQueryList(r`audial`), "false");
});

test("unknown feature", () => {
  strictEqual(evaluateMediaQueryList(r`(ainsley: harriott)`), "false");
});

test("boolean features", () => {
  strictEqual(evaluateMediaQueryList(r`(width)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(orientation)`), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio)`), "unknown");
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio)`, {
      evaluateUnknownFeature: (f) =>
        f.feature === "aspect-ratio" && f.context === "boolean" ? "true" : "false",
    }),
    "true",
  );
});

test("display-mode values", () => {
  strictEqual(evaluateMediaQueryList(r`(display-mode: application)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: fullscreen)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: picture-in-picture)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: browser)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: villain)`), "false");
});

test("ua-color-scheme", () => {
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme: light)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme: dark)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme: sepia)`), "false");
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme)`), "true");
});

test("prefers-bold-text", () => {
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text: bold)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text: no-preference)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text: bolder)`), "false");
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text)`), "unknown");
});

test("no-preference evaluates false in boolean context", () => {
  strictEqual(evaluateMediaQueryList(r`(prefers-reduced-motion)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-reduced-transparency)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-contrast)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-reduced-data)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-color-scheme)`), "true");
});

test("value features", () => {
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2/1)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2/1)`, { evaluateUnknownFeature }), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2)`, { evaluateUnknownFeature }), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 4/2)`, { evaluateUnknownFeature }), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 3)`, { evaluateUnknownFeature }), "false");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 6/2)`, { evaluateUnknownFeature }), "false");
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`, { evaluateUnknownFeature }),
    "false",
  );
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio: 2e5/1e5)`, { evaluateUnknownFeature }),
    "true",
  );
});

test("range features", () => {
  strictEqual(evaluateMediaQueryList(r`(width > 1000px)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(width > -1px)`), "true");
  strictEqual(evaluateMediaQueryList(r`(min-width: -1px)`), "true");
  strictEqual(evaluateMediaQueryList(r`(width < -1px)`), "false");
  strictEqual(evaluateMediaQueryList(r`(max-width: -1px)`), "false");
});

test("mq conditions (and)", () => {
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution >= 0x)`), "true");
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution = 0x)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution = -1x)`), "false");
  strictEqual(evaluateMediaQueryList(r`(width > 0) and (resolution = 0x)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution = -1x)`), "false");
  strictEqual(evaluateMediaQueryList(r`(width < 0) and (resolution = -1x)`), "false");
});

test("mq conditions (or)", () => {
  strictEqual(evaluateMediaQueryList(r`((width >= 0) or (resolution >= 0x))`), "true");
  strictEqual(evaluateMediaQueryList(r`((width >= 0) or (resolution = 0x))`), "true");
  strictEqual(evaluateMediaQueryList(r`((width >= 0) or (resolution = -1x))`), "true");
  strictEqual(evaluateMediaQueryList(r`((width > 0) or (resolution = 0x))`), "unknown");
  strictEqual(evaluateMediaQueryList(r`((width > 0) or (resolution = -1x))`), "unknown");
  strictEqual(evaluateMediaQueryList(r`((width < 0) or (resolution = -1x))`), "false");
});

test("mq conditions (not)", () => {
  strictEqual(evaluateMediaQueryList(r`(not (width >= 0))`), "false");
  strictEqual(evaluateMediaQueryList(r`(not (width > 0))`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(not (width < 0))`), "true");
});

test("query list string input", () => {
  strictEqual(evaluateMediaQueryList("(width > 100px)"), "unknown");
  strictEqual(evaluateMediaQueryList("???"), "false");
});

test("query list parser error input", () => {
  const err = parseMediaFeature("???");
  if (!isParserError(err)) throw new Error("expected a parser error");
  strictEqual(evaluateMediaQueryList(err), "false");
});

test("query list with no queries", () => {
  strictEqual(
    evaluateMediaQueryList_({ _t: "query-list", nodes: [] }, createEvaluatorConfig()),
    "true",
  );
});

test("query list with empty queries", () => {
  strictEqual(evaluateMediaQueryList(r`,`), "false");
  strictEqual(evaluateMediaQueryList(r`screen,,print`), "unknown");
});

test("general enclosed", () => {
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`), "false");
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`, { evaluateGeneralEnclosed: () => "true" }),
    "true",
  );
});

test("discrete feature without values (js runtime)", () => {
  strictEqual(
    evaluateMediaQueryList(r`(my-discrete: x)`, {
      features: {
        "my-discrete": { type: "discrete" } as unknown as { type: "discrete"; values: string[] },
      },
    }),
    "false",
  );
});
