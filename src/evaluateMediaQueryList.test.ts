import { strictEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import type { ParserError } from "media-query-parser";
import { isParserError, parseMediaQueryList } from "media-query-parser";
import type { FeatureKnowledge, Kleene3, ResolvedFeature } from "./evaluateMediaQueryList.ts";
import {
  and,
  createEvaluatorConfig,
  createEvaluatorConfigFromDefinitions,
  DEFAULT_KNOWN_FEATURES,
  evaluateMediaQueryList,
  evaluateMediaQueryList_,
  getFeatureDefinitionsForRevision,
  not,
  or,
  resolveFeatureWithDefinitions,
  toParserRevision,
} from "./evaluateMediaQueryList.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaQueryList(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

const errorNode = (): ParserError => ({ _errid: "INVALID_QUERY", start: 0, end: 0 });

const rawFeature = (q: string) => {
  const list = parseMediaQueryList(q);
  if (isParserError(list)) throw new Error(`unexpected parse error in test: ${q}`);
  const query = list.nodes[0];
  if (query === undefined || query.condition === undefined) throw new Error("no condition");
  const inParens = query.condition.nodes[0];
  if (inParens.node._t !== "feature") throw new Error("not a feature");
  return inParens.node;
};

test("simple", () => {
  strictEqual(evaluateMediaQueryList(r``), "true");
  strictEqual(evaluateMediaQueryList(r`all`), "true");
  strictEqual(evaluateMediaQueryList(r`screen`), "unknown");
  strictEqual(evaluateMediaQueryList(r`print`), "unknown");
  strictEqual(evaluateMediaQueryList(r`not all`), "false");
  strictEqual(evaluateMediaQueryList(r`not screen`), "unknown");
  strictEqual(evaluateMediaQueryList(r`not print`), "unknown");
  strictEqual(evaluateMediaQueryList(r`screen`, { env: { type: "screen" } }), "true");
  strictEqual(evaluateMediaQueryList(r`screen`, { env: { type: "print" } }), "false");
  strictEqual(evaluateMediaQueryList(r`screen`, { env: { type: "unknown" } }), "unknown");
  strictEqual(evaluateMediaQueryList(r`print`, { env: { type: "print" } }), "true");
  strictEqual(evaluateMediaQueryList(r`print`, { env: { type: "screen" } }), "false");
  strictEqual(evaluateMediaQueryList(r`print`, { env: { type: "unknown" } }), "unknown");
});

test("only prefix is a no-op", () => {
  strictEqual(evaluateMediaQueryList(r`only screen`), "unknown");
  strictEqual(evaluateMediaQueryList(r`only print`), "unknown");
  strictEqual(evaluateMediaQueryList(r`only screen`, { env: { type: "print" } }), "false");
  strictEqual(evaluateMediaQueryList(r`only print`, { env: { type: "print" } }), "true");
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

test("unknown feature (closed world default)", () => {
  strictEqual(evaluateMediaQueryList(r`(ainsley: harriott)`), "false");
  strictEqual(evaluateMediaQueryList(r`(ainsley)`), "false");
  strictEqual(evaluateMediaQueryList(r`(ainsley > 5)`), "false");
});

test("boolean features", () => {
  strictEqual(evaluateMediaQueryList(r`(width)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(orientation)`), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio)`), "unknown");
  // ordered discrete features can match nothing (e.g. monochrome displays)
  strictEqual(evaluateMediaQueryList(r`(color-gamut)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(dynamic-range)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`not (color-gamut)`), "unknown");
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
  // number-node ratio values reach the resolver's ratio case (ternary true branches)
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2)`), "unknown");
  // a single 0 is the ratio 0/1: degenerate (css-values) → never matches
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 0)`), "false");
});

test("range features", () => {
  strictEqual(evaluateMediaQueryList(r`(width > 1000px)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(width > -1px)`), "true");
  strictEqual(evaluateMediaQueryList(r`(min-width: -1px)`), "true");
  strictEqual(evaluateMediaQueryList(r`(width < -1px)`), "false");
  strictEqual(evaluateMediaQueryList(r`(max-width: -1px)`), "false");
});

test("env.features raw CSS value strings", () => {
  // strings are parsed into value nodes by media-query-parser
  strictEqual(
    evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "50px" } } }),
    "false",
  );
  strictEqual(
    evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "150px" } } }),
    "true",
  );
  // idents, ratios, integers and resolutions parse too
  strictEqual(
    evaluateMediaQueryList(r`(orientation: portrait)`, {
      env: { features: { orientation: "portrait" } },
    }),
    "true",
  );
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio: 1/1)`, {
      env: { features: { "aspect-ratio": "1/1" } },
    }),
    "true",
  );
  strictEqual(evaluateMediaQueryList(r`(color: 5)`, { env: { features: { color: "5" } } }), "true");
  strictEqual(
    evaluateMediaQueryList(r`(resolution > 1x)`, { env: { features: { resolution: "2x" } } }),
    "true",
  );
  // boolean context over parsed numbers
  strictEqual(evaluateMediaQueryList(r`(color)`, { env: { features: { color: "0" } } }), "false");
  strictEqual(evaluateMediaQueryList(r`(color)`, { env: { features: { color: "8" } } }), "true");
  // ordered features: up-set matching works with parsed strings
  strictEqual(
    evaluateMediaQueryList(r`(color-gamut: p3)`, {
      env: { features: { "color-gamut": "rec2020" } },
    }),
    "true",
  );
  // a bare string is shorthand for a single-element array
  strictEqual(
    evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "150px" } } }),
    "true",
  );
  strictEqual(
    evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "50px" } } }),
    "false",
  );
  strictEqual(
    evaluateMediaQueryList(r`(color-gamut: p3)`, {
      env: { features: { "color-gamut": "rec2020" } },
    }),
    "true",
  );
  throws(
    () => evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "5px) junk" } } }),
    TypeError,
  );
  // unparseable strings throw a TypeError naming the feature and value
  throws(
    () => evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "5px) junk" } } }),
    TypeError,
  );
  throws(
    () => evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "5px) junk" } } }),
    /env\.features\["width"\] is not a parseable CSS value/,
  );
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
  // per-query recovery: invalid children become null and contribute "false"
  strictEqual(evaluateMediaQueryList("???"), "false");
  // whole-input parser errors surface as "syntax-error"
  strictEqual(evaluateMediaQueryList("screen;"), "syntax-error");
  strictEqual(evaluateMediaQueryList('"unterminated'), "syntax-error");
  // per-query recovery: an unclosed query becomes a null child → "false"
  strictEqual(evaluateMediaQueryList("(unclosed"), "false");
  // node inputs bypass the revision parse check; an error node yields "false"
  strictEqual(evaluateMediaQueryList(errorNode() as never), "false");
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

test("general enclosed (closed world default)", () => {
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`), "false");
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`, {
      customEvaluateGeneralEnclosed: () => "true",
    }),
    "true",
  );
});

test("discrete feature without values (js runtime)", () => {
  const config = createEvaluatorConfigFromDefinitions({
    "my-discrete": { type: "discrete" } as unknown as { type: "discrete"; values: string[] },
  });
  strictEqual(evaluateMediaQueryList_(r`(my-discrete: x)`, config), "false");
});

test("kleene3 validation", () => {
  throws(
    () =>
      evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`, {
        customEvaluateGeneralEnclosed: () => 1 as unknown as Kleene3,
      }),
    /customEvaluateGeneralEnclosed\(\) return value must be "true", "false", or "unknown"/,
  );
  throws(() => not("yes" as unknown as Kleene3), /not\(\) argument/);
  throws(() => and("true", 0 as unknown as Kleene3), /and\(\) argument/);
  throws(() => or(false as unknown as Kleene3), /or\(\) argument/);
});

test("revision gate (syntax-error surface)", () => {
  // range context does not exist in the mq3 grammar
  strictEqual(
    evaluateMediaQueryList("(width > 100px)", { revision: "mq3@2012-06-19" }),
    "syntax-error",
  );
  // MQ3 grammar includes not/only prefixes (spec-correct since mqp 3.2.0)
  strictEqual(evaluateMediaQueryList("not screen", { revision: "mq3@2012-06-19" }), "unknown");
  strictEqual(
    evaluateMediaQueryList("((a) or (b))", { revision: "mq3@2012-06-19" }),
    "syntax-error",
  );
  // mq3-legal queries evaluate normally
  strictEqual(
    evaluateMediaQueryList("screen and (min-width: 5px)", { revision: "mq3@2012-06-19" }),
    "unknown",
  );
  // mq4+ revisions accept range context
  strictEqual(evaluateMediaQueryList("(width > 100px)", { revision: "mq4@2014-06-05" }), "unknown");
  // whole-input parser errors surface as "syntax-error" at any revision
  strictEqual(
    evaluateMediaQueryList('"unterminated', { revision: "mq5@2021-12-18" }),
    "syntax-error",
  );
  // per-query recovery is revision-independent
  strictEqual(evaluateMediaQueryList("(unclosed", { revision: "mq5@2021-12-18" }), "false");
});

test("toParserRevision translation", () => {
  strictEqual(toParserRevision("latest"), "latest");
  // parser grammar keys map to themselves
  strictEqual(toParserRevision("mq3@2012-06-19"), "mq3@2012-06-19");
  strictEqual(toParserRevision("mq4@2016-01-26"), "mq4@2016-01-26");
  strictEqual(toParserRevision("mq5@2026-02-19"), "mq5@2026-02-19");
  // feature eras map to the newest parser key dated on/before them
  strictEqual(toParserRevision("mq4@2016-07-06"), "mq4@2016-01-26");
  strictEqual(toParserRevision("mq4@2017-05-19"), "mq4@2016-01-26"); // May 2017 predates the 2017-09-05 key
  strictEqual(toParserRevision("mq5@2020-03-03"), "mq4@2017-09-05");
  strictEqual(toParserRevision("mq5@2020-06-03"), "mq4@2017-09-05");
  strictEqual(toParserRevision("mq5@2020-07-31"), "mq4@2020-07-21");
  strictEqual(toParserRevision("mq5@2021-12-18"), "mq4@2020-07-21");
  throws(() => toParserRevision("mq9@2099-01-01" as never), /unknown revision/);
});

test("revision worlds map by date", () => {
  const count = (revision: Parameters<typeof getFeatureDefinitionsForRevision>[0]) =>
    Object.keys(getFeatureDefinitionsForRevision(revision)).length;
  // parser grammar keys without their own feature bucket inherit the previous world
  strictEqual(count("mq4@2016-01-26"), count("mq4@2014-06-05"));
  strictEqual(count("mq4@2026-02-19"), 36); // dated after every bucket → newest bucketed world
  // feature eras without their own bucket inherit the previous bucket's world
  strictEqual(count("mq4@2017-05-19"), count("mq4@2014-06-05"));
  strictEqual(count("mq5@2020-07-31"), count("mq5@2020-06-03"));
  // translation affects parsing end-to-end: feature eras resolve to modern grammar
  strictEqual(evaluateMediaQueryList("(width > 100px)", { revision: "mq5@2020-03-03" }), "unknown");
});

test("getFeatureDefinitionsForRevision", () => {
  strictEqual(Object.keys(getFeatureDefinitionsForRevision("latest")).length, 39);
  strictEqual(Object.keys(getFeatureDefinitionsForRevision("mq3@2012-06-19")).length, 13);
  strictEqual(Object.keys(getFeatureDefinitionsForRevision("mq4@2014-06-05")).length, 21);
  strictEqual(Object.keys(getFeatureDefinitionsForRevision("mq5@2020-03-03")).length, 29);
  strictEqual(Object.keys(getFeatureDefinitionsForRevision("mq5@2020-06-03")).length, 32);
  strictEqual(Object.keys(getFeatureDefinitionsForRevision("mq5@2021-12-18")).length, 36);

  const mq3 = getFeatureDefinitionsForRevision("mq3@2012-06-19");
  strictEqual("width" in mq3, true);
  strictEqual("color-gamut" in mq3, false);
  strictEqual("display-mode" in mq3, false);

  const mq4 = getFeatureDefinitionsForRevision("mq4@2014-06-05");
  strictEqual("color-gamut" in mq4, true);
  strictEqual("display-mode" in mq4, false);

  const mq5fpwd = getFeatureDefinitionsForRevision("mq5@2020-03-03");
  strictEqual("prefers-color-scheme" in mq5fpwd, true);
  strictEqual("display-mode" in mq5fpwd, false);

  const mq5later = getFeatureDefinitionsForRevision("mq5@2021-12-18");
  strictEqual("display-mode" in mq5later, true);
  strictEqual("prefers-bold-text" in mq5later, false);

  strictEqual(
    Object.keys(getFeatureDefinitionsForRevision("latest")).length,
    Object.keys(DEFAULT_KNOWN_FEATURES).length,
  );

  throws(() => getFeatureDefinitionsForRevision("mq9@2099-01-01" as never), /unknown revision/);
});

test("revision scopes evaluation", () => {
  // color-gamut does not exist in the mq3 world → closed-world "false"
  strictEqual(
    evaluateMediaQueryList(r`(color-gamut: srgb)`, { revision: "mq3@2012-06-19" }),
    "false",
  );
  strictEqual(
    evaluateMediaQueryList(r`(color-gamut: srgb)`, { revision: "mq4@2014-06-05" }),
    "unknown",
  );
  // display-mode arrives later
  strictEqual(
    evaluateMediaQueryList(r`(display-mode: fullscreen)`, { revision: "mq5@2020-06-03" }),
    "false",
  );
  strictEqual(
    evaluateMediaQueryList(r`(display-mode: fullscreen)`, { revision: "mq5@2021-12-18" }),
    "unknown",
  );
});

test("resolveFeatureWithDefinitions", () => {
  const definitions: Record<string, FeatureKnowledge> = {
    orientation: { type: "discrete", values: ["portrait", "landscape"] },
    width: { type: "range", valueType: "length", canBeZero: true, canBeNegative: false },
  };

  const closed = resolveFeatureWithDefinitions(definitions, {
    shouldAllowUnknownFeatures: false,
    shouldAllowUnknownFeatureExtensions: false,
  });
  const open = resolveFeatureWithDefinitions(definitions, {
    shouldAllowUnknownFeatures: true,
    shouldAllowUnknownFeatureExtensions: true,
  });

  const unknownFeature: ResolvedFeature = {
    name: "ainsley",
    context: "value",
    value: "harriott",
    raw: rawFeature("(ainsley: harriott)"),
  };
  strictEqual(closed(unknownFeature), "false");
  strictEqual(open(unknownFeature), "unknown");

  const extensionValue: ResolvedFeature = {
    name: "orientation",
    context: "value",
    value: "square",
    raw: rawFeature("(orientation: square)"),
  };
  strictEqual(closed(extensionValue), "false");
  strictEqual(open(extensionValue), "unknown");

  const inKnowledge: ResolvedFeature = {
    name: "orientation",
    context: "value",
    value: "portrait",
    raw: rawFeature("(orientation: portrait)"),
  };
  strictEqual(closed(inKnowledge), "unknown");
  strictEqual(open(inKnowledge), "unknown");

  const booleanContext: ResolvedFeature = {
    name: "width",
    context: "boolean",
    value: null,
    raw: rawFeature("(width)"),
  };
  strictEqual(closed(booleanContext), "unknown");

  const outOfConstraints: ResolvedFeature = {
    name: "width",
    context: "value",
    value: "-5px",
    raw: rawFeature("(width: -5px)"),
  };
  strictEqual(closed(outOfConstraints), "false");
  strictEqual(open(outOfConstraints), "unknown");

  // constraint-conjunction paths inside isValueWithinKnowledge (direct calls):
  // resolution case with restrictive flags — c==="lt" && !canBeNegative, c==="eq" && !canBeZero
  const strictResolution = resolveFeatureWithDefinitions(
    {
      resolution: {
        type: "range",
        valueType: "resolution",
        canBeZero: false,
        canBeNegative: false,
      },
    },
    { shouldAllowUnknownFeatures: false, shouldAllowUnknownFeatureExtensions: false },
  );
  const resFeature = (q: string, value: string): ResolvedFeature => ({
    name: "resolution",
    context: "value",
    value,
    raw: rawFeature(q),
  });
  strictEqual(strictResolution(resFeature("(resolution: -1x)", "-1x")), "false");
  strictEqual(strictResolution(resFeature("(resolution: 0x)", "0x")), "false");
  strictEqual(strictResolution(resFeature("(resolution: 5x)", "5x")), "unknown");

  // ratio case: zero numerator/denominator with restrictive flags
  const strictRatio = resolveFeatureWithDefinitions(
    {
      "my-ratio": {
        type: "range",
        valueType: "ratio",
        canNumeratorBeZero: false,
        canDenominatorBeZero: false,
      },
    },
    { shouldAllowUnknownFeatures: false, shouldAllowUnknownFeatureExtensions: false },
  );
  const ratioFeature = (q: string, value: string): ResolvedFeature => ({
    name: "my-ratio",
    context: "value",
    value,
    raw: rawFeature(q),
  });
  strictEqual(strictRatio(ratioFeature("(my-ratio: 0/1)", "0/1")), "false");
  strictEqual(strictRatio(ratioFeature("(my-ratio: 1/0)", "1/0")), "false");
  strictEqual(strictRatio(ratioFeature("(my-ratio: 1/1)", "1/1")), "unknown");
});

test("env.features (environment snapshot)", () => {
  // discrete membership
  strictEqual(
    evaluateMediaQueryList(r`(orientation: portrait)`, {
      env: { features: { orientation: "portrait" } },
    }),
    "true",
  );
  strictEqual(
    evaluateMediaQueryList(r`(orientation: portrait)`, {
      env: { features: { orientation: "landscape" } },
    }),
    "false",
  );
  // known feature absent from provided env.features → "unknown" (partial env)
  strictEqual(
    evaluateMediaQueryList(r`(orientation: portrait)`, { env: { features: {} } }),
    "unknown",
  );
  // range comparison
  strictEqual(
    evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "1024px" } } }),
    "true",
  );
  strictEqual(
    evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "50px" } } }),
    "false",
  );
  // value-context equality
  strictEqual(
    evaluateMediaQueryList(r`(width: 1024px)`, { env: { features: { width: "1024px" } } }),
    "true",
  );
  strictEqual(
    evaluateMediaQueryList(r`(width: 1024px)`, { env: { features: { width: "500px" } } }),
    "false",
  );
  // boolean context
  strictEqual(evaluateMediaQueryList(r`(color)`, { env: { features: { color: "8" } } }), "true");
  strictEqual(evaluateMediaQueryList(r`(color)`, { env: { features: { color: "0" } } }), "false");
  strictEqual(
    evaluateMediaQueryList(r`(pointer)`, { env: { features: { pointer: "none" } } }),
    "false",
  );
  strictEqual(
    evaluateMediaQueryList(r`(pointer)`, { env: { features: { pointer: "coarse" } } }),
    "true",
  );
  // range context over a discrete feature
  strictEqual(evaluateMediaQueryList(r`(grid > 0)`, { env: { features: { grid: "1" } } }), "true");
  strictEqual(evaluateMediaQueryList(r`(grid > 0)`, { env: { features: { grid: "0" } } }), "false");
  // inconclusive comparison (relative vs absolute units) falls through to the resolver
  strictEqual(
    evaluateMediaQueryList(r`(width > 100px)`, { env: { features: { width: "50em" } } }),
    "unknown",
  );
  // env.features only applies to features in the world's definitions
  strictEqual(
    evaluateMediaQueryList(r`(ainsley: x)`, { env: { features: { ainsley: "x" } } }),
    "false",
  );
  // resolver classification: ident outside extraValues / range feature without extraValues
  strictEqual(evaluateMediaQueryList(r`(resolution: foo)`), "false");
  strictEqual(evaluateMediaQueryList(r`(width: foo)`), "false");
});
