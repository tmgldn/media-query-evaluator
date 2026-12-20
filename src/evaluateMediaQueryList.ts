import type { FeatureNode, GeneralEnclosedNode, QueryListNode } from "media-query-parser";
import { isParserError, parseMediaQueryList } from "media-query-parser";
import { evaluateMediaQuery_ } from "./evaluateMediaQuery.ts";

export type Kleene3 = "true" | "false" | "unknown";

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

export interface ResolvedFeature {
  name: string;
  context: "boolean" | "value" | "range";
  value: number | string | null;
  raw: FeatureNode;
}

export interface EvaluateOptions {
  isPrint?: Kleene3;
  features?: Record<string, FeatureKnowledge>;
  resolveFeature?: (feature: ResolvedFeature) => Kleene3;
  evaluateGeneralEnclosed?: (node: GeneralEnclosedNode) => Kleene3;
}

export type EvaluatorConfig = {
  resolveFeature: (node: FeatureNode) => Kleene3;
  evaluateGeneralEnclosed: (node: GeneralEnclosedNode) => Kleene3;
  isPrint: Kleene3;
  features: Map<
    string,
    | {
        type: "discrete";
        values: Set<string | number>;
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
      }
  >;
};

export const DEFAULT_KNOWN_FEATURES: Record<string, FeatureKnowledge> = {
  "color-gamut": { type: "discrete", values: ["srgb", "p3", "rec2020"] },
  "display-mode": {
    type: "discrete",
    values: [
      "application",
      "fullscreen",
      "standalone",
      "minimal-ui",
      "browser",
      "picture-in-picture",
    ],
  },
  "dynamic-range": { type: "discrete", values: ["standard", "high"] },
  "environment-blending": { type: "discrete", values: ["opaque", "additive", "subtractive"] },
  orientation: { type: "discrete", values: ["portrait", "landscape"] },
  "prefers-bold-text": { type: "discrete", values: ["no-preference", "bold"] },
  "prefers-color-scheme": { type: "discrete", values: ["light", "dark"] },
  "prefers-contrast": { type: "discrete", values: ["no-preference", "less", "more", "custom"] },
  "prefers-reduced-data": { type: "discrete", values: ["no-preference", "reduce"] },
  "prefers-reduced-motion": { type: "discrete", values: ["no-preference", "reduce"] },
  "prefers-reduced-transparency": { type: "discrete", values: ["no-preference", "reduce"] },
  scan: { type: "discrete", values: ["interlace", "progressive"] },
  "ua-color-scheme": { type: "discrete", values: ["light", "dark"] },
  "video-color-gamut": { type: "discrete", values: ["srgb", "p3", "rec2020"] },
  "video-dynamic-range": { type: "discrete", values: ["standard", "high"] },
  "any-hover": { type: "discrete", values: ["none", "hover"] },
  "any-pointer": { type: "discrete", values: ["none", "coarse", "fine"] },
  "forced-colors": { type: "discrete", values: ["none", "active"] },
  hover: { type: "discrete", values: ["none", "hover"] },
  "inverted-colors": { type: "discrete", values: ["none", "inverted"] },
  "nav-controls": { type: "discrete", values: ["none", "back"] },
  "overflow-block": { type: "discrete", values: ["none", "scroll", "paged"] },
  "overflow-inline": { type: "discrete", values: ["none", "scroll"] },
  pointer: { type: "discrete", values: ["none", "coarse", "fine"] },
  update: { type: "discrete", values: ["none", "slow", "fast"] },
  scripting: { type: "discrete", values: ["none", "initial-only", "enabled"] },
  grid: { type: "discrete", values: [0, 1] },
  resolution: {
    type: "range",
    valueType: "resolution",
    canBeZero: true,
    canBeNegative: false,
    extraValues: { infinite: Number.POSITIVE_INFINITY },
  },
  "device-height": { type: "range", valueType: "length", canBeZero: true, canBeNegative: false },
  "device-width": { type: "range", valueType: "length", canBeZero: true, canBeNegative: false },
  height: { type: "range", valueType: "length", canBeZero: true, canBeNegative: false },
  width: { type: "range", valueType: "length", canBeZero: true, canBeNegative: false },
  "device-aspect-ratio": {
    type: "range",
    valueType: "ratio",
    canNumeratorBeZero: true,
    canDenominatorBeZero: true,
  },
  "aspect-ratio": {
    type: "range",
    valueType: "ratio",
    canNumeratorBeZero: true,
    canDenominatorBeZero: true,
  },
  color: { type: "range", valueType: "integer", canBeZero: true, canBeNegative: false },
  "horizontal-viewport-segments": {
    type: "range",
    valueType: "integer",
    canBeZero: true,
    canBeNegative: false,
  },
  "color-index": { type: "range", valueType: "integer", canBeZero: true, canBeNegative: false },
  monochrome: { type: "range", valueType: "integer", canBeZero: true, canBeNegative: false },
  "vertical-viewport-segments": {
    type: "range",
    valueType: "integer",
    canBeZero: true,
    canBeNegative: false,
  },
};

const entries = <T extends string, U>(obj: Record<T, U>): [T, U][] =>
  Object.entries(obj) as [T, U][];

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

export const createEvaluatorConfig = (options?: EvaluateOptions): EvaluatorConfig => {
  const features: EvaluatorConfig["features"] = new Map();
  for (const [name, data] of entries({ ...DEFAULT_KNOWN_FEATURES, ...options?.features })) {
    if (data.type === "discrete") {
      features.set(name, { ...data, values: new Set(data.values ?? []) });
    } else {
      features.set(name, { ...data, extraValues: new Map(entries(data?.extraValues ?? {})) });
    }
  }
  const resolveFeature = options?.resolveFeature;
  const evaluateGeneralEnclosed = options?.evaluateGeneralEnclosed;
  return {
    resolveFeature: (node) =>
      assertKleene3(
        resolveFeature ? resolveFeature(toResolvedFeature(node)) : "unknown",
        "resolveFeature() return value",
      ),
    // Per CSS Media Queries, unrecognized general-enclosed content makes the
    // query "not all", i.e. always false
    evaluateGeneralEnclosed: (node) =>
      assertKleene3(
        evaluateGeneralEnclosed ? evaluateGeneralEnclosed(node) : "false",
        "evaluateGeneralEnclosed() return value",
      ),
    isPrint: assertKleene3(options?.isPrint ?? "unknown", "isPrint option"),
    features,
  };
};

export const evaluateMediaQueryList = (
  mediaQueryList: string | QueryListNode,
  options?: EvaluateOptions,
): Kleene3 => {
  const mql =
    typeof mediaQueryList === "string" ? parseMediaQueryList(mediaQueryList) : mediaQueryList;

  return isParserError(mql)
    ? "false"
    : evaluateMediaQueryList_(mql, createEvaluatorConfig(options));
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
