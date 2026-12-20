import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { isParserError, parseMediaFeature } from "media-query-parser";
import { evaluateMediaFeature } from "./evaluateMediaFeature.ts";
import type { FeatureKnowledge } from "./evaluateMediaQueryList.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaFeature(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

const customFeatures: Record<string, FeatureKnowledge> = {
  "my-int": { type: "range", valueType: "integer", canBeZero: false, canBeNegative: false },
  "my-len": { type: "range", valueType: "length", canBeZero: false, canBeNegative: false },
  "my-res": { type: "range", valueType: "resolution", canBeZero: false, canBeNegative: false },
  "my-ratio-a": {
    type: "range",
    valueType: "ratio",
    canNumeratorBeZero: false,
    canDenominatorBeZero: true,
  },
  "my-ratio-b": {
    type: "range",
    valueType: "ratio",
    canNumeratorBeZero: true,
    canDenominatorBeZero: false,
  },
};
const withCustom = { features: customFeatures };

test("media feature", () => {
  strictEqual(evaluateMediaFeature(r`(width > 100px)`), "unknown");
});

test("media feature parse errors", () => {
  strictEqual(evaluateMediaFeature(""), "false");
  strictEqual(evaluateMediaFeature("((orientation: portrait) and (monochrome))"), "false");
  strictEqual(evaluateMediaFeature("general(enclosed)"), "false");
});

test("media feature string input", () => {
  strictEqual(evaluateMediaFeature("(width > 100px)"), "unknown");
  strictEqual(evaluateMediaFeature("???"), "false");
});

test("discrete feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(grid: 1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(grid: 0)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(grid: 2)`), "false");
  strictEqual(evaluateMediaFeature(r`(grid: 1.5)`), "false");
  strictEqual(evaluateMediaFeature(r`(grid: 1)`, { resolveFeature: () => "true" }), "true");
});

test("integer feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(color: 5)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(color: -1)`), "false");
  strictEqual(evaluateMediaFeature(r`(color: 0)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(color: 1.5)`), "false");
  strictEqual(evaluateMediaFeature(r`(my-int: 0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-int: 5)`, withCustom), "unknown");
});

test("length feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(width: 5px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width: -1px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width: 0px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width: 0)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width: 5)`), "false");
  strictEqual(evaluateMediaFeature(r`(my-len: 0px)`, withCustom), "false");
});

test("ratio feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(aspect-ratio: 2/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio: 0/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio: 5px)`), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-a: 0/1)`, withCustom), "false");
});

test("resolution feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(resolution: 5x)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(resolution: -1x)`), "false");
  strictEqual(evaluateMediaFeature(r`(resolution: 0x)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(resolution: 5px)`), "false");
  strictEqual(evaluateMediaFeature(r`(my-res: 0x)`, withCustom), "false");
});

test("discrete feature in range context", () => {
  strictEqual(evaluateMediaFeature(r`(grid > 0)`), "false");
  strictEqual(evaluateMediaFeature(r`(orientation > 1)`), "false");
});

test("range feature with two operators", () => {
  strictEqual(evaluateMediaFeature(r`(100px < width < 200px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(100px <= width <= 200px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(-5px < width < -1px)`), "false");
});

test("ratio feature in range context", () => {
  strictEqual(evaluateMediaFeature(r`(aspect-ratio > 2)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio > 2/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio > 5px)`), "false");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio = 0/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio <= 0/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio >= 0/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio > 0/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(my-ratio-a = 0/1)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-a <= 0/1)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-a < 0/1)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-a > 0/0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-a < 0/0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-b > 0/0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-b < 0/0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-ratio-a > 0/1)`, withCustom), "true");
  strictEqual(evaluateMediaFeature(r`(my-ratio-b >= 0/1)`, withCustom), "true");
  strictEqual(evaluateMediaFeature(r`(my-ratio-b <= 1/0)`, withCustom), "true");
  strictEqual(evaluateMediaFeature(r`(my-ratio-b < 1/0)`, withCustom), "true");
});

test("integer feature in range context", () => {
  strictEqual(evaluateMediaFeature(r`(color > 5)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(color = -1)`), "false");
  strictEqual(evaluateMediaFeature(r`(color = 0)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(color <= -1)`), "false");
  strictEqual(evaluateMediaFeature(r`(color < 0)`), "false");
  strictEqual(evaluateMediaFeature(r`(color < 1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(color >= 0)`), "true");
  strictEqual(evaluateMediaFeature(r`(color > -1)`), "true");
  strictEqual(evaluateMediaFeature(r`(color > 1.5)`), "false");
  strictEqual(evaluateMediaFeature(r`(my-int = 0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-int <= 0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-int < 0)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-int < 1)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-int >= 1)`, withCustom), "true");
  strictEqual(evaluateMediaFeature(r`(my-int > 0)`, withCustom), "true");
});

test("length feature in range context", () => {
  strictEqual(evaluateMediaFeature(r`(width > 1000px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width = -1px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width <= -1px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width < 0px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width >= 0px)`), "true");
  strictEqual(evaluateMediaFeature(r`(width > -1px)`), "true");
  strictEqual(evaluateMediaFeature(r`(width > 5)`), "false");
  strictEqual(evaluateMediaFeature(r`(my-len = 0px)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-len <= 0px)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-len >= 1px)`, withCustom), "unknown");
  strictEqual(evaluateMediaFeature(r`(my-len > 0px)`, withCustom), "true");
});

test("resolution feature in range context", () => {
  strictEqual(evaluateMediaFeature(r`(resolution >= 0x)`), "true");
  strictEqual(evaluateMediaFeature(r`(resolution = 0x)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(resolution = -1x)`), "false");
  strictEqual(evaluateMediaFeature(r`(resolution >= -1x)`), "true");
  strictEqual(evaluateMediaFeature(r`(resolution <= -1x)`), "false");
  strictEqual(evaluateMediaFeature(r`(resolution < 0x)`), "false");
  strictEqual(evaluateMediaFeature(r`(resolution > -1x)`), "true");
  strictEqual(evaluateMediaFeature(r`(resolution > 5px)`), "false");
  strictEqual(evaluateMediaFeature(r`(my-res = 0x)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-res <= 0x)`, withCustom), "false");
  strictEqual(evaluateMediaFeature(r`(my-res >= 1x)`, withCustom), "unknown");
  strictEqual(evaluateMediaFeature(r`(my-res > 0x)`, withCustom), "true");
});

test("min- and max- prefixes", () => {
  strictEqual(evaluateMediaFeature(r`(min-width: 5px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(min-width: -1px)`), "true");
  strictEqual(evaluateMediaFeature(r`(max-width: -1px)`), "false");
  strictEqual(evaluateMediaFeature(r`(min-width > 5px)`), "false");
  strictEqual(evaluateMediaFeature(r`(min-orientation: portrait)`), "false");
});
