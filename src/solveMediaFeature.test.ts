import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import { parseMediaFeature } from "media-query-parser";
import { solveMediaFeature } from "./solveMediaFeature.ts";
import type { SolverConfigInput } from "./solveMediaQueryList.ts";

const r = ([s = ""]: TemplateStringsArray) => parseMediaFeature(s);

const customFeatures: SolverConfigInput["features"] = {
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
  strictEqual(solveMediaFeature(r``), "false");
  strictEqual(solveMediaFeature(r`((orientation: portrait) and (monochrome))`), "false");
  strictEqual(solveMediaFeature(r`(width > 100px)`, { isMediaTypeScreen: "true" }), "unknown");
  strictEqual(solveMediaFeature(r`general(enclosed)`), "false");
});

test("media feature string input", () => {
  strictEqual(solveMediaFeature("(width > 100px)"), "unknown");
  strictEqual(solveMediaFeature("???"), "false");
});

test("discrete feature in value context", () => {
  strictEqual(solveMediaFeature(r`(grid: 1)`), "unknown");
  strictEqual(solveMediaFeature(r`(grid: 0)`), "unknown");
  strictEqual(solveMediaFeature(r`(grid: 2)`), "false");
  strictEqual(solveMediaFeature(r`(grid: 1.5)`), "false");
  strictEqual(solveMediaFeature(r`(grid: 1)`, { solveUnknownFeature: () => "true" }), "true");
});

test("integer feature in value context", () => {
  strictEqual(solveMediaFeature(r`(color: 5)`), "unknown");
  strictEqual(solveMediaFeature(r`(color: -1)`), "false");
  strictEqual(solveMediaFeature(r`(color: 0)`), "unknown");
  strictEqual(solveMediaFeature(r`(color: 1.5)`), "false");
  strictEqual(solveMediaFeature(r`(my-int: 0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-int: 5)`, withCustom), "unknown");
});

test("length feature in value context", () => {
  strictEqual(solveMediaFeature(r`(width: 5px)`), "unknown");
  strictEqual(solveMediaFeature(r`(width: -1px)`), "false");
  strictEqual(solveMediaFeature(r`(width: 0px)`), "unknown");
  strictEqual(solveMediaFeature(r`(width: 0)`), "unknown");
  strictEqual(solveMediaFeature(r`(width: 5)`), "false");
  strictEqual(solveMediaFeature(r`(my-len: 0px)`, withCustom), "false");
});

test("ratio feature in value context", () => {
  strictEqual(solveMediaFeature(r`(aspect-ratio: 2/1)`), "unknown");
  strictEqual(solveMediaFeature(r`(aspect-ratio: 0/1)`), "unknown");
  strictEqual(solveMediaFeature(r`(aspect-ratio: 5px)`), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-a: 0/1)`, withCustom), "false");
});

test("resolution feature in value context", () => {
  strictEqual(solveMediaFeature(r`(resolution: 5x)`), "unknown");
  strictEqual(solveMediaFeature(r`(resolution: -1x)`), "false");
  strictEqual(solveMediaFeature(r`(resolution: 0x)`), "unknown");
  strictEqual(solveMediaFeature(r`(resolution: 5px)`), "false");
  strictEqual(solveMediaFeature(r`(my-res: 0x)`, withCustom), "false");
});

test("discrete feature in range context", () => {
  strictEqual(solveMediaFeature(r`(grid > 0)`), "false");
  strictEqual(solveMediaFeature(r`(orientation > 1)`), "false");
});

test("range feature with two operators", () => {
  strictEqual(solveMediaFeature(r`(100px < width < 200px)`), "unknown");
  strictEqual(solveMediaFeature(r`(100px <= width <= 200px)`), "unknown");
  strictEqual(solveMediaFeature(r`(-5px < width < -1px)`), "false");
});

test("ratio feature in range context", () => {
  strictEqual(solveMediaFeature(r`(aspect-ratio > 2)`), "unknown");
  strictEqual(solveMediaFeature(r`(aspect-ratio > 2/1)`), "unknown");
  strictEqual(solveMediaFeature(r`(aspect-ratio > 5px)`), "false");
  strictEqual(solveMediaFeature(r`(aspect-ratio = 0/1)`), "unknown");
  strictEqual(solveMediaFeature(r`(aspect-ratio <= 0/1)`), "unknown");
  strictEqual(solveMediaFeature(r`(aspect-ratio >= 0/1)`), "unknown");
  strictEqual(solveMediaFeature(r`(aspect-ratio > 0/1)`), "unknown");
  strictEqual(solveMediaFeature(r`(my-ratio-a = 0/1)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-a <= 0/1)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-a < 0/1)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-a > 0/0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-a < 0/0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-b > 0/0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-b < 0/0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-ratio-a > 0/1)`, withCustom), "true");
  strictEqual(solveMediaFeature(r`(my-ratio-b >= 0/1)`, withCustom), "true");
  strictEqual(solveMediaFeature(r`(my-ratio-b <= 1/0)`, withCustom), "true");
  strictEqual(solveMediaFeature(r`(my-ratio-b < 1/0)`, withCustom), "true");
});

test("integer feature in range context", () => {
  strictEqual(solveMediaFeature(r`(color > 5)`), "unknown");
  strictEqual(solveMediaFeature(r`(color = -1)`), "false");
  strictEqual(solveMediaFeature(r`(color = 0)`), "unknown");
  strictEqual(solveMediaFeature(r`(color <= -1)`), "false");
  strictEqual(solveMediaFeature(r`(color < 0)`), "false");
  strictEqual(solveMediaFeature(r`(color < 1)`), "unknown");
  strictEqual(solveMediaFeature(r`(color >= 0)`), "true");
  strictEqual(solveMediaFeature(r`(color > -1)`), "true");
  strictEqual(solveMediaFeature(r`(color > 1.5)`), "false");
  strictEqual(solveMediaFeature(r`(my-int = 0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-int <= 0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-int < 0)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-int < 1)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-int >= 1)`, withCustom), "true");
  strictEqual(solveMediaFeature(r`(my-int > 0)`, withCustom), "true");
});

test("length feature in range context", () => {
  strictEqual(solveMediaFeature(r`(width > 1000px)`), "unknown");
  strictEqual(solveMediaFeature(r`(width = -1px)`), "false");
  strictEqual(solveMediaFeature(r`(width <= -1px)`), "false");
  strictEqual(solveMediaFeature(r`(width < 0px)`), "false");
  strictEqual(solveMediaFeature(r`(width >= 0px)`), "true");
  strictEqual(solveMediaFeature(r`(width > -1px)`), "true");
  strictEqual(solveMediaFeature(r`(width > 5)`), "false");
  strictEqual(solveMediaFeature(r`(my-len = 0px)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-len <= 0px)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-len >= 1px)`, withCustom), "unknown");
  strictEqual(solveMediaFeature(r`(my-len > 0px)`, withCustom), "true");
});

test("resolution feature in range context", () => {
  strictEqual(solveMediaFeature(r`(resolution >= 0x)`), "true");
  strictEqual(solveMediaFeature(r`(resolution = 0x)`), "unknown");
  strictEqual(solveMediaFeature(r`(resolution = -1x)`), "false");
  strictEqual(solveMediaFeature(r`(resolution >= -1x)`), "true");
  strictEqual(solveMediaFeature(r`(resolution <= -1x)`), "false");
  strictEqual(solveMediaFeature(r`(resolution < 0x)`), "false");
  strictEqual(solveMediaFeature(r`(resolution > -1x)`), "true");
  strictEqual(solveMediaFeature(r`(resolution > 5px)`), "false");
  strictEqual(solveMediaFeature(r`(my-res = 0x)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-res <= 0x)`, withCustom), "false");
  strictEqual(solveMediaFeature(r`(my-res >= 1x)`, withCustom), "unknown");
  strictEqual(solveMediaFeature(r`(my-res > 0x)`, withCustom), "true");
});

test("min- and max- prefixes", () => {
  strictEqual(solveMediaFeature(r`(min-width: 5px)`), "unknown");
  strictEqual(solveMediaFeature(r`(min-width: -1px)`), "true");
  strictEqual(solveMediaFeature(r`(max-width: -1px)`), "false");
  strictEqual(solveMediaFeature(r`(min-width > 5px)`), "false");
  strictEqual(solveMediaFeature(r`(min-orientation: portrait)`), "false");
});
