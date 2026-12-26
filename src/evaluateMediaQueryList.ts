/**
 * evaluateMediaQueryList.ts — the hub: shared types, kleene3 combinators,
 * options/config construction, and the media-query-list entry point.
 *
 * v2 surface: evaluation is internally Kleene3; the public entry points
 * return Evaluation (Kleene3 | "syntax-error"), where "syntax-error" means
 * media-query-parser rejected the string input under the options' revision.
 */

import type {
  FeatureNode,
  GeneralEnclosedNode,
  ParserError,
  QueryListNode,
  ValueNode,
} from "media-query-parser";
import { isParserError, parseMediaQueryList } from "media-query-parser";
import {
  DEFAULT_KNOWN_FEATURES,
  getFeatureDefinitionsForRevision,
  type Revision,
  resolveFeatureWithDefinitions,
  toParserRevision,
} from "./definitions.ts";
import { evaluateMediaQuery_ } from "./evaluateMediaQuery.ts";

export type { Revision };
export {
  DEFAULT_KNOWN_FEATURES,
  getFeatureDefinitionsForRevision,
  resolveFeatureWithDefinitions,
  toParserRevision,
};

export type Kleene3 = "true" | "false" | "unknown";

/** Surface return type: kleene3, or "syntax-error" when the revision's grammar rejects the input. */
export type Evaluation = Kleene3 | "syntax-error";

const isKleene3 = (value: unknown): value is Kleene3 =>
  value === "true" || value === "false" || value === "unknown";

const assertKleene3 = (value: unknown, expected: string): Kleene3 => {
  if (!isKleene3(value)) {
    throw new TypeError(
      `${expected} must be "true", "false", or "unknown"; received ${JSON.stringify(value)} (${typeof value})`,
    );
  }
  return value;
};

export const not = (kleene3: Kleene3): Kleene3 => {
  assertKleene3(kleene3, "not() argument");
  if (kleene3 === "true") return "false";
  else if (kleene3 === "false") return "true";
  return "unknown";
};
export const and = (...kleene3s: Kleene3[]): Kleene3 => {
  for (const kleene3 of kleene3s) assertKleene3(kleene3, "and() argument");
  return kleene3s.reduce((x: Kleene3, y: Kleene3): Kleene3 => {
    if (x === "false" || y === "false") return "false";
    else if (x === "unknown" || y === "unknown") return "unknown";
    return "true";
  }, "true");
};
export const or = (...kleene3s: Kleene3[]): Kleene3 => {
  for (const kleene3 of kleene3s) assertKleene3(kleene3, "or() argument");
  return kleene3s.reduce((x: Kleene3, y: Kleene3): Kleene3 => {
    if (x === "true" || y === "true") return "true";
    else if (x === "unknown" || y === "unknown") return "unknown";
    return "false";
  }, "false");
};

export type FeatureKnowledge =
  | {
      type: "discrete";
      values: Array<string | number>;
      /**
       * Ordered multi-match features (e.g. color-gamut, dynamic-range): values
       * are listed ascending, a device matching a value also matches all lower
       * values, and a device may match none at all (e.g. monochrome displays).
       */
      ordered?: boolean;
    }
  | {
      type: "range";
      valueType: "length" | "integer" | "resolution";
      canBeZero: boolean;
      canBeNegative: boolean;
      extraValues?: Record<string, number | "unknown">;
    }
  | {
      type: "range";
      valueType: "ratio";
      canNumeratorBeZero: boolean;
      canDenominatorBeZero: boolean;
      extraValues?: Record<string, number | "unknown">;
    };

/** A feature definition as stored in config (values/extraValues converted for lookup). */
export type KnownFeature =
  | {
      type: "discrete";
      values: Set<string | number>;
      /** See FeatureKnowledge. Set iteration order is the ascending chain. */
      ordered?: boolean;
    }
  | {
      type: "range";
      valueType: "length" | "integer" | "resolution";
      canBeZero: boolean;
      canBeNegative: boolean;
      extraValues: Map<string, number | "unknown">;
    }
  | {
      type: "range";
      valueType: "ratio";
      canNumeratorBeZero: boolean;
      canDenominatorBeZero: boolean;
      extraValues: Map<string, number | "unknown">;
    };

export interface ResolvedFeature {
  name: string;
  context: "boolean" | "value" | "range";
  value: number | string | null;
  raw: FeatureNode;
}

/**
 * Placeholder for the ranges phase (interval arithmetic / dead detection).
 * Declared now so the envValues type makes space for ranges; passing one at
 * runtime throws until that phase lands.
 */
export interface ValueContinuousRange {
  min: ValueNode;
  max: ValueNode;
}

/**
 * v2 options: world (revision-scoped definitions + callbacks) and environment
 * (mediaType + envValues) merged into one object.
 */
export interface EvaluateOptions {
  /**
   * The world's revision: a parser grammar key or a feature-knowledge era
   * (see definitions.ts). String inputs are parsed under the parser key in
   * effect at the revision's date; feature worlds resolve the same way.
   * Default "latest" (the newest supported revision).
   */
  revision?: Revision;
  /** The device's media type. Default "unknown" (value-ignorance). */
  mediaType?: "screen" | "print" | "unknown";
  /**
   * Environment snapshot: concrete feature values held simultaneously
   * (arrays model spec multi-match, e.g. display-mode). Features present
   * resolve definitively; known features absent from a provided envValues
   * default to "unknown" (partial environment).
   */
  envValues?: Record<string, Array<ValueNode | ValueContinuousRange>>;
  /**
   * Feature resolver callback — defines unknown features or augments known
   * ones. Must return a valid Kleene3; anything else throws. Default:
   * resolveFeatureWithDefinitions(getFeatureDefinitionsForRevision(revision),
   * { shouldAllowUnknownFeatures: false, shouldAllowUnknownFeatureExtensions: false }).
   * Providing this callback also disables range merging.
   */
  customEvaluateFeature?: (feature: ResolvedFeature) => Kleene3;
  /**
   * Override for general-enclosed nodes (reserved for future syntax and
   * extensions). Must return a valid Kleene3. Default: () => "false".
   */
  customEvaluateGeneralEnclosed?: (node: GeneralEnclosedNode) => Kleene3;
}

export type EvaluatorConfig = {
  customEvaluateFeature: (node: FeatureNode) => Kleene3;
  customEvaluateGeneralEnclosed: (node: GeneralEnclosedNode) => Kleene3;
  mediaType: "screen" | "print" | "unknown";
  definitions: Map<string, KnownFeature>;
  envValues: Map<string, Array<ValueNode | ValueContinuousRange>>;
  /**
   * Ranges phase (interval arithmetic over single-feature condition trees).
   * Disabled when the user provides customEvaluateFeature: the world is then
   * opaque (bounds/types of callback-defined features are unknown).
   */
  rangeMerging: boolean;
};

const toResolvedFeature = (node: FeatureNode): ResolvedFeature => {
  if (!("value" in node)) {
    // boolean-context and double-range (ops: 2) nodes carry no single value
    return { name: node.feature, context: node.context, value: null, raw: node };
  }
  const v = node.value;
  let value: ResolvedFeature["value"];
  if (v._t === "number" || v._t === "ident") value = v.value;
  else if (v._t === "dimension") value = `${v.value}${v.unit}`;
  else value = v.left / v.right;
  return { name: node.feature, context: node.context, value, raw: node };
};

/**
 * Build a config from an explicit definitions record. Exported for tests and
 * advanced composition; most callers want createEvaluatorConfig, which
 * resolves definitions from the options' revision.
 */
export const createEvaluatorConfigFromDefinitions = (
  definitionsRecord: Record<string, FeatureKnowledge>,
  options?: EvaluateOptions,
): EvaluatorConfig => {
  const definitions: EvaluatorConfig["definitions"] = new Map();
  for (const [name, data] of Object.entries(definitionsRecord)) {
    if (data.type === "discrete") {
      definitions.set(name, { ...data, values: new Set(data.values ?? []) });
    } else {
      definitions.set(name, {
        ...data,
        extraValues: new Map(Object.entries(data.extraValues ?? {})),
      });
    }
  }

  const customEvaluateFeature =
    options?.customEvaluateFeature ??
    resolveFeatureWithDefinitions(definitionsRecord, {
      shouldAllowUnknownFeatures: false,
      shouldAllowUnknownFeatureExtensions: false,
    });
  const customEvaluateGeneralEnclosed =
    options?.customEvaluateGeneralEnclosed ?? ((): Kleene3 => "false");

  const mediaType = options?.mediaType ?? "unknown";
  if (mediaType !== "screen" && mediaType !== "print" && mediaType !== "unknown") {
    throw new TypeError(
      `mediaType option must be "screen", "print", or "unknown"; received ${JSON.stringify(mediaType)}`,
    );
  }

  return {
    customEvaluateFeature: (node) =>
      assertKleene3(
        customEvaluateFeature(toResolvedFeature(node)),
        "customEvaluateFeature() return value",
      ),
    customEvaluateGeneralEnclosed: (node) =>
      assertKleene3(
        customEvaluateGeneralEnclosed(node),
        "customEvaluateGeneralEnclosed() return value",
      ),
    mediaType,
    definitions,
    envValues: new Map(Object.entries(options?.envValues ?? {})),
    rangeMerging: options?.customEvaluateFeature === undefined,
  };
};

export const createEvaluatorConfig = (options?: EvaluateOptions): EvaluatorConfig =>
  createEvaluatorConfigFromDefinitions(
    getFeatureDefinitionsForRevision(options?.revision ?? "latest"),
    options,
  );

/**
 * Evaluate a media query list. String input is parsed with the options'
 * revision first; a parser error returns "syntax-error" without evaluating.
 * Node input bypasses the revision parse check (the caller owns it); a
 * ParserError node yields "false".
 */
export const evaluateMediaQueryList = (
  mediaQueryList: string | QueryListNode | ParserError,
  options?: EvaluateOptions,
): Evaluation => {
  if (typeof mediaQueryList === "string") {
    const revision = toParserRevision(options?.revision ?? "latest");
    const parsed = parseMediaQueryList(mediaQueryList, { revision });
    return isParserError(parsed)
      ? "syntax-error"
      : evaluateMediaQueryList_(parsed, createEvaluatorConfig(options));
  }
  return isParserError(mediaQueryList)
    ? "false"
    : evaluateMediaQueryList_(mediaQueryList, createEvaluatorConfig(options));
};

export const evaluateMediaQueryList_ = (
  mediaQueryList: QueryListNode,
  config: EvaluatorConfig,
): Kleene3 => {
  const results = mediaQueryList.nodes.map((q) =>
    q === undefined ? "false" : evaluateMediaQuery_(q, config),
  );

  if (results.length === 0) {
    return "true";
  } else {
    let value: Kleene3 = "false";
    for (const result of results) {
      if (result === "true") {
        return "true";
      } else if (result === "unknown") {
        value = "unknown";
      }
    }
    return value;
  }
};
