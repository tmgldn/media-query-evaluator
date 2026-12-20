import type {
  FeatureNode,
  GeneralEnclosedNode,
  ParserError,
  QueryListNode,
} from "media-query-parser";
import { isParserError, parseMediaQueryList } from "media-query-parser";
import { evaluateMediaQuery_ } from "./evaluateMediaQuery.ts";

export type Kleene3 = "true" | "false" | "unknown";
export const not = (kleene3: Kleene3): Kleene3 => {
  if (kleene3 === "true") return "false";
  else if (kleene3 === "false") return "true";
  return "unknown";
};
export const and = (...kleene3s: Kleene3[]): Kleene3 => {
  return kleene3s.reduce((x: Kleene3, y: Kleene3): Kleene3 => {
    if (x === "false" || y === "false") return "false";
    else if (x === "unknown" || y === "unknown") return "unknown";
    return "true";
  }, "true");
};
export const or = (...kleene3s: Kleene3[]): Kleene3 => {
  return kleene3s.reduce((x: Kleene3, y: Kleene3): Kleene3 => {
    if (x === "true" || y === "true") return "true";
    else if (x === "unknown" || y === "unknown") return "unknown";
    return "false";
  }, "false");
};

export type EvaluatorConfig = {
  evaluateUnknownFeature: (node: FeatureNode) => Kleene3;
  evaluateGeneralEnclosed: (node: GeneralEnclosedNode) => Kleene3;
  isLegacyBrowser: Kleene3;
  isMediaTypeScreen: Kleene3;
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
export type EvaluatorConfigInput = Partial<
  Omit<EvaluatorConfig, "features"> & {
    features: Record<
      string,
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
        }
    >;
  }
>;

export const DEFAULT_KNOWN_FEATURES: EvaluatorConfigInput["features"] = {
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

export const createEvaluatorConfig = (
  evaluatorConfigInput?: EvaluatorConfigInput | undefined,
): EvaluatorConfig => {
  const features: EvaluatorConfig["features"] = new Map();
  for (const [name, data] of entries({
    ...DEFAULT_KNOWN_FEATURES,
    ...evaluatorConfigInput?.features,
  })) {
    if (data.type === "discrete") {
      features.set(name, { ...data, values: new Set(data.values ?? []) });
    } else {
      features.set(name, { ...data, extraValues: new Map(entries(data?.extraValues ?? {})) });
    }
  }
  return {
    evaluateUnknownFeature: evaluatorConfigInput?.evaluateUnknownFeature ?? (() => "unknown"),
    // Per CSS Media Queries, unrecognized general-enclosed content makes the
    // query "not all", i.e. always false
    evaluateGeneralEnclosed: evaluatorConfigInput?.evaluateGeneralEnclosed ?? (() => "false"),
    isMediaTypeScreen: evaluatorConfigInput?.isMediaTypeScreen ?? "unknown",
    isLegacyBrowser: evaluatorConfigInput?.isLegacyBrowser ?? "unknown",
    features,
  };
};

export const evaluateMediaQueryList = (
  mediaQueryList: string | QueryListNode | ParserError,
  configInput?: EvaluatorConfigInput,
): Kleene3 => {
  const mql =
    typeof mediaQueryList === "string" ? parseMediaQueryList(mediaQueryList) : mediaQueryList;

  return isParserError(mql)
    ? "false"
    : evaluateMediaQueryList_(mql, createEvaluatorConfig(configInput));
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
