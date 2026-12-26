/**
 * evaluateMediaFeature.ts — per-feature evaluation implementing the v2 ladder:
 *   1. static analysis (world knowledge is axiomatic): impossible → "false",
 *      always → "true", out-of-knowledge values → resolver
 *   2. environment snapshot (envValues): definitive when the held values decide
 *   3. customEvaluateFeature (user callback, or the default resolver whose
 *      flags set the closed-world construct-ignorance defaults)
 */

import type {
  FeatureNode,
  NumberNode,
  ParserError,
  PlainFeatureNode,
  SingleRangeFeatureNode,
  ValueNode,
} from "media-query-parser";
import { isParserError, parseMediaFeature } from "media-query-parser";
import { evaluateMediaCondition_ } from "./evaluateMediaCondition.ts";
import type {
  EvaluateOptions,
  Evaluation,
  EvaluatorConfig,
  Kleene3,
  KnownFeature,
  ValueContinuousRange,
} from "./evaluateMediaQueryList.ts";
import { createEvaluatorConfig, toParserRevision } from "./evaluateMediaQueryList.ts";
import {
  compareLength,
  compareRatio,
  compareResolution,
  isValueInteger,
  isValueLength,
  isValueRatio,
  isValueResolution,
} from "./valueHelpers.ts";

export const evaluateMediaFeature = (
  feature: string | FeatureNode | ParserError,
  options?: EvaluateOptions,
): Evaluation => {
  if (typeof feature === "string") {
    const revision = toParserRevision(options?.revision ?? "latest");
    const parsed = parseMediaFeature(feature, { revision });
    return isParserError(parsed)
      ? "syntax-error"
      : evaluateMediaFeature_(parsed, createEvaluatorConfig(options));
  }
  return isParserError(feature)
    ? "false"
    : evaluateMediaFeature_(feature, createEvaluatorConfig(options));
};

const ZERO_NUMBER = { _t: "number", value: 0, flag: "integer", start: 0, end: 0 } as const;
const ZERO_RESOLUTION = { _t: "dimension", value: 0, unit: "x", start: 0, end: 0 } as const;

type Relation = "lt" | "eq" | "gt" | "unknown" | "incomparable";

const zeroFor = (knowledge: KnownFeature): ValueNode =>
  knowledge.type === "range" && knowledge.valueType === "resolution"
    ? ZERO_RESOLUTION
    : ZERO_NUMBER;

/** Compare two value nodes per the feature's valueType; "unknown"/"incomparable" when undecidable. */
const compareNumeric = (knowledge: KnownFeature, a: ValueNode, b: ValueNode): Relation => {
  if (knowledge.type === "discrete") {
    if (a._t === "number" && b._t === "number") {
      return a.value === b.value ? "eq" : a.value < b.value ? "lt" : "gt";
    }
    return "unknown";
  }
  switch (knowledge.valueType) {
    case "integer":
      return isValueInteger(a) && isValueInteger(b)
        ? a.value === b.value
          ? "eq"
          : a.value < b.value
            ? "lt"
            : "gt"
        : "unknown";
    case "length":
      return isValueLength(a) && isValueLength(b) ? compareLength(a, b) : "unknown";
    case "ratio":
      return isValueRatio(a) && isValueRatio(b) ? compareRatio(a, b) : "unknown";
    case "resolution":
      return isValueResolution(a) && isValueResolution(b) ? compareResolution(a, b) : "unknown";
  }
};

const satisfies = (op: ">" | ">=" | "<" | "<=" | "=", relation: Relation): boolean | undefined => {
  if (relation === "unknown" || relation === "incomparable") return undefined;
  switch (op) {
    case ">":
      return relation === "gt";
    case ">=":
      return relation === "gt" || relation === "eq";
    case "<":
      return relation === "lt";
    case "<=":
      return relation === "lt" || relation === "eq";
    case "=":
      return relation === "eq";
  }
};

const isValueNode = (v: ValueNode | ValueContinuousRange): v is ValueNode => "_t" in v;

/** Boolean-context truthiness of a single held value; undefined when undecidable. */
const truthiness = (v: ValueNode, knowledge: KnownFeature): boolean | undefined => {
  if (knowledge.type === "discrete") {
    if (v._t === "ident") {
      if (v.value === "none") return false;
      if (v.value === "no-preference") return !knowledge.values.has("no-preference");
      return true;
    }
    if (v._t === "number") return v.value !== 0;
    return undefined;
  }
  const c = compareNumeric(knowledge, v, zeroFor(knowledge));
  if (c === "eq") return false;
  if (c === "lt" || c === "gt") return true;
  return undefined;
};

const heldBoolean = (values: ValueNode[], knowledge: KnownFeature): Kleene3 | undefined => {
  let inconclusive = false;
  for (const v of values) {
    const t = truthiness(v, knowledge);
    if (t === true) return "true";
    if (t === undefined) inconclusive = true;
  }
  return inconclusive ? undefined : "false";
};

const heldPlain = (
  feature: PlainFeatureNode,
  values: ValueNode[],
  knowledge: KnownFeature,
): Kleene3 | undefined => {
  const qv = feature.value;
  if (knowledge.type === "discrete") {
    // the caller's membership gate guarantees qv is an ident or integer number
    const target: string | number = qv._t === "ident" ? qv.value : (qv as NumberNode).value;
    let inconclusive = false;
    for (const v of values) {
      if (v._t === "ident" && typeof target === "string" && v.value === target) return "true";
      if (v._t === "number" && typeof target === "number" && v.value === target) return "true";
      if (v._t !== "ident" && v._t !== "number") inconclusive = true;
    }
    return inconclusive ? undefined : "false";
  }
  // qv is numeric here: the caller's static type checks intercept idents first
  let inconclusive = false;
  for (const v of values) {
    const c = compareNumeric(knowledge, v, qv);
    if (c === "eq") return "true";
    if (c === "unknown" || c === "incomparable") inconclusive = true;
  }
  return inconclusive ? undefined : "false";
};

const heldRange = (
  feature: SingleRangeFeatureNode,
  values: ValueNode[],
  knowledge: KnownFeature,
): Kleene3 | undefined => {
  let inconclusive = false;
  for (const v of values) {
    const s = satisfies(feature.op, compareNumeric(knowledge, v, feature.value));
    if (s === true) return "true";
    if (s === undefined) inconclusive = true;
  }
  return inconclusive ? undefined : "false";
};

/**
 * Ladder step 2 — environment snapshot. Arrays model values held
 * simultaneously (spec multi-match); any held value satisfying the query
 * matches. Returns undefined when the held values cannot decide (fall through
 * to customEvaluateFeature). ValueContinuousRange throws until the ranges phase.
 */
const evaluateHeldValues = (
  feature: FeatureNode,
  knowledge: KnownFeature,
  held: ReadonlyArray<ValueNode | ValueContinuousRange>,
): Kleene3 | undefined => {
  for (const h of held) {
    if (!isValueNode(h)) {
      throw new Error("ValueContinuousRange env values are not yet supported (ranges phase)");
    }
  }
  const values = held.filter(isValueNode);
  if (feature.context === "boolean") return heldBoolean(values, knowledge);
  if (feature.context === "value") return heldPlain(feature, values, knowledge);
  if (feature.ops === 1) return heldRange(feature, values, knowledge);
  return undefined; // double-range nodes are split upstream before this point
};

/** Discrete value-context membership gate (world axiom) before env/resolver. */
const isWithinDiscreteKnowledge = (
  knowledge: KnownFeature & { type: "discrete" },
  v: ValueNode,
): boolean => {
  if (v._t === "ident") return knowledge.values.has(v.value);
  if (isValueInteger(v)) return knowledge.values.has(v.value);
  return false;
};

const canBeFalsy = (knowledge: KnownFeature): boolean =>
  (knowledge.type === "discrete" &&
    (knowledge.values.has("none") ||
      knowledge.values.has("no-preference") ||
      knowledge.values.has(0))) ||
  (knowledge.type === "range" &&
    (knowledge.valueType === "ratio" ? knowledge.canNumeratorBeZero : knowledge.canBeZero));

export const evaluateMediaFeature_ = (feature: FeatureNode, config: EvaluatorConfig): Kleene3 => {
  const isMin = feature.feature.startsWith("min-");
  const isMax = feature.feature.startsWith("max-");

  if ((isMin || isMax) && feature.context === "value" && feature.value._t !== "ident") {
    return evaluateMediaFeature_(
      {
        _t: "feature",
        context: "range",
        ops: 1,
        feature: feature.feature.slice(4),
        op: isMin ? ">=" : "<=",
        value: feature.value,
        start: feature.start,
        end: feature.end,
      },
      config,
    );
  }

  const knowledge = config.definitions.get(feature.feature);
  if (knowledge === undefined) {
    // construct-ignorance → the resolver classifies (closed world: "false" by default)
    return config.customEvaluateFeature(feature);
  }

  if (feature.context === "boolean") {
    if (!canBeFalsy(knowledge)) return "true"; // world axiom: always truthy
    const held = config.envValues.get(feature.feature);
    if (held !== undefined) {
      const result = evaluateHeldValues(feature, knowledge, held);
      if (result !== undefined) return result;
    }
    return config.customEvaluateFeature(feature);
  }

  if (feature.context === "value") {
    if (knowledge.type === "discrete") {
      if (!isWithinDiscreteKnowledge(knowledge, feature.value)) {
        return config.customEvaluateFeature(feature); // out-of-knowledge value → resolver
      }
      const held = config.envValues.get(feature.feature);
      if (held !== undefined) {
        const result = evaluateHeldValues(feature, knowledge, held);
        if (result !== undefined) return result;
      }
      return config.customEvaluateFeature(feature);
    }

    // range feature in value context
    const held = config.envValues.get(feature.feature);
    const resolveHeld = (): Kleene3 => {
      if (held !== undefined) {
        const result = evaluateHeldValues(feature, knowledge, held);
        if (result !== undefined) return result;
      }
      return config.customEvaluateFeature(feature);
    };

    if (knowledge.valueType === "integer") {
      if (isValueInteger(feature.value)) {
        const isImpossible =
          (feature.value.value < 0 && !knowledge.canBeNegative) ||
          (feature.value.value === 0 && !knowledge.canBeZero);
        return isImpossible ? "false" : resolveHeld();
      }
      return config.customEvaluateFeature(feature);
    }
    if (knowledge.valueType === "length") {
      if (isValueLength(feature.value)) {
        const comparison = compareLength(feature.value, ZERO_NUMBER);
        const isImpossible =
          (comparison === "lt" && !knowledge.canBeNegative) ||
          (comparison === "eq" && !knowledge.canBeZero);
        return isImpossible ? "false" : resolveHeld();
      }
      return config.customEvaluateFeature(feature);
    }
    if (knowledge.valueType === "ratio") {
      if (isValueRatio(feature.value)) {
        const comparison = compareRatio(feature.value, ZERO_NUMBER);
        const isImpossible = comparison === "eq" && !knowledge.canNumeratorBeZero;
        return isImpossible ? "false" : resolveHeld();
      }
      return config.customEvaluateFeature(feature);
    }
    if (isValueResolution(feature.value)) {
      const comparison = compareResolution(feature.value, ZERO_RESOLUTION);
      const isImpossible =
        (comparison === "lt" && !knowledge.canBeNegative) ||
        (comparison === "eq" && !knowledge.canBeZero);
      return isImpossible ? "false" : resolveHeld();
    }
    return config.customEvaluateFeature(feature);
  }

  // range context
  if (knowledge.type === "discrete") {
    const held = config.envValues.get(feature.feature);
    if (held !== undefined) {
      const result = evaluateHeldValues(feature, knowledge, held);
      if (result !== undefined) return result;
    }
    return config.customEvaluateFeature(feature);
  }

  if (feature.ops === 2) {
    return evaluateMediaCondition_(
      {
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
      },
      config,
    );
  }

  const held = config.envValues.get(feature.feature);
  const resolveHeld = (): Kleene3 => {
    if (held !== undefined) {
      const result = evaluateHeldValues(feature, knowledge, held);
      if (result !== undefined) return result;
    }
    return config.customEvaluateFeature(feature);
  };

  if (knowledge.valueType === "ratio") {
    if (isValueRatio(feature.value)) {
      const l = feature.value._t === "number" ? feature.value.value : feature.value.left;
      const r = feature.value._t === "number" ? 1 : feature.value.right;

      const isImpossible =
        (l === 0 &&
          r !== 0 &&
          ((feature.op === "=" && !knowledge.canNumeratorBeZero) ||
            (feature.op === "<=" && !knowledge.canNumeratorBeZero) ||
            feature.op === "<")) ||
        (l === 0 &&
          r === 0 &&
          (!knowledge.canNumeratorBeZero || !knowledge.canDenominatorBeZero) &&
          (feature.op === "<" || feature.op === ">"));

      if (isImpossible) return "false";

      const isAlways =
        (feature.op === ">=" && l === 0 && r !== 0 && !knowledge.canDenominatorBeZero) ||
        (feature.op === ">" &&
          l === 0 &&
          r !== 0 &&
          !knowledge.canNumeratorBeZero &&
          knowledge.canDenominatorBeZero) ||
        (feature.op === "<=" &&
          l !== 0 &&
          r === 0 &&
          !(knowledge.canNumeratorBeZero && knowledge.canDenominatorBeZero)) ||
        (feature.op === "<" && l !== 0 && r === 0 && !knowledge.canDenominatorBeZero);

      if (isAlways) return "true";

      return resolveHeld();
    }
    return config.customEvaluateFeature(feature);
  }

  if (knowledge.valueType === "integer") {
    if (isValueInteger(feature.value)) {
      const isImpossible =
        (feature.op === "=" && !knowledge.canBeNegative && feature.value.value < 0) ||
        (feature.op === "=" && !knowledge.canBeZero && feature.value.value === 0) ||
        (feature.op === "<=" && !knowledge.canBeNegative && feature.value.value < 0) ||
        (feature.op === "<=" &&
          !knowledge.canBeNegative &&
          !knowledge.canBeZero &&
          feature.value.value === 0) ||
        (feature.op === "<" && !knowledge.canBeNegative && feature.value.value <= 0) ||
        (feature.op === "<" &&
          !knowledge.canBeNegative &&
          !knowledge.canBeZero &&
          feature.value.value === 1);

      if (isImpossible) return "false";

      const isAlways =
        (feature.op === ">=" && !knowledge.canBeNegative && feature.value.value <= 0) ||
        (feature.op === ">=" &&
          !knowledge.canBeNegative &&
          !knowledge.canBeZero &&
          feature.value.value === 1) ||
        (feature.op === ">" && !knowledge.canBeNegative && feature.value.value < 0) ||
        (feature.op === ">" &&
          !knowledge.canBeNegative &&
          !knowledge.canBeZero &&
          feature.value.value === 0);

      if (isAlways) return "true";

      return resolveHeld();
    }
    return config.customEvaluateFeature(feature);
  }

  if (knowledge.valueType === "length") {
    if (isValueLength(feature.value)) {
      const isImpossible =
        (feature.op === "=" && !knowledge.canBeNegative && feature.value.value < 0) ||
        (feature.op === "=" && !knowledge.canBeZero && feature.value.value === 0) ||
        (feature.op === "<=" && !knowledge.canBeNegative && feature.value.value < 0) ||
        (feature.op === "<=" &&
          !knowledge.canBeNegative &&
          !knowledge.canBeZero &&
          feature.value.value === 0) ||
        (feature.op === "<" && !knowledge.canBeNegative && feature.value.value <= 0);

      if (isImpossible) return "false";

      const isAlways =
        (feature.op === ">=" && !knowledge.canBeNegative && feature.value.value <= 0) ||
        (feature.op === ">" && !knowledge.canBeNegative && feature.value.value < 0) ||
        (feature.op === ">" &&
          !knowledge.canBeNegative &&
          !knowledge.canBeZero &&
          feature.value.value === 0);

      if (isAlways) return "true";

      return resolveHeld();
    }
    return config.customEvaluateFeature(feature);
  }

  if (isValueResolution(feature.value)) {
    const isImpossible =
      (feature.op === "=" && !knowledge.canBeNegative && feature.value.value < 0) ||
      (feature.op === "=" && !knowledge.canBeZero && feature.value.value === 0) ||
      (feature.op === "<=" && !knowledge.canBeNegative && feature.value.value < 0) ||
      (feature.op === "<=" &&
        !knowledge.canBeNegative &&
        !knowledge.canBeZero &&
        feature.value.value === 0) ||
      (feature.op === "<" && !knowledge.canBeNegative && feature.value.value <= 0);

    if (isImpossible) return "false";

    const isAlways =
      (feature.op === ">=" && !knowledge.canBeNegative && feature.value.value <= 0) ||
      (feature.op === ">" && !knowledge.canBeNegative && feature.value.value < 0) ||
      (feature.op === ">" &&
        !knowledge.canBeNegative &&
        !knowledge.canBeZero &&
        feature.value.value === 0);

    if (isAlways) return "true";

    return resolveHeld();
  }
  return config.customEvaluateFeature(feature);
};
