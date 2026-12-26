/**
 * rangeMerging.ts — the ranges phase: interval arithmetic over condition
 * trees whose leaves all constrain the SAME known feature.
 *
 * Each leaf denotes a set of values over the feature's domain (derived from
 * world knowledge): `and` = intersection, `or` = union, `not` = complement
 * within the domain. The tree is "true" iff the resulting set covers the
 * whole domain, "false" iff it is empty, otherwise "unknown".
 *
 * Merging is skipped (returns undefined → standard kleene3 dispatch) when:
 * - config.rangeMerging is false (a user-provided customEvaluateFeature makes
 *   the world opaque: bounds/types of callback-defined features are unknown);
 * - the tree has fewer than 2 leaves (single leaves keep the ladder);
 * - leaves constrain different features, or an unknown feature;
 * - the feature is held in envValues (environment stays definitive);
 * - a leaf is incomparable (relative units, mixed discrete domains) or the
 *   tree contains general-enclosed content — all fall back soundly.
 *
 * Cycle safety: this module must not import the evaluator modules at runtime
 * (type-only imports from evaluateMediaQueryList.ts are erased).
 */

import type {
  ConditionNode,
  DoubleRangeFeatureNode,
  FeatureNode,
  InParensNode,
  ValueNode,
} from "media-query-parser";
import type { EvaluatorConfig, Kleene3, KnownFeature } from "./evaluateMediaQueryList.ts";
import type { Relation } from "./valueHelpers.ts";
import {
  isValueInteger,
  isValueLength,
  isValueRatio,
  isValueResolution,
  lengthToPx,
  resolutionToX,
  satisfies,
} from "./valueHelpers.ts";

export type RangeKnowledge = Extract<KnownFeature, { type: "range" }>;
export type DiscreteKnowledge = Extract<KnownFeature, { type: "discrete" }>;

/** A subset of the extended reals; lo/hi may be ±Infinity. */
export interface Interval {
  lo: number;
  loInc: boolean;
  hi: number;
  hiInc: boolean;
}

export type NumericDomain = {
  kind: "continuous" | "integral";
  /** Integral domains store integer bounds with both inclusivities true. */
  interval: Interval;
};

export type Domain = NumericDomain | { kind: "discrete"; values: ReadonlySet<string | number> };

export type Endpoint = { kind: "value"; value: number } | { kind: "empty" } | { kind: "abort" };

// --- feature node normalisation (shared with the evaluateMediaFeature ladder) ---

/** min-/max- prefixed plain features rewrite to a range node on the base name. */
export const normalizeFeatureNode = (feature: FeatureNode): FeatureNode => {
  const isMin = feature.feature.startsWith("min-");
  const isMax = feature.feature.startsWith("max-");
  if ((isMin || isMax) && feature.context === "value" && feature.value._t !== "ident") {
    return {
      _t: "feature",
      context: "range",
      ops: 1,
      feature: feature.feature.slice(4),
      op: isMin ? ">=" : "<=",
      value: feature.value,
      start: feature.start,
      end: feature.end,
    };
  }
  return feature;
};

/** A double-range node expands to an and-condition of two single-range nodes. */
export const expandDoubleRange = (feature: DoubleRangeFeatureNode): ConditionNode => {
  return {
    _t: "condition",
    op: "and",
    nodes: [
      {
        _t: "in-parens",
        node: {
          _t: "feature",
          context: "range",
          ops: 1,
          feature: feature.feature,
          op: feature.minOp === "<" ? ">" : ">=",
          value: feature.minValue,
          start: feature.minValue.start,
          end: feature.minValue.end,
        },
      },
      {
        _t: "in-parens",
        node: {
          _t: "feature",
          context: "range",
          ops: 1,
          feature: feature.feature,
          op: feature.maxOp,
          value: feature.maxValue,
          start: feature.maxValue.start,
          end: feature.maxValue.end,
        },
      },
    ],
    start: feature.start,
    end: feature.end,
  };
};

export const normalizeInParens = (inParens: InParensNode): InParensNode => {
  const inner = inParens.node;
  if (inner._t === "condition") return { _t: "in-parens", node: normalizeCondition(inner) };
  if (inner._t === "general-enclosed") return inParens;
  const feature = normalizeFeatureNode(inner);
  if (feature.context === "range" && feature.ops === 2) {
    return { _t: "in-parens", node: expandDoubleRange(feature) };
  }
  return feature === inner ? inParens : { _t: "in-parens", node: feature };
};

export const normalizeCondition = (condition: ConditionNode): ConditionNode => {
  if (condition.op === "not") {
    return {
      _t: "condition",
      op: "not",
      nodes: [normalizeInParens(condition.nodes[0])],
      start: condition.start,
      end: condition.end,
    };
  }
  return {
    _t: "condition",
    op: condition.op,
    nodes: condition.nodes.map((child) => normalizeInParens(child)) as [
      InParensNode,
      ...InParensNode[],
    ],
    start: condition.start,
    end: condition.end,
  };
};

/** Collects feature leaves; returns false when general-enclosed content is found. */
export const collectLeaves = (
  node: ConditionNode | InParensNode,
  leaves: FeatureNode[],
): boolean => {
  if (node._t === "in-parens") {
    const inner = node.node;
    if (inner._t === "condition") return collectLeaves(inner, leaves);
    if (inner._t === "feature") {
      leaves.push(inner);
      return true;
    }
    return false;
  }
  if (node.op === "not") return collectLeaves(node.nodes[0], leaves);
  for (const child of node.nodes) {
    if (!collectLeaves(child, leaves)) return false;
  }
  return true;
};

// --- domains ---

export const numericDomainForKnowledge = (knowledge: RangeKnowledge): NumericDomain => {
  if (knowledge.valueType === "ratio") {
    // degenerate ratios (either number 0 or infinite) never match → excluded
    return { kind: "continuous", interval: { lo: 0, loInc: false, hi: Infinity, hiInc: false } };
  }
  const lo = knowledge.canBeNegative ? -Infinity : 0;
  const loInc = knowledge.canBeNegative ? true : knowledge.canBeZero;
  if (knowledge.valueType === "integer") {
    const first = loInc ? Math.ceil(lo) : Math.floor(lo) + 1;
    return { kind: "integral", interval: { lo: first, loInc: true, hi: Infinity, hiInc: true } };
  }
  const hiInc =
    knowledge.valueType === "resolution" && [...knowledge.extraValues.values()].includes(Infinity);
  return { kind: "continuous", interval: { lo, loInc, hi: Infinity, hiInc } };
};

export const domainForKnowledge = (knowledge: KnownFeature): Domain =>
  knowledge.type === "discrete"
    ? { kind: "discrete", values: knowledge.values }
    : numericDomainForKnowledge(knowledge);

// --- ordered discrete features (multi-match ascending chains) ---

/**
 * 1-based position of a value in an ordered feature's ascending chain;
 * undefined when the value is outside the feature's knowledge.
 * Set iteration order is insertion order, which definitions list ascending.
 */
export const orderedPosition = (
  knowledge: DiscreteKnowledge,
  value: string | number,
): number | undefined => {
  const index = [...knowledge.values].indexOf(value);
  return index === -1 ? undefined : index + 1;
};

/**
 * Domain of an ordered feature: the integral interval [0, n] where n is the
 * value count. Position 0 is the "matches nothing" outcome (e.g. monochrome
 * displays for color-gamut); positions 1..n are the values, ascending.
 */
export const orderedDomainForKnowledge = (knowledge: DiscreteKnowledge): NumericDomain => ({
  kind: "integral",
  interval: { lo: 0, loInc: true, hi: knowledge.values.size, hiInc: true },
});

/**
 * Leaf sets for ordered features. A plain leaf (f: v) denotes the up-set —
 * devices at v's position or above (a device matching a value also matches all
 * lower values). Boolean context denotes "matched any value" (positions 1..n).
 * Range context aborts: the spec types these features as discrete.
 */
export const orderedLeafSet = (
  feature: FeatureNode,
  knowledge: DiscreteKnowledge,
  domain: NumericDomain,
): Interval[] | undefined => {
  const n = knowledge.values.size;
  if (feature.context === "boolean") {
    return intersectWithDomain([{ lo: 1, loInc: true, hi: n, hiInc: true }], domain);
  }
  if (feature.context === "value") {
    const v = feature.value;
    if (v._t !== "ident" && v._t !== "number") return []; // out of knowledge → ∅
    const position = orderedPosition(knowledge, v.value);
    if (position === undefined) return []; // out of knowledge → ∅
    return intersectWithDomain([{ lo: position, loInc: true, hi: n, hiInc: true }], domain);
  }
  return undefined; // range context → abort (fall back to per-leaf evaluation)
};

// --- interval arithmetic ---

const isEmptyInterval = (iv: Interval, integral: boolean): boolean => {
  if (integral) return iv.lo > iv.hi || iv.lo === Infinity || iv.hi === -Infinity;
  return iv.lo > iv.hi || (iv.lo === iv.hi && !(iv.loInc && iv.hiInc));
};

const compareIntervals = (a: Interval, b: Interval): number => {
  if (a.lo < b.lo) return -1;
  if (a.lo > b.lo) return 1;
  if (a.loInc !== b.loInc) return a.loInc ? -1 : 1;
  return 0;
};

export const intersectIntervals = (
  a: Interval,
  b: Interval,
  integral: boolean,
): Interval | null => {
  let lo: number;
  let loInc: boolean;
  if (a.lo > b.lo) {
    lo = a.lo;
    loInc = a.loInc;
  } else if (a.lo < b.lo) {
    lo = b.lo;
    loInc = b.loInc;
  } else {
    lo = a.lo;
    loInc = a.loInc && b.loInc;
  }
  let hi: number;
  let hiInc: boolean;
  if (a.hi < b.hi) {
    hi = a.hi;
    hiInc = a.hiInc;
  } else if (a.hi > b.hi) {
    hi = b.hi;
    hiInc = b.hiInc;
  } else {
    hi = a.hi;
    hiInc = a.hiInc && b.hiInc;
  }
  const result: Interval = { lo, loInc, hi, hiInc };
  return isEmptyInterval(result, integral) ? null : result;
};

export const intersectLists = (a: Interval[], b: Interval[], integral: boolean): Interval[] => {
  const result: Interval[] = [];
  for (const x of a) {
    for (const y of b) {
      const intersected = intersectIntervals(x, y, integral);
      if (intersected !== null) result.push(intersected);
    }
  }
  return result;
};

/** Sort + merge overlapping/touching intervals (integral: also adjacent integers). */
export const normalizeIntervals = (intervals: Interval[], integral: boolean): Interval[] => {
  const sorted = intervals.filter((iv) => !isEmptyInterval(iv, integral)).sort(compareIntervals);
  const result: Interval[] = [];
  for (const iv of sorted) {
    const cur = result[result.length - 1];
    if (cur === undefined) {
      result.push({ ...iv });
      continue;
    }
    const touches = integral
      ? iv.lo <= cur.hi + 1
      : iv.lo < cur.hi || (iv.lo === cur.hi && (cur.hiInc || iv.loInc));
    if (!touches) {
      result.push({ ...iv });
      continue;
    }
    if (iv.hi > cur.hi) {
      cur.hi = iv.hi;
      cur.hiInc = iv.hiInc;
    } else if (iv.hi === cur.hi) {
      cur.hiInc = cur.hiInc || iv.hiInc;
    }
  }
  return result;
};

/** Domain \ intervals; intervals must be subsets of the domain. */
export const complementInDomain = (
  domain: Interval,
  intervals: Interval[],
  integral: boolean,
): Interval[] => {
  const sorted = normalizeIntervals(intervals, integral);
  const gaps: Interval[] = [];
  let cursorLo = domain.lo;
  let cursorLoInc = domain.loInc;
  const pushGap = (hi: number, hiInc: boolean): void => {
    const gap: Interval = integral
      ? { lo: cursorLo, loInc: true, hi, hiInc: true }
      : { lo: cursorLo, loInc: cursorLoInc, hi, hiInc };
    if (!isEmptyInterval(gap, integral)) gaps.push(gap);
  };
  for (const iv of sorted) {
    pushGap(integral ? iv.lo - 1 : iv.lo, integral ? true : !iv.loInc);
    if (integral) {
      cursorLo = iv.hi + 1;
      cursorLoInc = true;
    } else {
      cursorLo = iv.hi;
      cursorLoInc = !iv.hiInc;
    }
  }
  pushGap(domain.hi, domain.hiInc);
  return gaps;
};

const intervalsEqual = (a: Interval, b: Interval): boolean =>
  a.lo === b.lo && a.loInc === b.loInc && a.hi === b.hi && a.hiInc === b.hiInc;

/** Whether the intervals (subsets of the domain) cover the whole domain. */
export const coversDomain = (
  domain: Interval,
  intervals: Interval[],
  integral: boolean,
): boolean => {
  const merged = normalizeIntervals(intervals, integral);
  return merged.length === 1 && intervalsEqual(merged[0] as Interval, domain);
};

/** Converts a continuous interval to integer bounds; null when no integer lies inside. */
export const toIntegralInterval = (iv: Interval): Interval | null => {
  const result: Interval = {
    lo: iv.loInc ? Math.ceil(iv.lo) : Math.floor(iv.lo) + 1,
    loInc: true,
    hi: iv.hiInc ? Math.floor(iv.hi) : Math.ceil(iv.hi) - 1,
    hiInc: true,
  };
  return isEmptyInterval(result, true) ? null : result;
};

export const rawInterval = (op: ">" | ">=" | "<" | "<=" | "=", value: number): Interval => {
  switch (op) {
    case ">":
      return { lo: value, loInc: false, hi: Infinity, hiInc: true };
    case ">=":
      return { lo: value, loInc: true, hi: Infinity, hiInc: true };
    case "<":
      return { lo: -Infinity, loInc: true, hi: value, hiInc: false };
    case "<=":
      return { lo: -Infinity, loInc: true, hi: value, hiInc: true };
    case "=":
      return { lo: value, loInc: true, hi: value, hiInc: true };
  }
};

/** Intersects intervals with the domain (converting to integer bounds first when integral). */
export const intersectWithDomain = (intervals: Interval[], domain: NumericDomain): Interval[] => {
  const integral = domain.kind === "integral";
  const result: Interval[] = [];
  for (const iv of intervals) {
    const converted = integral ? toIntegralInterval(iv) : iv;
    if (converted === null) continue;
    const intersected = intersectIntervals(converted, domain.interval, integral);
    if (intersected !== null) result.push(intersected);
  }
  return result;
};

// --- leaf set construction ---

/**
 * Canonical numeric endpoint of a query value within the feature's knowledge.
 * "empty": the value is outside knowledge (denotes ∅, mirroring the ladder's
 * closed-world resolver). "abort": incomparable — merging must fall back.
 */
export const canonicalEndpoint = (
  value: ValueNode,
  knowledge: RangeKnowledge,
  context: "value" | "range",
): Endpoint => {
  if (value._t === "ident") {
    const extra = knowledge.extraValues.get(value.value);
    if (extra === undefined) return { kind: "empty" };
    if (extra === "unknown") return { kind: "abort" };
    return { kind: "value", value: extra };
  }
  switch (knowledge.valueType) {
    case "integer":
      return isValueInteger(value) ? { kind: "value", value: value.value } : { kind: "empty" };
    case "length": {
      if (!isValueLength(value)) return { kind: "empty" };
      const px = lengthToPx(value);
      return px === undefined ? { kind: "abort" } : { kind: "value", value: px };
    }
    case "ratio": {
      if (!isValueRatio(value)) return { kind: "empty" };
      const l = value._t === "number" ? value.value : value.left;
      const r = value._t === "number" ? 1 : value.right;
      if (context === "value") {
        // degenerate ratios never match (css-values) → empty leaf
        return l === 0 || r === 0 ? { kind: "empty" } : { kind: "value", value: l / r };
      }
      if (l === 0 && r === 0) return { kind: "abort" };
      if (l === 0) return { kind: "value", value: 0 };
      if (r === 0) return { kind: "value", value: Infinity };
      return { kind: "value", value: l / r };
    }
    case "resolution": {
      if (!isValueResolution(value)) return { kind: "empty" };
      return { kind: "value", value: resolutionToX(value) };
    }
  }
};

/** The set a single range-typed feature leaf denotes within the domain. */
export const intervalLeafSet = (
  feature: FeatureNode,
  knowledge: RangeKnowledge,
  domain: NumericDomain,
): Interval[] | undefined => {
  const integral = domain.kind === "integral";
  if (feature.context === "boolean") {
    // boolean context denotes non-zero: domain \ {0}
    return complementInDomain(
      domain.interval,
      [{ lo: 0, loInc: true, hi: 0, hiInc: true }],
      integral,
    );
  }
  if (feature.context === "value") {
    const endpoint = canonicalEndpoint(feature.value, knowledge, "value");
    if (endpoint.kind === "abort") return undefined;
    if (endpoint.kind === "empty") return [];
    return intersectWithDomain(
      [{ lo: endpoint.value, loInc: true, hi: endpoint.value, hiInc: true }],
      domain,
    );
  }
  if (feature.ops !== 1) return undefined; // double-range: expanded during normalisation
  const endpoint = canonicalEndpoint(feature.value, knowledge, "range");
  if (endpoint.kind === "abort") return undefined;
  if (endpoint.kind === "empty") return [];
  return intersectWithDomain([rawInterval(feature.op, endpoint.value)], domain);
};

/** The set a single discrete feature leaf denotes within the domain values. */
export const discreteLeafSet = (
  feature: FeatureNode,
  domain: { values: ReadonlySet<string | number> },
): Set<string | number> | undefined => {
  if (feature.context === "boolean") return undefined; // open edge: boolean-context discrete
  if (feature.context === "value") {
    const v = feature.value;
    if (v._t === "ident" || v._t === "number") {
      return domain.values.has(v.value) ? new Set([v.value]) : new Set();
    }
    return new Set();
  }
  if (feature.ops !== 1) return undefined; // double-range: expanded during normalisation
  const qv = feature.value;
  if (qv._t !== "number" || qv.flag !== "integer") return undefined;
  const numericValues: number[] = [];
  for (const v of domain.values) {
    if (typeof v !== "number") return undefined; // mixed string/number domain: incomparable
    numericValues.push(v);
  }
  const result = new Set<string | number>();
  for (const v of numericValues) {
    const relation: Relation = v === qv.value ? "eq" : v < qv.value ? "lt" : "gt";
    if (satisfies(feature.op, relation)) result.add(v);
  }
  return result;
};

// --- whole-tree set evaluation ---

export const evalIntervalTree = (
  node: ConditionNode | InParensNode,
  domain: NumericDomain,
  leafSet: (feature: FeatureNode) => Interval[] | undefined,
): Interval[] | undefined => {
  const integral = domain.kind === "integral";
  if (node._t === "in-parens") {
    const inner = node.node;
    if (inner._t === "condition") return evalIntervalTree(inner, domain, leafSet);
    if (inner._t === "feature") return leafSet(inner);
    return undefined; // general-enclosed: collectLeaves guards this
  }
  if (node.op === "not") {
    const child = evalIntervalTree(node.nodes[0], domain, leafSet);
    if (child === undefined) return undefined;
    return complementInDomain(domain.interval, child, integral);
  }
  const childSets: Interval[][] = [];
  for (const child of node.nodes) {
    const set = evalIntervalTree(child, domain, leafSet);
    if (set === undefined) return undefined;
    childSets.push(set);
  }
  if (node.op === "or") {
    return childSets.reduce((acc, set) => acc.concat(set), [] as Interval[]);
  }
  // and: identity is the whole domain
  return childSets.reduce((acc, set) => intersectLists(acc, set, integral), [
    domain.interval,
  ] as Interval[]);
};

export const evalDiscreteTree = (
  node: ConditionNode | InParensNode,
  domain: { values: ReadonlySet<string | number> },
): Set<string | number> | undefined => {
  if (node._t === "in-parens") {
    const inner = node.node;
    if (inner._t === "condition") return evalDiscreteTree(inner, domain);
    if (inner._t === "feature") return discreteLeafSet(inner, domain);
    return undefined; // general-enclosed: collectLeaves guards this
  }
  if (node.op === "not") {
    const child = evalDiscreteTree(node.nodes[0], domain);
    if (child === undefined) return undefined;
    const result = new Set(domain.values);
    for (const v of child) result.delete(v);
    return result;
  }
  const childSets: Array<Set<string | number>> = [];
  for (const child of node.nodes) {
    const set = evalDiscreteTree(child, domain);
    if (set === undefined) return undefined;
    childSets.push(set);
  }
  if (node.op === "or") {
    const result = new Set<string | number>();
    for (const set of childSets) {
      for (const v of set) result.add(v);
    }
    return result;
  }
  // and: identity is the whole domain
  return childSets.reduce((acc, set) => {
    const next = new Set<string | number>();
    for (const v of acc) {
      if (set.has(v)) next.add(v);
    }
    return next;
  }, new Set(domain.values));
};

// --- entry point ---

/**
 * Attempts whole-tree set evaluation for single-feature condition trees.
 * Returns undefined when merging does not apply — the caller falls back to
 * standard per-leaf kleene3 dispatch.
 */
/** Maps an evaluated interval set to a kleene3 result (undefined = abort). */
const intervalResultToKleene3 = (
  domain: NumericDomain,
  result: Interval[] | undefined,
): Kleene3 | undefined => {
  if (result === undefined) return undefined;
  const integral = domain.kind === "integral";
  const merged = normalizeIntervals(result, integral);
  if (merged.length === 0) return "false";
  return coversDomain(domain.interval, merged, integral) ? "true" : "unknown";
};

export const tryMergeCondition = (
  condition: ConditionNode,
  config: EvaluatorConfig,
): Kleene3 | undefined => {
  if (!config.rangeMerging) return undefined;
  const normalized = normalizeCondition(condition);
  const leaves: FeatureNode[] = [];
  if (!collectLeaves(normalized, leaves)) return undefined;
  if (leaves.length < 2) return undefined;
  const name = (leaves[0] as FeatureNode).feature;
  if (!leaves.every((leaf) => leaf.feature === name)) return undefined;
  const knowledge = config.definitions.get(name);
  if (knowledge === undefined) return undefined;
  if (config.envValues.has(name)) return undefined;
  if (knowledge.type === "discrete") {
    if (knowledge.ordered === true) {
      const domain = orderedDomainForKnowledge(knowledge);
      return intervalResultToKleene3(
        domain,
        evalIntervalTree(normalized, domain, (feature) =>
          orderedLeafSet(feature, knowledge, domain),
        ),
      );
    }
    const result = evalDiscreteTree(normalized, { values: knowledge.values });
    if (result === undefined) return undefined;
    if (result.size === 0) return "false";
    // leaf sets are always subsets of the domain values, so equal size ⇒ equal set
    return result.size === knowledge.values.size ? "true" : "unknown";
  }
  const domain = numericDomainForKnowledge(knowledge);
  return intervalResultToKleene3(
    domain,
    evalIntervalTree(normalized, domain, (feature) => intervalLeafSet(feature, knowledge, domain)),
  );
};
