/**
 * rangeMergingInternals.test.ts — white-box tests for the ranges phase
 * internals (src/rangeMerging.ts), covering the branches that the
 * integration suite in rangeMerging.test.ts cannot reach: domain variants,
 * interval arithmetic edge cases, endpoint canonicalisation per valueType,
 * and abort/fallback propagation.
 */

import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type {
  ConditionNode,
  FeatureNode,
  InParensNode,
  NumericValueNode,
  ValueNode,
} from "media-query-parser";
import { isParserError, parseMediaQueryList } from "media-query-parser";
import type { FeatureKnowledge } from "./evaluateMediaQueryList.ts";
import {
  createEvaluatorConfigFromDefinitions,
  evaluateMediaQueryList,
  evaluateMediaQueryList_,
} from "./evaluateMediaQueryList.ts";
import type { DiscreteKnowledge, Interval, NumericDomain, RangeKnowledge } from "./rangeMerging.ts";
import {
  canonicalEndpoint,
  complementInDomain,
  coversDomain,
  discreteLeafSet,
  domainForKnowledge,
  evalDiscreteTree,
  evalIntervalTree,
  intersectIntervals,
  intersectLists,
  intersectWithDomain,
  intervalLeafSet,
  normalizeIntervals,
  numericDomainForKnowledge,
  orderedDomainForKnowledge,
  orderedLeafSet,
  orderedPosition,
  rawInterval,
  toIntegralInterval,
} from "./rangeMerging.ts";

// --- node builders ---

const dim = (value: number, unit: string): ValueNode => ({
  _t: "dimension",
  value,
  unit,
  start: 0,
  end: 0,
});
const num = (value: number, flag: "number" | "integer" = "integer"): ValueNode => ({
  _t: "number",
  value,
  flag,
  start: 0,
  end: 0,
});
const ratio = (left: number, right: number): ValueNode => ({
  _t: "ratio",
  left,
  right,
  start: 0,
  end: 0,
});
const ident = (value: string): ValueNode => ({ _t: "ident", value, start: 0, end: 0 });

const booleanFeature = (feature: string): FeatureNode => ({
  _t: "feature",
  context: "boolean",
  feature,
  start: 0,
  end: 0,
});
const plainFeature = (feature: string, value: ValueNode): FeatureNode => ({
  _t: "feature",
  context: "value",
  feature,
  value,
  start: 0,
  end: 0,
});
const rangeFeature = (
  feature: string,
  op: ">" | ">=" | "<" | "<=" | "=",
  value: ValueNode,
): FeatureNode => ({
  _t: "feature",
  context: "range",
  ops: 1,
  feature,
  op,
  value: value as NumericValueNode,
  start: 0,
  end: 0,
});
const doubleRangeFeature = (feature: string): FeatureNode => ({
  _t: "feature",
  context: "range",
  ops: 2,
  feature,
  minOp: "<",
  minValue: dim(100, "px") as NumericValueNode,
  maxOp: "<",
  maxValue: dim(200, "px") as NumericValueNode,
  start: 0,
  end: 0,
});
const inParens = (node: FeatureNode | ConditionNode | InParensNode["node"]): InParensNode => ({
  _t: "in-parens",
  node,
});
const generalEnclosed: InParensNode = {
  _t: "in-parens",
  node: { _t: "general-enclosed", tokens: [], start: 0, end: 0 },
};

// --- knowledge builders ---

const lengthK: RangeKnowledge = {
  type: "range",
  valueType: "length",
  canBeZero: true,
  canBeNegative: false,
  extraValues: new Map(),
};
const integerK: RangeKnowledge = {
  type: "range",
  valueType: "integer",
  canBeZero: true,
  canBeNegative: false,
  extraValues: new Map(),
};
const ratioK: RangeKnowledge = {
  type: "range",
  valueType: "ratio",
  canNumeratorBeZero: true,
  canDenominatorBeZero: true,
  extraValues: new Map(),
};
const resolutionK: RangeKnowledge = {
  type: "range",
  valueType: "resolution",
  canBeZero: true,
  canBeNegative: false,
  extraValues: new Map(),
};

// --- domains ---

test("domains: knowledge variants", () => {
  deepStrictEqual(
    numericDomainForKnowledge({
      type: "range",
      valueType: "length",
      canBeZero: true,
      canBeNegative: true,
      extraValues: new Map(),
    }),
    { kind: "continuous", interval: { lo: -Infinity, loInc: true, hi: Infinity, hiInc: false } },
  );
  deepStrictEqual(
    numericDomainForKnowledge({
      type: "range",
      valueType: "integer",
      canBeZero: false,
      canBeNegative: false,
      extraValues: new Map(),
    }),
    { kind: "integral", interval: { lo: 1, loInc: true, hi: Infinity, hiInc: true } },
  );
  deepStrictEqual(
    numericDomainForKnowledge({
      type: "range",
      valueType: "integer",
      canBeZero: true,
      canBeNegative: true,
      extraValues: new Map(),
    }),
    { kind: "integral", interval: { lo: -Infinity, loInc: true, hi: Infinity, hiInc: true } },
  );
  deepStrictEqual(numericDomainForKnowledge(integerK), {
    kind: "integral",
    interval: { lo: 0, loInc: true, hi: Infinity, hiInc: true },
  });
  deepStrictEqual(numericDomainForKnowledge(resolutionK), {
    kind: "continuous",
    interval: { lo: 0, loInc: true, hi: Infinity, hiInc: false },
  });
  deepStrictEqual(
    numericDomainForKnowledge({
      type: "range",
      valueType: "resolution",
      canBeZero: true,
      canBeNegative: false,
      extraValues: new Map([["infinite", Infinity]]),
    }),
    { kind: "continuous", interval: { lo: 0, loInc: true, hi: Infinity, hiInc: true } },
  );
  deepStrictEqual(numericDomainForKnowledge(ratioK), {
    kind: "continuous",
    interval: { lo: 0, loInc: false, hi: Infinity, hiInc: false },
  });
  const values = new Set<string | number>(["a", 1]);
  deepStrictEqual(domainForKnowledge({ type: "discrete", values }), {
    kind: "discrete",
    values,
  });
  deepStrictEqual(domainForKnowledge(lengthK), numericDomainForKnowledge(lengthK));
});

// --- interval arithmetic ---

test("normalizeIntervals: sorting, merging, adjacency, empty filtering", () => {
  // equal lo: inclusive sorts first, then merges
  deepStrictEqual(
    normalizeIntervals(
      [
        { lo: 0, loInc: false, hi: 5, hiInc: true },
        { lo: 0, loInc: true, hi: 3, hiInc: true },
      ],
      false,
    ),
    [{ lo: 0, loInc: true, hi: 5, hiInc: true }],
  );
  // reverse input order exercises the opposite comparator direction
  deepStrictEqual(
    normalizeIntervals(
      [
        { lo: 0, loInc: true, hi: 3, hiInc: true },
        { lo: 0, loInc: false, hi: 5, hiInc: true },
      ],
      false,
    ),
    [{ lo: 0, loInc: true, hi: 5, hiInc: true }],
  );
  // identical intervals compare equal and merge (equal hi, both inclusive)
  deepStrictEqual(
    normalizeIntervals(
      [
        { lo: 1, loInc: true, hi: 2, hiInc: true },
        { lo: 1, loInc: true, hi: 2, hiInc: true },
      ],
      false,
    ),
    [{ lo: 1, loInc: true, hi: 2, hiInc: true }],
  );
  // equal hi: inclusivity is the union of both
  deepStrictEqual(
    normalizeIntervals(
      [
        { lo: 0, loInc: true, hi: 5, hiInc: false },
        { lo: 2, loInc: true, hi: 5, hiInc: true },
      ],
      false,
    ),
    [{ lo: 0, loInc: true, hi: 5, hiInc: true }],
  );
  deepStrictEqual(
    normalizeIntervals(
      [
        { lo: 0, loInc: true, hi: 5, hiInc: false },
        { lo: 2, loInc: true, hi: 5, hiInc: false },
      ],
      false,
    ),
    [{ lo: 0, loInc: true, hi: 5, hiInc: false }],
  );
  // integral: adjacent integers merge, gaps do not
  deepStrictEqual(
    normalizeIntervals(
      [
        { lo: 0, loInc: true, hi: 1, hiInc: true },
        { lo: 2, loInc: true, hi: 3, hiInc: true },
      ],
      true,
    ),
    [{ lo: 0, loInc: true, hi: 3, hiInc: true }],
  );
  deepStrictEqual(
    normalizeIntervals(
      [
        { lo: 0, loInc: true, hi: 1, hiInc: true },
        { lo: 3, loInc: true, hi: 4, hiInc: true },
      ],
      true,
    ),
    [
      { lo: 0, loInc: true, hi: 1, hiInc: true },
      { lo: 3, loInc: true, hi: 4, hiInc: true },
    ],
  );
  // empty intervals are filtered
  deepStrictEqual(normalizeIntervals([{ lo: 5, loInc: false, hi: 5, hiInc: true }], false), []);
  deepStrictEqual(normalizeIntervals([{ lo: 5, loInc: true, hi: 3, hiInc: true }], false), []);
  deepStrictEqual(normalizeIntervals([{ lo: 3, loInc: true, hi: 1, hiInc: true }], true), []);
  deepStrictEqual(
    normalizeIntervals([{ lo: Infinity, loInc: true, hi: Infinity, hiInc: true }], true),
    [],
  );
  deepStrictEqual(
    normalizeIntervals([{ lo: -Infinity, loInc: true, hi: -Infinity, hiInc: true }], true),
    [],
  );
});

test("complementInDomain: integral gaps and continuous inclusivity flips", () => {
  deepStrictEqual(
    complementInDomain(
      { lo: 0, loInc: true, hi: Infinity, hiInc: true },
      [
        { lo: 0, loInc: true, hi: 1, hiInc: true },
        { lo: 3, loInc: true, hi: Infinity, hiInc: true },
      ],
      true,
    ),
    [{ lo: 2, loInc: true, hi: 2, hiInc: true }],
  );
  deepStrictEqual(
    complementInDomain(
      { lo: 0, loInc: true, hi: Infinity, hiInc: false },
      [{ lo: 0, loInc: false, hi: 5, hiInc: false }],
      false,
    ),
    [
      { lo: 0, loInc: true, hi: 0, hiInc: true },
      { lo: 5, loInc: true, hi: Infinity, hiInc: false },
    ],
  );
});

test("toIntegralInterval: bounds conversion and empties", () => {
  deepStrictEqual(toIntegralInterval({ lo: 2.5, loInc: false, hi: Infinity, hiInc: true }), {
    lo: 3,
    loInc: true,
    hi: Infinity,
    hiInc: true,
  });
  deepStrictEqual(toIntegralInterval({ lo: -Infinity, loInc: true, hi: 2.5, hiInc: false }), {
    lo: -Infinity,
    loInc: true,
    hi: 2,
    hiInc: true,
  });
  deepStrictEqual(toIntegralInterval({ lo: 2.5, loInc: true, hi: 2.5, hiInc: true }), null);
  deepStrictEqual(
    toIntegralInterval({ lo: Infinity, loInc: false, hi: Infinity, hiInc: true }),
    null,
  );
});

test("rawInterval: all operators", () => {
  deepStrictEqual(rawInterval(">", 5), { lo: 5, loInc: false, hi: Infinity, hiInc: true });
  deepStrictEqual(rawInterval(">=", 5), { lo: 5, loInc: true, hi: Infinity, hiInc: true });
  deepStrictEqual(rawInterval("<", 5), { lo: -Infinity, loInc: true, hi: 5, hiInc: false });
  deepStrictEqual(rawInterval("<=", 5), { lo: -Infinity, loInc: true, hi: 5, hiInc: true });
  deepStrictEqual(rawInterval("=", 5), { lo: 5, loInc: true, hi: 5, hiInc: true });
});

test("interval ops: intersection, coverage, domain clipping", () => {
  // equal point bounds combine inclusivity with && → empty when either excludes
  strictEqual(
    intersectIntervals(
      { lo: 0, loInc: true, hi: 0, hiInc: true },
      { lo: 0, loInc: false, hi: 0, hiInc: true },
      false,
    ),
    null,
  );
  // equal non-point bounds: exclusivity combines but the interval stays non-empty
  deepStrictEqual(
    intersectIntervals(
      { lo: 0, loInc: true, hi: 10, hiInc: true },
      { lo: 0, loInc: false, hi: 10, hiInc: false },
      false,
    ),
    { lo: 0, loInc: false, hi: 10, hiInc: false },
  );
  deepStrictEqual(
    intersectIntervals(
      { lo: 0, loInc: true, hi: 10, hiInc: false },
      { lo: 5, loInc: true, hi: 20, hiInc: true },
      false,
    ),
    { lo: 5, loInc: true, hi: 10, hiInc: false },
  );
  deepStrictEqual(
    intersectIntervals(
      { lo: 5, loInc: true, hi: 20, hiInc: true },
      { lo: 0, loInc: true, hi: 10, hiInc: false },
      false,
    ),
    { lo: 5, loInc: true, hi: 10, hiInc: false },
  );
  deepStrictEqual(
    intersectLists(
      [{ lo: 0, loInc: true, hi: 10, hiInc: true }],
      [{ lo: 20, loInc: true, hi: 30, hiInc: true }],
      false,
    ),
    [],
  );
  const domain: Interval = { lo: 0, loInc: true, hi: Infinity, hiInc: false };
  strictEqual(
    coversDomain(domain, [{ lo: 0, loInc: true, hi: Infinity, hiInc: false }], false),
    true,
  );
  strictEqual(
    coversDomain(domain, [{ lo: 0, loInc: false, hi: Infinity, hiInc: false }], false),
    false,
  );
  strictEqual(coversDomain(domain, [], false), false);
  // intersectWithDomain: integral conversion drops intervals with no integer inside
  const integralDomain: NumericDomain = {
    kind: "integral",
    interval: { lo: 0, loInc: true, hi: Infinity, hiInc: true },
  };
  deepStrictEqual(
    intersectWithDomain([{ lo: 2.5, loInc: true, hi: 2.5, hiInc: true }], integralDomain),
    [],
  );
  deepStrictEqual(
    intersectWithDomain([{ lo: 2.5, loInc: false, hi: Infinity, hiInc: true }], integralDomain),
    [{ lo: 3, loInc: true, hi: Infinity, hiInc: true }],
  );
});

// --- endpoint canonicalisation ---

test("canonicalEndpoint: idents and extraValues", () => {
  const k: RangeKnowledge = {
    type: "range",
    valueType: "resolution",
    canBeZero: true,
    canBeNegative: false,
    extraValues: new Map<string, number | "unknown">([
      ["infinite", Infinity],
      ["mystery", "unknown"],
    ]),
  };
  deepStrictEqual(canonicalEndpoint(ident("infinite"), k, "value"), {
    kind: "value",
    value: Infinity,
  });
  deepStrictEqual(canonicalEndpoint(ident("nope"), k, "value"), { kind: "empty" });
  deepStrictEqual(canonicalEndpoint(ident("mystery"), k, "value"), { kind: "abort" });
});

test("canonicalEndpoint: integer", () => {
  deepStrictEqual(canonicalEndpoint(num(3), integerK, "value"), { kind: "value", value: 3 });
  deepStrictEqual(canonicalEndpoint(num(3.5, "number"), integerK, "value"), { kind: "empty" });
  deepStrictEqual(canonicalEndpoint(dim(3, "px"), integerK, "value"), { kind: "empty" });
});

test("canonicalEndpoint: length", () => {
  deepStrictEqual(canonicalEndpoint(dim(1, "in"), lengthK, "value"), { kind: "value", value: 96 });
  deepStrictEqual(canonicalEndpoint(num(0), lengthK, "value"), { kind: "value", value: 0 });
  deepStrictEqual(canonicalEndpoint(dim(10, "em"), lengthK, "value"), { kind: "abort" });
  deepStrictEqual(canonicalEndpoint(num(5), lengthK, "value"), { kind: "empty" });
});

test("canonicalEndpoint: ratio", () => {
  // value context: degenerate ratios are empty; others reduce to a float
  deepStrictEqual(canonicalEndpoint(ratio(2, 1), ratioK, "value"), { kind: "value", value: 2 });
  deepStrictEqual(canonicalEndpoint(num(2), ratioK, "value"), { kind: "value", value: 2 });
  deepStrictEqual(canonicalEndpoint(ratio(0, 1), ratioK, "value"), { kind: "empty" });
  deepStrictEqual(canonicalEndpoint(ratio(1, 0), ratioK, "value"), { kind: "empty" });
  deepStrictEqual(canonicalEndpoint(dim(2, "px"), ratioK, "value"), { kind: "empty" });
  // range context: bounds may be degenerate (0 or ∞); 0/0 is incomparable
  deepStrictEqual(canonicalEndpoint(ratio(0, 0), ratioK, "range"), { kind: "abort" });
  deepStrictEqual(canonicalEndpoint(ratio(0, 1), ratioK, "range"), { kind: "value", value: 0 });
  deepStrictEqual(canonicalEndpoint(ratio(1, 0), ratioK, "range"), {
    kind: "value",
    value: Infinity,
  });
  deepStrictEqual(canonicalEndpoint(ratio(3, 2), ratioK, "range"), { kind: "value", value: 1.5 });
  deepStrictEqual(canonicalEndpoint(num(4), ratioK, "range"), { kind: "value", value: 4 });
});

test("canonicalEndpoint: resolution", () => {
  deepStrictEqual(canonicalEndpoint(dim(96, "dpi"), resolutionK, "value"), {
    kind: "value",
    value: 1,
  });
  deepStrictEqual(canonicalEndpoint(dim(2, "dppx"), resolutionK, "range"), {
    kind: "value",
    value: 2,
  });
  deepStrictEqual(canonicalEndpoint(dim(5, "px"), resolutionK, "value"), { kind: "empty" });
  deepStrictEqual(canonicalEndpoint(num(5), resolutionK, "value"), { kind: "empty" });
});

// --- leaf sets ---

test("intervalLeafSet: contexts and fallbacks", () => {
  const domain = numericDomainForKnowledge(lengthK);
  // boolean context denotes domain \ {0}
  deepStrictEqual(intervalLeafSet(booleanFeature("width"), lengthK, domain), [
    { lo: 0, loInc: false, hi: Infinity, hiInc: false },
  ]);
  // value context: relative units abort; out-of-knowledge values are empty
  strictEqual(intervalLeafSet(plainFeature("width", dim(10, "em")), lengthK, domain), undefined);
  deepStrictEqual(intervalLeafSet(plainFeature("width", num(5)), lengthK, domain), []);
  deepStrictEqual(intervalLeafSet(plainFeature("width", dim(100, "px")), lengthK, domain), [
    { lo: 100, loInc: true, hi: 100, hiInc: true },
  ]);
  // range context: double-range nodes are rejected (expanded upstream)
  strictEqual(intervalLeafSet(doubleRangeFeature("width"), lengthK, domain), undefined);
  // range context: out-of-knowledge endpoint is empty; incomparable aborts
  const intDomain = numericDomainForKnowledge(integerK);
  deepStrictEqual(
    intervalLeafSet(rangeFeature("color", ">", num(2.5, "number")), integerK, intDomain),
    [],
  );
  const ratioDomain = numericDomainForKnowledge(ratioK);
  strictEqual(
    intervalLeafSet(rangeFeature("aspect-ratio", ">", ratio(0, 0)), ratioK, ratioDomain),
    undefined,
  );
});

test("discreteLeafSet: contexts and fallbacks", () => {
  const gridDomain = { values: new Set<string | number>([0, 1]) };
  const hoverDomain = { values: new Set<string | number>(["none", "hover"]) };
  // boolean context is an open edge → abort
  strictEqual(discreteLeafSet(booleanFeature("grid"), gridDomain), undefined);
  // value context: membership, misses, and non-ident/number nodes
  deepStrictEqual(discreteLeafSet(plainFeature("grid", num(0)), gridDomain), new Set([0]));
  deepStrictEqual(discreteLeafSet(plainFeature("grid", num(2)), gridDomain), new Set());
  deepStrictEqual(
    discreteLeafSet(plainFeature("hover", ident("hover")), hoverDomain),
    new Set(["hover"]),
  );
  deepStrictEqual(discreteLeafSet(plainFeature("grid", dim(1, "px")), gridDomain), new Set());
  // range context: double-range rejected; non-integer/non-number query values abort
  strictEqual(discreteLeafSet(doubleRangeFeature("grid"), gridDomain), undefined);
  strictEqual(
    discreteLeafSet(rangeFeature("grid", ">", num(0.5, "number")), gridDomain),
    undefined,
  );
  strictEqual(discreteLeafSet(rangeFeature("hover", ">", ident("none")), hoverDomain), undefined);
  // range context: mixed string/number domains are incomparable
  const mixedDomain = { values: new Set<string | number>(["a", 1]) };
  strictEqual(discreteLeafSet(rangeFeature("f", ">", num(0)), mixedDomain), undefined);
  // range context: numeric filtering across all relations
  deepStrictEqual(discreteLeafSet(rangeFeature("grid", "<", num(1)), gridDomain), new Set([0]));
  deepStrictEqual(discreteLeafSet(rangeFeature("grid", ">", num(0)), gridDomain), new Set([1]));
  deepStrictEqual(discreteLeafSet(rangeFeature("grid", "=", num(1)), gridDomain), new Set([1]));
});

// --- tree evaluation abort propagation ---

test("tree evaluation: abort propagation", () => {
  const domain = numericDomainForKnowledge(lengthK);
  strictEqual(
    evalIntervalTree(generalEnclosed, domain, (f) => intervalLeafSet(f, lengthK, domain)),
    undefined,
  );
  const notRelative: ConditionNode = {
    _t: "condition",
    op: "not",
    nodes: [inParens(rangeFeature("width", ">", dim(10, "em")))],
    start: 0,
    end: 0,
  };
  strictEqual(
    evalIntervalTree(notRelative, domain, (f) => intervalLeafSet(f, lengthK, domain)),
    undefined,
  );
  const orAbort: ConditionNode = {
    _t: "condition",
    op: "or",
    nodes: [
      inParens(rangeFeature("width", ">", dim(100, "px"))),
      inParens(rangeFeature("width", ">", dim(10, "em"))),
    ],
    start: 0,
    end: 0,
  };
  strictEqual(
    evalIntervalTree(orAbort, domain, (f) => intervalLeafSet(f, lengthK, domain)),
    undefined,
  );

  const gridDomain = { values: new Set<string | number>([0, 1]) };
  strictEqual(evalDiscreteTree(generalEnclosed, gridDomain), undefined);
  const notBoolean: ConditionNode = {
    _t: "condition",
    op: "not",
    nodes: [inParens(booleanFeature("grid"))],
    start: 0,
    end: 0,
  };
  strictEqual(evalDiscreteTree(notBoolean, gridDomain), undefined);
  const orAbortDiscrete: ConditionNode = {
    _t: "condition",
    op: "or",
    nodes: [inParens(plainFeature("grid", num(0))), inParens(booleanFeature("grid"))],
    start: 0,
    end: 0,
  };
  strictEqual(evalDiscreteTree(orAbortDiscrete, gridDomain), undefined);
});

// --- integration-level additions for branches only reachable via the public API ---

test("ranges phase: additional integration coverage", () => {
  // number-node length endpoint (0 without a unit) merges with boolean context
  strictEqual(evaluateMediaQueryList("(width) or (width: 0)"), "true");
  // discrete not: complement of the full domain is empty
  strictEqual(
    evaluateMediaQueryList("not ((orientation: portrait) or (orientation: landscape))"),
    "false",
  );
  // nested condition inside extra parens
  strictEqual(
    evaluateMediaQueryList("((orientation: portrait) or (orientation: landscape))"),
    "true",
  );
  // boolean-context discrete leaf aborts merging → standard kleene3 fallback
  strictEqual(evaluateMediaQueryList("(grid) or (grid: 0)"), "unknown");
  // discrete range relations: lt and ge cover the domain
  strictEqual(evaluateMediaQueryList("(grid < 1) or (grid >= 1)"), "true");
});

// --- ordered discrete features (multi-match ascending chains) ---

const evaluateWith = (
  query: string,
  definitions: Record<string, FeatureKnowledge>,
): ReturnType<typeof evaluateMediaQueryList_> => {
  const parsed = parseMediaQueryList(query);
  if (isParserError(parsed)) throw new Error(`unexpected parse error in test: ${query}`);
  return evaluateMediaQueryList_(parsed, createEvaluatorConfigFromDefinitions(definitions));
};

test("ordered discrete features: multi-match ascending chains", () => {
  // a p3+ device matches both srgb and p3 → satisfiable but not guaranteed
  strictEqual(evaluateMediaQueryList("(color-gamut: srgb) and (color-gamut: p3)"), "unknown");
  // monochrome devices match no value → all values together don't cover the domain
  strictEqual(
    evaluateMediaQueryList("(color-gamut: srgb) or (color-gamut: p3) or (color-gamut: rec2020)"),
    "unknown",
  );
  // boolean context denotes "matched any value"; with its complement it covers the domain
  strictEqual(evaluateMediaQueryList("(color-gamut) or (not (color-gamut))"), "true");
  strictEqual(evaluateMediaQueryList("(color-gamut: srgb) and (not (color-gamut))"), "false");
  // the complement of all values is the matches-nothing outcome → satisfiable
  strictEqual(
    evaluateMediaQueryList(
      "not ((color-gamut: srgb) or (color-gamut: p3) or (color-gamut: rec2020))",
    ),
    "unknown",
  );
  // dynamic-range: high devices also match standard; non-visual devices match neither
  strictEqual(
    evaluateMediaQueryList("(dynamic-range: high) and (dynamic-range: standard)"),
    "unknown",
  );
  strictEqual(
    evaluateMediaQueryList("(dynamic-range: standard) or (dynamic-range: high)"),
    "unknown",
  );
  // video-prefixed variants share the semantics
  strictEqual(
    evaluateMediaQueryList("(video-color-gamut: srgb) and (video-color-gamut: p3)"),
    "unknown",
  );
  strictEqual(
    evaluateMediaQueryList("(video-dynamic-range: high) and (video-dynamic-range: standard)"),
    "unknown",
  );
  // out-of-knowledge values denote the empty set
  strictEqual(evaluateMediaQueryList("(color-gamut: xyz) or (color-gamut: srgb)"), "unknown");
  // range context on ordered discrete features aborts merging → per-leaf fallback
  strictEqual(evaluateMediaQueryList("(color-gamut > srgb) or (color-gamut: srgb)"), "unknown");
  // nominal discrete features are unaffected
  strictEqual(
    evaluateMediaQueryList("(orientation: portrait) or (orientation: landscape)"),
    "true",
  );
  // number-valued ordered chains (custom definitions)
  const chain: Record<string, FeatureKnowledge> = {
    "my-chain": { type: "discrete", values: [0, 1, 2], ordered: true },
  };
  strictEqual(evaluateWith("(my-chain: 1) or (my-chain: 2)", chain), "unknown");
  strictEqual(evaluateWith("(my-chain: 0) or (my-chain: 1) or (my-chain: 2)", chain), "unknown");
  strictEqual(evaluateWith("(my-chain) or (not (my-chain))", chain), "true");
  strictEqual(evaluateWith("(my-chain: 2) and (my-chain: 0)", chain), "unknown");
  strictEqual(evaluateWith("(my-chain: 0) and (not (my-chain))", chain), "false");
});

test("ordered features: domains, positions and leaf sets", () => {
  const gamut: DiscreteKnowledge = {
    type: "discrete",
    values: new Set(["srgb", "p3", "rec2020"]),
    ordered: true,
  };
  deepStrictEqual(orderedDomainForKnowledge(gamut), {
    kind: "integral",
    interval: { lo: 0, loInc: true, hi: 3, hiInc: true },
  });
  strictEqual(orderedPosition(gamut, "srgb"), 1);
  strictEqual(orderedPosition(gamut, "rec2020"), 3);
  strictEqual(orderedPosition(gamut, "xyz"), undefined);
  const domain = orderedDomainForKnowledge(gamut);
  // boolean context: positions 1..n ("matched any value")
  deepStrictEqual(orderedLeafSet(booleanFeature("color-gamut"), gamut, domain), [
    { lo: 1, loInc: true, hi: 3, hiInc: true },
  ]);
  // plain context: up-sets (devices at the value's position or above)
  deepStrictEqual(orderedLeafSet(plainFeature("color-gamut", ident("srgb")), gamut, domain), [
    { lo: 1, loInc: true, hi: 3, hiInc: true },
  ]);
  deepStrictEqual(orderedLeafSet(plainFeature("color-gamut", ident("rec2020")), gamut, domain), [
    { lo: 3, loInc: true, hi: 3, hiInc: true },
  ]);
  // out-of-knowledge values and other node types denote the empty set
  deepStrictEqual(orderedLeafSet(plainFeature("color-gamut", ident("xyz")), gamut, domain), []);
  deepStrictEqual(orderedLeafSet(plainFeature("color-gamut", num(1)), gamut, domain), []);
  deepStrictEqual(orderedLeafSet(plainFeature("color-gamut", dim(1, "px")), gamut, domain), []);
  // range context aborts (the spec types these features as discrete)
  strictEqual(
    orderedLeafSet(rangeFeature("color-gamut", ">", ident("srgb")), gamut, domain),
    undefined,
  );
});
