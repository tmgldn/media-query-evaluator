import { strictEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import type { ParserError, ValueNode } from "media-query-parser";
import { isParserError, parseMediaFeature } from "media-query-parser";
import { evaluateMediaFeature, evaluateMediaFeature_ } from "./evaluateMediaFeature.ts";
import type { EvaluateOptions, FeatureKnowledge } from "./evaluateMediaQueryList.ts";
import {
  createEvaluatorConfig,
  createEvaluatorConfigFromDefinitions,
} from "./evaluateMediaQueryList.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaFeature(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

const errorNode = (): ParserError => ({ _errid: "INVALID_QUERY", start: 0, end: 0 });

const dim = (value: number, unit: string): ValueNode => ({
  _t: "dimension",
  value,
  unit,
  start: 0,
  end: 0,
});
const num = (value: number): ValueNode => ({
  _t: "number",
  value,
  flag: "integer",
  start: 0,
  end: 0,
});
const ident = (value: string): ValueNode => ({ _t: "ident", value, start: 0, end: 0 });
const ratio = (left: number, right: number): ValueNode => ({
  _t: "ratio",
  left,
  right,
  start: 0,
  end: 0,
});

/** Config with custom definitions, for static-constraint branch coverage. */
const configWith = (definitions: Record<string, FeatureKnowledge>, options?: EvaluateOptions) =>
  createEvaluatorConfigFromDefinitions(definitions, options);

const myInt: Record<string, FeatureKnowledge> = {
  "my-int": { type: "range", valueType: "integer", canBeZero: false, canBeNegative: false },
};
const myLen: Record<string, FeatureKnowledge> = {
  "my-len": { type: "range", valueType: "length", canBeZero: false, canBeNegative: false },
};
const myRes: Record<string, FeatureKnowledge> = {
  "my-res": { type: "range", valueType: "resolution", canBeZero: false, canBeNegative: false },
};
const myRatioA: Record<string, FeatureKnowledge> = {
  "my-ratio-a": {
    type: "range",
    valueType: "ratio",
    canNumeratorBeZero: false,
    canDenominatorBeZero: true,
  },
};
const myRatioB: Record<string, FeatureKnowledge> = {
  "my-ratio-b": {
    type: "range",
    valueType: "ratio",
    canNumeratorBeZero: true,
    canDenominatorBeZero: false,
  },
};

test("media feature", () => {
  strictEqual(evaluateMediaFeature(r`(width > 100px)`), "unknown");
});

test("media feature parse errors", () => {
  // string inputs: parser errors surface as "syntax-error"
  strictEqual(evaluateMediaFeature(""), "syntax-error");
  strictEqual(evaluateMediaFeature("((orientation: portrait) and (monochrome))"), "syntax-error");
  strictEqual(evaluateMediaFeature("general(enclosed)"), "syntax-error");
  strictEqual(evaluateMediaFeature("???"), "syntax-error");
  // node inputs bypass the revision parse check; an error node yields "false"
  strictEqual(evaluateMediaFeature(errorNode() as never), "false");
});

test("media feature string input", () => {
  strictEqual(evaluateMediaFeature("(width > 100px)"), "unknown");
  strictEqual(evaluateMediaFeature("???"), "syntax-error");
});

test("discrete feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(grid: 1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(grid: 0)`), "unknown");
  // out-of-knowledge values → resolver → closed-world "false"
  strictEqual(evaluateMediaFeature(r`(grid: 2)`), "false");
  strictEqual(evaluateMediaFeature(r`(grid: 1.5)`), "false");
  strictEqual(evaluateMediaFeature(r`(grid: 1)`, { customEvaluateFeature: () => "true" }), "true");
});

test("integer feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(color: 5)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(color: -1)`), "false");
  strictEqual(evaluateMediaFeature(r`(color: 0)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(color: 1.5)`), "false");
});

test("length feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(width: 5px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width: -1px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width: 0px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width: 0)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width: 5)`), "false");
});

test("ratio feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(aspect-ratio: 2/1)`), "unknown");
  // css-values: degenerate ratios (either number 0 or infinite) never match
  strictEqual(evaluateMediaFeature(r`(aspect-ratio: 0/1)`), "false");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio: 5px)`), "false");
});

test("resolution feature in value context", () => {
  strictEqual(evaluateMediaFeature(r`(resolution: 5x)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(resolution: -1x)`), "false");
  strictEqual(evaluateMediaFeature(r`(resolution: 0x)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(resolution: 5px)`), "false");
  // extraValues idents are within knowledge → resolver (value-ignorance)
  strictEqual(evaluateMediaFeature(r`(resolution: infinite)`), "unknown");
  strictEqual(
    evaluateMediaFeature(r`(resolution: infinite)`, { customEvaluateFeature: () => "true" }),
    "true",
  );
});

test("discrete feature in range context", () => {
  // resolver classifies: value within knowledge → value-ignorance "unknown"
  strictEqual(evaluateMediaFeature(r`(grid > 0)`), "unknown");
  // value outside knowledge → extension → closed-world "false"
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
  strictEqual(evaluateMediaFeature(r`(aspect-ratio = 0/1)`), "false");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio = 1/0)`), "false");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio = 2/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio <= 0/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio >= 0/1)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(aspect-ratio > 0/1)`), "unknown");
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
});

test("length feature in range context", () => {
  strictEqual(evaluateMediaFeature(r`(width > 1000px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(width = -1px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width <= -1px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width < 0px)`), "false");
  strictEqual(evaluateMediaFeature(r`(width >= 0px)`), "true");
  strictEqual(evaluateMediaFeature(r`(width > -1px)`), "true");
  strictEqual(evaluateMediaFeature(r`(width > 5)`), "false");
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
});

test("min- and max- prefixes", () => {
  strictEqual(evaluateMediaFeature(r`(min-width: 5px)`), "unknown");
  strictEqual(evaluateMediaFeature(r`(min-width: -1px)`), "true");
  strictEqual(evaluateMediaFeature(r`(max-width: -1px)`), "false");
  // prefixed names are not in the world's definitions → closed-world "false"
  strictEqual(evaluateMediaFeature(r`(min-width > 5px)`), "false");
  strictEqual(evaluateMediaFeature(r`(min-orientation: portrait)`), "false");
  // non-ident values rewrite to range context on the unprefixed feature
  strictEqual(evaluateMediaFeature(r`(min-orientation: 5)`), "false");
  strictEqual(evaluateMediaFeature(r`(max-orientation: 5)`), "false");
});

test("static constraints: integer (canBeZero false, canBeNegative false)", () => {
  const config = configWith(myInt);
  strictEqual(evaluateMediaFeature_(r`(my-int: 0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-int: 5)`, config), "unknown");
  strictEqual(evaluateMediaFeature_(r`(my-int = 0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-int <= 0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-int < 0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-int < 1)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-int >= 1)`, config), "true");
  strictEqual(evaluateMediaFeature_(r`(my-int > 0)`, config), "true");
});

test("static constraints: length (canBeZero false, canBeNegative false)", () => {
  const config = configWith(myLen);
  strictEqual(evaluateMediaFeature_(r`(my-len: 0px)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-len = 0px)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-len <= 0px)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-len >= 1px)`, config), "unknown");
  strictEqual(evaluateMediaFeature_(r`(my-len > 0px)`, config), "true");
});

test("static constraints: resolution (canBeZero false, canBeNegative false)", () => {
  const config = configWith(myRes);
  strictEqual(evaluateMediaFeature_(r`(my-res: 0x)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-res = 0x)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-res <= 0x)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-res >= 1x)`, config), "unknown");
  strictEqual(evaluateMediaFeature_(r`(my-res > 0x)`, config), "true");
});

test("static constraints: ratio (canNumeratorBeZero false)", () => {
  const config = configWith(myRatioA);
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a: 0/1)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a = 0/1)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a <= 0/1)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a < 0/1)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a > 0/0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a < 0/0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a > 0/1)`, config), "true");
});

test("static constraints: ratio (canDenominatorBeZero false)", () => {
  const config = configWith(myRatioB);
  strictEqual(evaluateMediaFeature_(r`(my-ratio-b > 0/0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-b < 0/0)`, config), "false");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-b >= 0/1)`, config), "true");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-b <= 1/0)`, config), "true");
  strictEqual(evaluateMediaFeature_(r`(my-ratio-b < 1/0)`, config), "true");
});

test("envValues at feature level", () => {
  const config = (envValues: NonNullable<EvaluateOptions["envValues"]>) =>
    createEvaluatorConfig({ envValues });

  // discrete membership
  strictEqual(
    evaluateMediaFeature_(r`(orientation: portrait)`, config({ orientation: [ident("portrait")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(
      r`(orientation: portrait)`,
      config({ orientation: [ident("landscape")] }),
    ),
    "false",
  );
  // range equality and comparison
  strictEqual(
    evaluateMediaFeature_(r`(width: 1024px)`, config({ width: [dim(1024, "px")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width > 100px)`, config({ width: [dim(50, "px")] })),
    "false",
  );
  // boolean context
  strictEqual(evaluateMediaFeature_(r`(color)`, config({ color: [num(0)] })), "false");
  strictEqual(evaluateMediaFeature_(r`(color)`, config({ color: [num(8)] })), "true");
  // inconclusive held values fall through to the resolver
  strictEqual(
    evaluateMediaFeature_(r`(width > 100px)`, config({ width: [dim(50, "em")] })),
    "unknown",
  );
  // held dimension for a discrete feature is inconclusive → resolver
  strictEqual(evaluateMediaFeature_(r`(grid: 1)`, config({ grid: [dim(1, "px")] })), "unknown");
  // ident query value for a range feature → resolver (extraValues classification)
  strictEqual(
    evaluateMediaFeature_(r`(resolution: infinite)`, config({ resolution: [dim(2, "x")] })),
    "unknown",
  );
  // ratio + resolution held comparisons (compareNumeric valueType branches)
  strictEqual(
    evaluateMediaFeature_(r`(aspect-ratio > 1)`, config({ "aspect-ratio": [ratio(2, 1)] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(aspect-ratio > 1)`, config({ "aspect-ratio": [ratio(1, 2)] })),
    "false",
  );
  strictEqual(
    evaluateMediaFeature_(r`(resolution > 1x)`, config({ resolution: [dim(2, "x")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(resolution > 1x)`, config({ resolution: [dim(0.5, "x")] })),
    "false",
  );
  // boolean context over resolution + inconclusive relative length
  strictEqual(
    evaluateMediaFeature_(r`(resolution)`, config({ resolution: [dim(2, "x")] })),
    "true",
  );
  strictEqual(evaluateMediaFeature_(r`(width)`, config({ width: [dim(50, "em")] })), "unknown");
  // range-context ops <, <=, = (satisfies branches)
  strictEqual(
    evaluateMediaFeature_(r`(width < 200px)`, config({ width: [dim(100, "px")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width <= 100px)`, config({ width: [dim(100, "px")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width = 100px)`, config({ width: [dim(100, "px")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width = 100px)`, config({ width: [dim(50, "px")] })),
    "false",
  );
  // double-range over a discrete feature with env → ops!==1 fallthrough → resolver
  strictEqual(evaluateMediaFeature_(r`(0 < grid < 1)`, config({ grid: [num(0)] })), "unknown");
  // ">=" op (satisfies gt/eq/false paths)
  strictEqual(
    evaluateMediaFeature_(r`(width >= 100px)`, config({ width: [dim(100, "px")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width >= 100px)`, config({ width: [dim(200, "px")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width >= 100px)`, config({ width: [dim(50, "px")] })),
    "false",
  );
  // truthiness: no-preference defined-false vs undefined, and reduce truthy
  strictEqual(
    evaluateMediaFeature_(
      r`(prefers-reduced-motion)`,
      config({ "prefers-reduced-motion": [ident("no-preference")] }),
    ),
    "false",
  );
  strictEqual(
    evaluateMediaFeature_(
      r`(prefers-reduced-motion)`,
      config({ "prefers-reduced-motion": [ident("reduce")] }),
    ),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(orientation)`, config({ orientation: [ident("no-preference")] })),
    "true",
  );
  // heldPlain number target
  strictEqual(evaluateMediaFeature_(r`(grid: 1)`, config({ grid: [num(1)] })), "true");
  strictEqual(evaluateMediaFeature_(r`(grid: 1)`, config({ grid: [num(0)] })), "false");
  // incomparable ratio (0/0 held) → inconclusive → resolver
  strictEqual(
    evaluateMediaFeature_(r`(aspect-ratio > 1)`, config({ "aspect-ratio": [ratio(0, 0)] })),
    "unknown",
  );
  // discrete boolean-context truthiness: numeric held values + inconclusive held dimension
  strictEqual(evaluateMediaFeature_(r`(grid)`, config({ grid: [num(1)] })), "true");
  strictEqual(evaluateMediaFeature_(r`(grid)`, config({ grid: [num(0)] })), "false");
  strictEqual(evaluateMediaFeature_(r`(grid)`, config({ grid: [dim(1, "px")] })), "unknown");
  // discrete range-context comparison with a non-numeric held value → inconclusive
  strictEqual(evaluateMediaFeature_(r`(grid > 0)`, config({ grid: [dim(1, "px")] })), "unknown");
  // compareNumeric type-mismatch branches (inconclusive → resolver)
  strictEqual(evaluateMediaFeature_(r`(color)`, config({ color: [dim(8, "px")] })), "unknown");
  strictEqual(
    evaluateMediaFeature_(r`(width > 100px)`, config({ width: [ident("x")] })),
    "unknown",
  );
  strictEqual(
    evaluateMediaFeature_(r`(aspect-ratio > 1)`, config({ "aspect-ratio": [ident("x")] })),
    "unknown",
  );
  strictEqual(
    evaluateMediaFeature_(r`(resolution > 1x)`, config({ resolution: [num(2)] })),
    "unknown",
  );
  // integer heldPlain eq/lt/gt
  strictEqual(evaluateMediaFeature_(r`(color: 5)`, config({ color: [num(5)] })), "true");
  strictEqual(evaluateMediaFeature_(r`(color: 5)`, config({ color: [num(3)] })), "false");
  strictEqual(evaluateMediaFeature_(r`(color: 5)`, config({ color: [num(8)] })), "false");
  // "<" false path; "<=" lt-true and false paths
  strictEqual(
    evaluateMediaFeature_(r`(width < 200px)`, config({ width: [dim(300, "px")] })),
    "false",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width <= 100px)`, config({ width: [dim(50, "px")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(width <= 100px)`, config({ width: [dim(200, "px")] })),
    "false",
  );
  // heldPlain discrete: non-integer number query value → resolver (extension → "false")
  strictEqual(evaluateMediaFeature_(r`(grid: 1.5)`, config({ grid: [num(1)] })), "false");
  // heldPlain range: inconclusive comparison → resolver
  strictEqual(
    evaluateMediaFeature_(r`(width: 100px)`, config({ width: [dim(50, "em")] })),
    "unknown",
  );
  // truthiness range lt branch
  strictEqual(evaluateMediaFeature_(r`(color)`, config({ color: [num(-1)] })), "true");
  // canBeFalsy discrete 0-in-values branch (no env)
  strictEqual(evaluateMediaFeature(r`(grid)`), "unknown");
  // heldPlain compound-condition short-circuits (mismatched held/target types)
  strictEqual(evaluateMediaFeature_(r`(grid: 1)`, config({ grid: [ident("x")] })), "false");
  strictEqual(
    evaluateMediaFeature_(r`(orientation: portrait)`, config({ orientation: [num(1)] })),
    "false",
  );
  // heldPlain incomparable ratio (0/0 held) → inconclusive → resolver
  strictEqual(
    evaluateMediaFeature_(r`(aspect-ratio: 2/1)`, config({ "aspect-ratio": [ratio(0, 0)] })),
    "unknown",
  );
  // discrete compareNumeric lt branch (held < query)
  strictEqual(evaluateMediaFeature_(r`(grid > 1)`, config({ grid: [num(0)] })), "false");
  // canBeFalsy false-constraint branches (custom definitions, boolean context)
  strictEqual(evaluateMediaFeature_(r`(my-ratio-a)`, configWith(myRatioA)), "true");
  strictEqual(evaluateMediaFeature_(r`(my-int)`, configWith(myInt)), "true");
  // ordered discrete features: up-set held matching (multi-match ascending chains)
  strictEqual(
    evaluateMediaFeature_(r`(color-gamut: p3)`, config({ "color-gamut": [ident("rec2020")] })),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(r`(color-gamut: p3)`, config({ "color-gamut": [ident("srgb")] })),
    "false",
  );
  strictEqual(
    evaluateMediaFeature_(
      r`(color-gamut: p3)`,
      config({ "color-gamut": [ident("srgb"), ident("rec2020")] }),
    ),
    "true",
  );
  // held values outside the chain don't match (closed world, as in the nominal path)
  strictEqual(
    evaluateMediaFeature_(r`(color-gamut: p3)`, config({ "color-gamut": [ident("xyz")] })),
    "false",
  );
  // number held values don't match ident queries; other node types are inconclusive
  strictEqual(
    evaluateMediaFeature_(r`(color-gamut: p3)`, config({ "color-gamut": [num(5)] })),
    "false",
  );
  strictEqual(
    evaluateMediaFeature_(r`(color-gamut: p3)`, config({ "color-gamut": [dim(1, "px")] })),
    "unknown",
  );
  // boolean context: no held values (matches nothing) → false; a held value → true
  strictEqual(evaluateMediaFeature_(r`(color-gamut)`, config({ "color-gamut": [] })), "false");
  strictEqual(
    evaluateMediaFeature_(r`(color-gamut)`, config({ "color-gamut": [ident("p3")] })),
    "true",
  );
  // number-valued ordered chains (custom definitions)
  const myChain: Record<string, FeatureKnowledge> = {
    "my-chain": { type: "discrete", values: [0, 1, 2], ordered: true },
  };
  strictEqual(
    evaluateMediaFeature_(
      r`(my-chain: 1)`,
      configWith(myChain, { envValues: { "my-chain": [num(2)] } }),
    ),
    "true",
  );
  strictEqual(
    evaluateMediaFeature_(
      r`(my-chain: 2)`,
      configWith(myChain, { envValues: { "my-chain": [num(0)] } }),
    ),
    "false",
  );
  // ValueContinuousRange placeholder throws
  throws(
    () =>
      evaluateMediaFeature_(
        r`(width > 100px)`,
        config({ width: [{ min: dim(0, "px"), max: dim(200, "px") }] }),
      ),
    /ValueContinuousRange env values are not yet supported/,
  );
});

test("media feature revision gate", () => {
  strictEqual(
    evaluateMediaFeature("(width > 100px)", { revision: "mq3@2012-06-19" }),
    "syntax-error",
  );
  strictEqual(evaluateMediaFeature("(min-width: 5px)", { revision: "mq3@2012-06-19" }), "unknown");
  strictEqual(evaluateMediaFeature("(width > 100px)", { revision: "mq4@2014-06-05" }), "unknown");
});
