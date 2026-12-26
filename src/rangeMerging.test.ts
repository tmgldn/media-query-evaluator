/**
 * rangeMerging.test.ts — desired semantics for the ranges phase (interval
 * arithmetic over media feature ranges). Written BEFORE the implementation:
 * at the time of writing, 31 of the 50 assertions are red and 19 pass as
 * regression/soundness guards. The suite is intentionally red until the
 * ranges phase lands.
 *
 * Semantics contract (what these tests encode):
 * - Each range/plain/boolean feature condition denotes a set of values over
 *   the feature's value domain, which comes from world knowledge
 *   (e.g. width: non-negative lengths, [0, ∞); color: non-negative integers).
 * - Within a condition tree whose leaves all constrain the SAME feature:
 *   `and` = intersection, `or` = union, `not` = complement within the domain.
 *   The tree is "true" iff the resulting set covers the whole domain,
 *   "false" iff it is empty, otherwise "unknown" (depends on the environment).
 *   Whole-tree evaluation is required: per-node kleene3 combination is not
 *   precise enough for correlated constraints (see "correlated condition
 *   trees" below).
 * - Boundary inclusivity is exact: `>` excludes the endpoint, `>=` includes
 *   it. A single uncovered point (e.g. exactly 100px) means "unknown", not
 *   "true".
 * - Integer-typed features have discrete domains: `(color >= 2) or
 *   (color <= 1)` covers every non-negative integer and is "true", even
 *   though the real interval (1, 2) would be uncovered.
 * - Units must be comparable: absolute length units convert (1in = 96px);
 *   relative units (em) are incomparable with px and must fall back to
 *   "unknown" rather than over-claiming.
 * - envValues stays definitive: a held value decides each leaf, and the
 *   environment result wins over interval-derived "unknown".
 * - Mixed-feature trees, incomparable units and unknown features must NOT
 *   over-claim: they fall back to kleene3 / closed-world behavior.
 * - Discrete features merge as value sets, ASSUMING the knowledge values
 *   list is exhaustive: `(orientation: portrait) or (orientation: landscape)`
 *   covers the domain → "true" (owner decision, 2026-12-26).
 * - Degenerate ratios (either number 0 or infinite, per css-values) never
 *   match and are excluded from the ratio domain (owner decision,
 *   2026-12-26). ⚠ the standalone-leaf assertions encode a behavior change:
 *   `(aspect-ratio: 0/1)` currently evaluates "unknown" via the resolver;
 *   these tests require "false".
 * - A user-provided customEvaluateFeature DISABLES merging entirely
 *   (unknown world: bounds/types of callback-defined features are unknown);
 *   standard per-leaf evaluation + kleene3 combination continues (owner
 *   decision, 2026-12-26). Encoded as a global rule; a per-feature variant
 *   (known features still merge) is a possible refinement.
 *
 * Remaining open edges (not encoded): boolean-context semantics for
 * discrete features (e.g. `(hover)`), and whether the callback rule should
 * be per-feature instead of global.
 */

import { strictEqual } from "node:assert/strict";
import { test } from "node:test";
import type { ValueNode } from "media-query-parser";
import { evaluateMediaCondition } from "./evaluateMediaCondition.ts";
import { evaluateMediaQueryList } from "./evaluateMediaQueryList.ts";

const px = (value: number): ValueNode => ({
  _t: "dimension",
  value,
  unit: "px",
  start: 0,
  end: 0,
});

const envWidth = (value: number) => ({ envValues: { width: [px(value)] } });

test("range merging: or-coverage of the feature domain", () => {
  // complementary ranges partition the domain → always true
  strictEqual(evaluateMediaQueryList("(width > 100px) or (width <= 100px)"), "true");
  strictEqual(evaluateMediaQueryList("(width >= 100px) or (width < 100px)"), "true");
  strictEqual(evaluateMediaQueryList("(width <= 100px) or (width > 100px)"), "true");
  strictEqual(evaluateMediaQueryList("((width > 100px) or (width <= 100px))"), "true");
  // condition-level entry point behaves the same
  strictEqual(evaluateMediaCondition("(width > 100px) or (width <= 100px)"), "true");
  // guard: strict `>` on both sides leaves exactly 100px uncovered
  strictEqual(evaluateMediaQueryList("(width > 100px) or (width < 100px)"), "unknown");
});

test("range merging: and-intersection emptiness", () => {
  strictEqual(evaluateMediaQueryList("(width > 100px) and (width <= 100px)"), "false");
  strictEqual(evaluateMediaQueryList("(width: 100px) and (width: 200px)"), "false");
  strictEqual(evaluateMediaQueryList("(min-width: 100px) and (max-width: 50px)"), "false");
  strictEqual(evaluateMediaQueryList("(not (width > 100px)) and (width > 100px)"), "false");
  strictEqual(evaluateMediaQueryList("not ((width > 100px) or (width <= 100px))"), "false");
  // guard: a singleton intersection is satisfiable but not guaranteed
  strictEqual(evaluateMediaQueryList("(min-width: 100px) and (max-width: 100px)"), "unknown");
});

test("range merging: double-range nodes", () => {
  strictEqual(
    evaluateMediaQueryList("(100px < width < 200px) or (width <= 100px) or (width >= 200px)"),
    "true",
  );
  strictEqual(evaluateMediaQueryList("(100px < width < 200px) and (width >= 200px)"), "false");
  // guard: strict `>` at 200px leaves exactly 200px uncovered
  strictEqual(
    evaluateMediaQueryList("(100px < width < 200px) or (width <= 100px) or (width > 200px)"),
    "unknown",
  );
});

test("range merging: min-/max- prefixed features", () => {
  strictEqual(evaluateMediaQueryList("(min-width: 100px) or (max-width: 100px)"), "true");
});

test("range merging: plain and boolean contexts", () => {
  // boolean context denotes non-zero; union with {0} covers the domain
  strictEqual(evaluateMediaQueryList("(width) or (width: 0px)"), "true");
  strictEqual(evaluateMediaQueryList("(width) and (width: 0px)"), "false");
});

test("range merging: unit comparability", () => {
  // absolute units convert: 1in = 96px, so the ranges are complementary
  strictEqual(evaluateMediaQueryList("(width > 96px) or (width <= 1in)"), "true");
  // resolution units convert: 96dpi = 1dppx
  strictEqual(evaluateMediaQueryList("(resolution > 96dpi) or (resolution <= 1dppx)"), "true");
  // guard: relative units are incomparable with px → must not over-claim
  strictEqual(evaluateMediaQueryList("(width > 100px) or (width <= 10em)"), "unknown");
});

test("range merging: ratio and integer domains", () => {
  strictEqual(evaluateMediaQueryList("(aspect-ratio > 1/1) or (aspect-ratio <= 1/1)"), "true");
  // integer domains are discrete: every non-negative integer is >= 2 or <= 1
  strictEqual(evaluateMediaQueryList("(color >= 2) or (color <= 1)"), "true");
  // guards: exactly 1/1 uncovered; exactly the integer 2 uncovered
  strictEqual(evaluateMediaQueryList("(aspect-ratio > 1/1) or (aspect-ratio < 1/1)"), "unknown");
  strictEqual(evaluateMediaQueryList("(color > 2) or (color < 2)"), "unknown");
});

test("range merging: correlated condition trees", () => {
  // ((>100) ∪ (<50)) ∩ ([50,100]) = ∅ — requires whole-tree set evaluation,
  // per-node kleene3 combination would return "unknown"
  strictEqual(
    evaluateMediaQueryList(
      "((width > 100px) or (width < 50px)) and ((width >= 50px) and (width <= 100px))",
    ),
    "false",
  );
});

test("range merging: environment snapshot precedence", () => {
  // a held value decides each leaf; the environment wins over interval "unknown"
  strictEqual(
    evaluateMediaQueryList("(width >= 100px) and (width <= 100px)", envWidth(100)),
    "true",
  );
  strictEqual(
    evaluateMediaQueryList("(width >= 100px) and (width <= 100px)", envWidth(50)),
    "false",
  );
  strictEqual(evaluateMediaQueryList("(width > 100px) or (width <= 100px)", envWidth(50)), "true");
  // guard: without an environment the singleton intersection is "unknown"
  strictEqual(evaluateMediaQueryList("(width >= 100px) and (width <= 100px)"), "unknown");
});

test("range merging: discrete features (exhaustive values assumption)", () => {
  // knowledge values are assumed exhaustive → covering them covers the domain
  strictEqual(
    evaluateMediaQueryList("(orientation: portrait) or (orientation: landscape)"),
    "true",
  );
  strictEqual(evaluateMediaQueryList("(hover: hover) or (hover: none)"), "true");
  strictEqual(evaluateMediaQueryList("(grid: 0) or (grid: 1)"), "true");
  // intersections of distinct values are empty
  strictEqual(
    evaluateMediaQueryList("(orientation: portrait) and (orientation: landscape)"),
    "false",
  );
  strictEqual(evaluateMediaQueryList("(grid: 0) and (grid: 1)"), "false");
  // range context over a discrete domain
  strictEqual(evaluateMediaQueryList("(grid > 0) or (grid <= 0)"), "true");
  strictEqual(evaluateMediaQueryList("(grid > 0) and (grid <= 0)"), "false");
  // guards: a single value does not cover the domain; out-of-knowledge
  // values denote the empty set (closed world) and don't help coverage
  strictEqual(evaluateMediaQueryList("(orientation: portrait)"), "unknown");
  strictEqual(
    evaluateMediaQueryList("(orientation: square) or (orientation: portrait)"),
    "unknown",
  );
});

test("range merging: degenerate ratios never match", () => {
  // css-values: if either number in a <ratio> is 0 or infinite, it is
  // degenerate and generally won't do anything → excluded from the domain.
  // ⚠ behavior change vs current resolver-based "unknown" (owner decision)
  strictEqual(evaluateMediaQueryList("(aspect-ratio: 0/1)"), "false");
  strictEqual(evaluateMediaQueryList("(aspect-ratio: 1/0)"), "false");
  strictEqual(evaluateMediaQueryList("(aspect-ratio: 0/0)"), "false");
  // the non-degenerate domain is (0, ∞) exclusive: these two ranges cover it
  strictEqual(evaluateMediaQueryList("(aspect-ratio > 0/1) and (aspect-ratio < 1/0)"), "true");
});

test("range merging: custom callback disables merging", () => {
  // owner decision: with a user-provided customEvaluateFeature the world is
  // opaque (unknown bounds/types) → standard per-leaf evaluation + kleene3.
  // These pass today and must keep passing after the ranges phase lands.
  const cb = (value: "true" | "false" | "unknown") => ({
    customEvaluateFeature: () => value,
  });
  strictEqual(
    evaluateMediaQueryList("(width > 100px) or (width <= 100px)", cb("unknown")),
    "unknown",
  );
  strictEqual(
    evaluateMediaQueryList("(width > 100px) and (width <= 100px)", cb("unknown")),
    "unknown",
  );
  strictEqual(evaluateMediaQueryList("(width > 100px) or (width <= 100px)", cb("true")), "true");
  strictEqual(evaluateMediaQueryList("(width > 100px) or (width <= 100px)", cb("false")), "false");
  strictEqual(
    evaluateMediaQueryList("(orientation: portrait) or (orientation: landscape)", cb("unknown")),
    "unknown",
  );
});

test("range merging: soundness guards (must not over-claim)", () => {
  // different features cannot be merged into one interval
  strictEqual(evaluateMediaQueryList("(width > 100px) or (height > 100px)"), "unknown");
  // unknown features have no domain knowledge → closed-world behavior preserved
  strictEqual(evaluateMediaQueryList("(foo > 100px) or (foo <= 100px)"), "false");
});
