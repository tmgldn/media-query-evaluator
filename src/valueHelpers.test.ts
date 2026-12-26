import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type { RatioNode } from "media-query-parser";
import {
  compareLength,
  compareRatio,
  compareResolution,
  isValueInteger,
  isValueLength,
  isValueRatio,
  isValueResolution,
} from "./valueHelpers.ts";

const num = <V extends number, F extends "number" | "integer" = "integer">(value: V, flag?: F) => ({
  _t: "number" as const,
  value,
  flag: (flag ?? "integer") as F,
  start: 0,
  end: 0,
});
const dim = <U extends string>(value: number, unit: U) => ({
  _t: "dimension" as const,
  value,
  unit,
  start: 0,
  end: 0,
});
const ratio = (left: number, right: number): RatioNode => ({
  _t: "ratio",
  left,
  right,
  start: 0,
  end: 0,
});

test("isValueInteger", () => {
  strictEqual(isValueInteger(num(5)), true);
  strictEqual(isValueInteger(num(5, "number")), false);
  strictEqual(isValueInteger(dim(5, "px")), false);
  strictEqual(isValueInteger(ratio(1, 2)), false);
});

test("isValueLength", () => {
  strictEqual(isValueLength(dim(5, "px")), true);
  strictEqual(isValueLength(dim(5, "em")), true);
  strictEqual(isValueLength(dim(5, "x")), false);
  strictEqual(isValueLength(num(0)), true);
  strictEqual(isValueLength(num(5)), false);
  strictEqual(isValueLength(num(0, "number")), false);
  strictEqual(isValueLength(ratio(1, 2)), false);
});

test("isValueResolution", () => {
  strictEqual(isValueResolution(dim(5, "x")), true);
  strictEqual(isValueResolution(dim(5, "dpi")), true);
  strictEqual(isValueResolution(dim(5, "px")), false);
  strictEqual(isValueResolution(num(0)), false);
  strictEqual(isValueResolution(ratio(1, 2)), false);
});

test("isValueRatio", () => {
  strictEqual(isValueRatio(ratio(1, 2)), true);
  strictEqual(isValueRatio(num(5)), true);
  strictEqual(isValueRatio(num(0)), true);
  strictEqual(isValueRatio(num(-1)), false);
  strictEqual(isValueRatio(num(1.5, "number")), false);
  strictEqual(isValueRatio(dim(5, "px")), false);
});

test("compareLength absolute vs absolute", () => {
  strictEqual(compareLength(dim(96, "px"), dim(1, "in")), "eq");
  strictEqual(compareLength(dim(2, "in"), dim(96, "px")), "gt");
  strictEqual(compareLength(dim(96, "px"), dim(2, "in")), "lt");
});

test("compareLength absolute vs relative", () => {
  strictEqual(compareLength(dim(0, "px"), dim(0, "em")), "eq");
  strictEqual(compareLength(dim(0, "px"), dim(1, "em")), "unknown");
  strictEqual(compareLength(dim(1, "px"), dim(0, "em")), "unknown");
  strictEqual(compareLength(dim(1, "px"), dim(1, "em")), "unknown");
});

test("compareLength relative vs absolute", () => {
  strictEqual(compareLength(dim(0, "em"), dim(0, "px")), "eq");
  strictEqual(compareLength(dim(1, "em"), dim(1, "px")), "unknown");
  strictEqual(compareLength(dim(1, "em"), dim(0, "px")), "unknown");
});

test("compareLength relative vs relative", () => {
  strictEqual(compareLength(dim(0, "em"), dim(0, "vw")), "eq");
  strictEqual(compareLength(dim(0, "em"), dim(1, "vw")), "unknown");
  strictEqual(compareLength(dim(1, "em"), dim(0, "vw")), "unknown");
  strictEqual(compareLength(dim(1, "em"), dim(1, "vw")), "unknown");
});

test("compareLength number nodes", () => {
  strictEqual(compareLength(num(0), dim(0, "px")), "eq");
  strictEqual(compareLength(num(0), num(0)), "eq");
  strictEqual(compareLength(dim(1, "px"), num(0)), "gt");
});

test("compareRatio zero ratios", () => {
  strictEqual(compareRatio(ratio(0, 0), ratio(0, 0)), "eq");
  strictEqual(compareRatio(ratio(0, 0), ratio(1, 1)), "incomparable");
  strictEqual(compareRatio(ratio(1, 1), ratio(0, 0)), "incomparable");
});

test("compareRatio zero numerators and denominators", () => {
  strictEqual(compareRatio(ratio(0, 1), ratio(0, 2)), "eq");
  strictEqual(compareRatio(ratio(1, 0), ratio(2, 0)), "eq");
  strictEqual(compareRatio(ratio(0, 1), ratio(1, 1)), "lt");
  strictEqual(compareRatio(ratio(1, 1), ratio(0, 1)), "gt");
});

test("compareRatio equality and ordering", () => {
  strictEqual(compareRatio(ratio(1, 2), ratio(2, 4)), "eq");
  strictEqual(compareRatio(ratio(1, 2), ratio(1, 3)), "gt");
  strictEqual(compareRatio(ratio(1, 3), ratio(1, 2)), "lt");
});

test("compareRatio number nodes", () => {
  strictEqual(compareRatio(num(2), ratio(2, 1)), "eq");
  strictEqual(compareRatio(ratio(2, 1), num(2)), "eq");
  strictEqual(compareRatio(num(2), num(3)), "lt");
  strictEqual(compareRatio(num(3), num(2)), "gt");
});

test("compareRatio zero denominators reduce to infinity", () => {
  strictEqual(compareRatio(ratio(1, 0), ratio(1, 1)), "gt");
  strictEqual(compareRatio(ratio(1, 1), ratio(1, 0)), "lt");
  strictEqual(compareRatio(ratio(Number.POSITIVE_INFINITY, 1), ratio(1, 0)), "eq");
});

test("compareResolution", () => {
  strictEqual(compareResolution(dim(1, "dppx"), dim(1, "x")), "eq");
  strictEqual(compareResolution(dim(2, "x"), dim(1, "dppx")), "gt");
  strictEqual(compareResolution(dim(1, "x"), dim(2, "dppx")), "lt");
  strictEqual(compareResolution(dim(96, "dpi"), dim(2.54, "dpcm")), "gt");
  strictEqual(compareResolution(dim(2.54, "dpcm"), dim(96, "dpi")), "lt");
  // cross-unit: 1dppx = 96dpi = (96/2.54) dpcm
  strictEqual(compareResolution(dim(96, "dpi"), dim(1, "dppx")), "eq");
  strictEqual(compareResolution(dim(1, "dppx"), dim(96, "dpi")), "eq");
  strictEqual(compareResolution(dim(1, "dpi"), dim(1, "dppx")), "lt");
  strictEqual(compareResolution(dim(1, "dppx"), dim(1, "dpi")), "gt");
  strictEqual(compareResolution(dim(2.54, "dpcm"), dim(1, "dppx")), "lt");
});
