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
  PlainFeatureNode,
  QueryListNode,
  ValueNode,
} from "media-query-parser";
import { isParserError, parseMediaFeature, parseMediaQueryList } from "media-query-parser";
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

export interface EvaluateOptions {
  /**
   * Resolve according to a specific revision of the spec.
   * Default "latest" (the newest supported revision).
   */
  revision?: Revision;
  /**
   * The environment: the device's media type plus a snapshot of concrete
   * feature values.
   */
  env?: {
    /** The environment's media type. Default "unknown". */
    type?: "screen" | "print" | "unknown";
    /**
     * Environment snapshot: one concrete value per feature, as a raw CSS value
     * string (e.g. `"50px"`, `"portrait"`, `"1/2"`), parsed into a value node
     * by media-query-parser under the options' revision. Features present
     * resolve definitively; known features absent from `features` default to
     * "unknown" (partial environment). Unparseable strings throw a TypeError.
     * (Single value per feature for now; multi-match arrays may return later.)
     */
    features?: Record<string, string>;
  };

  /**
   * Override for general-enclosed nodes (reserved for future syntax and
   * extensions). Must return a valid Kleene3. Default: () => "false".
   */
  customEvaluateGeneralEnclosed?: (node: GeneralEnclosedNode) => Kleene3;
}

export type EvaluatorConfig = {
  /** The world's feature resolver (closed-world defaults; see definitions.ts). */
  resolveFeature: (node: FeatureNode) => Kleene3;
  customEvaluateGeneralEnclosed: (node: GeneralEnclosedNode) => Kleene3;
  mediaType: "screen" | "print" | "unknown";
  definitions: Map<string, KnownFeature>;
  envValues: Map<string, Array<ValueNode>>;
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
 * Parses a raw CSS value string from env.features into a value node, via a
 * synthetic plain feature wrapper. The wrapper guarantees value context on
 * success, and the parser rejects trailing garbage (no value smuggling).
 */
const parseEnvValue = (raw: string, feature: string, options?: EvaluateOptions): ValueNode => {
  const parsed = parseMediaFeature(`(x: ${raw})`, {
    revision: toParserRevision(options?.revision ?? "latest"),
  });
  if (isParserError(parsed)) {
    throw new TypeError(
      `env.features["${feature}"] is not a parseable CSS value: ${JSON.stringify(raw)}`,
    );
  }
  return (parsed as PlainFeatureNode).value;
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

  const defaultResolver = resolveFeatureWithDefinitions(definitionsRecord, {
    shouldAllowUnknownFeatures: false,
    shouldAllowUnknownFeatureExtensions: false,
  });
  const customEvaluateGeneralEnclosed =
    options?.customEvaluateGeneralEnclosed ?? ((): Kleene3 => "false");

  const mediaType = options?.env?.type ?? "unknown";
  if (mediaType !== "screen" && mediaType !== "print" && mediaType !== "unknown") {
    throw new TypeError(
      `env.type option must be "screen", "print", or "unknown"; received ${JSON.stringify(mediaType)}`,
    );
  }

  const envValues: EvaluatorConfig["envValues"] = new Map();
  for (const [name, raw] of Object.entries(options?.env?.features ?? {})) {
    envValues.set(name, [parseEnvValue(raw, name, options)]);
  }

  return {
    resolveFeature: (node) => defaultResolver(toResolvedFeature(node)),
    customEvaluateGeneralEnclosed: (node) =>
      assertKleene3(
        customEvaluateGeneralEnclosed(node),
        "customEvaluateGeneralEnclosed() return value",
      ),
    mediaType,
    definitions,
    envValues,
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
