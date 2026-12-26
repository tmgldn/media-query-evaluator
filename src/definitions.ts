/**
 * definitions.ts — revision-scoped feature knowledge and the default feature resolver.
 *
 * Revisions come in two kinds: the parser's grammar keys (ParserRevision) and
 * this package's feature-knowledge eras (FEATURE_REVISIONS); Revision is their
 * union. toParserRevision maps any union member to the parser key in effect at
 * its date; getFeatureDefinitionsForRevision maps it to the feature world in
 * effect at its date (the newest bucket dated on/before it). "latest" tracks
 * the living Editor's Draft; dated revisions are frozen worlds.
 *
 * Feature knowledge is revision-scoped: getFeatureDefinitionsForRevision(revision)
 * returns the definitions that exist in that world.
 * resolveFeatureWithDefinitions builds the default customEvaluateFeature. It
 * classifies each call by ignorance source:
 *   - unknown feature                        → shouldAllowUnknownFeatures
 *   - known feature, value outside knowledge → shouldAllowUnknownFeatureExtensions
 *   - known feature, value within knowledge  → "unknown" (value-ignorance)
 * whose defaults are "false" (closed world) unless the corresponding flag allows
 * "unknown".
 */

import {
  type DatedRevision as ParserDatedRevision,
  type Revision as ParserRevision,
  REVISIONS,
  type ValueNode,
} from "media-query-parser";
import type { FeatureKnowledge, Kleene3, ResolvedFeature } from "./evaluateMediaQueryList.ts";
import {
  compareLength,
  compareResolution,
  isValueInteger,
  isValueLength,
  isValueRatio,
  isValueResolution,
} from "./valueHelpers.ts";

/**
 * Feature-knowledge eras that are not parser grammar keys: verified spec
 * iterations where feature knowledge changed but the grammar did not. Bucket
 * keys in REVISION_FEATURE_ADDITIONS must be members here or in the parser's
 * REVISIONS. Dates are TR publication dates.
 */
export const FEATURE_REVISIONS = [
  "mq4@2016-07-06", // update-frequency → update; light-level removed from MQ4
  "mq4@2017-05-19", // + any-pointer, any-hover, color-gamut; scripting moved out of MQ4
  "mq5@2020-03-03", // MQ5 FPWD feature set
  "mq5@2020-06-03", // + video-*, dynamic-range
  "mq5@2020-07-31", // + prefers-contrast: forced; − light-level
  "mq5@2021-12-18", // + display-mode, viewport-segments, nav-controls
] as const;

/** Feature-knowledge era keys (the part of Revision that is not parser grammar keys). */
export type FeatureRevision = (typeof FEATURE_REVISIONS)[number];

/**
 * The evaluator's revision union: the parser's grammar keys plus this
 * package's feature-knowledge eras. String inputs are parsed under
 * toParserRevision(revision); feature worlds resolve via
 * getFeatureDefinitionsForRevision(revision).
 */
export type Revision = ParserRevision | FeatureRevision;

/** ISO date portion of a `mq${level}@${date}` key; ISO dates compare lexicographically. */
const revisionDate = (revision: string): string => revision.slice(revision.indexOf("@") + 1);

const KNOWN_REVISIONS: ReadonlySet<string> = new Set([
  "latest",
  ...REVISIONS,
  ...FEATURE_REVISIONS,
]);

const assertKnownRevision = (revision: string): void => {
  if (!KNOWN_REVISIONS.has(revision)) {
    throw new TypeError(
      `unknown revision ${JSON.stringify(revision)}; expected "latest" or one of: ${[...KNOWN_REVISIONS].join(", ")}`,
    );
  }
};

/**
 * Map any Revision to the parser grammar key in effect at its date: the
 * newest parser key dated on/before it ("latest" passes through). Every key
 * in the union is dated on/after the earliest parser key, so the filtered
 * list is never empty. REVISIONS is ordered oldest → newest by date.
 */
export const toParserRevision = (revision: Revision): ParserRevision => {
  if (revision === "latest") return "latest";
  assertKnownRevision(revision);
  const date = revisionDate(revision);
  const eligible = REVISIONS.filter((key) => revisionDate(key) <= date);
  return eligible[eligible.length - 1] as ParserDatedRevision;
};

export const DEFAULT_KNOWN_FEATURES: Record<string, FeatureKnowledge> = {
  "color-gamut": { type: "discrete", values: ["srgb", "p3", "rec2020"], ordered: true },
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
  "dynamic-range": { type: "discrete", values: ["standard", "high"], ordered: true },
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
  "video-color-gamut": { type: "discrete", values: ["srgb", "p3", "rec2020"], ordered: true },
  "video-dynamic-range": { type: "discrete", values: ["standard", "high"], ordered: true },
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

/**
 * SEED — feature membership per revision (each bucket = the earliest dated
 * revision containing those additions). Still approximate: verified spec
 * history places several additions at other iterations (e.g. any-pointer /
 * any-hover / color-gamut at mq4@2017-05-19, prefers-bold-text at
 * mq5@2026-02-19), and renames, removals and undated ED additions are not
 * modelled — re-bucketing is a follow-up task. Value-level history (e.g.
 * prefers-contrast renames) is not modelled either. "latest" additionally
 * includes the undated ED additions: prefers-reduced-data, ua-color-scheme
 * (and the display-mode picture-in-picture value).
 */
const REVISION_FEATURE_ADDITIONS: ReadonlyArray<{
  revision: Revision;
  adds: readonly string[];
}> = [
  {
    revision: "mq3@2012-06-19",
    adds: [
      "width",
      "height",
      "device-width",
      "device-height",
      "orientation",
      "aspect-ratio",
      "device-aspect-ratio",
      "color",
      "color-index",
      "monochrome",
      "resolution",
      "scan",
      "grid",
    ],
  },
  {
    revision: "mq4@2014-06-05",
    adds: [
      "color-gamut",
      "pointer",
      "hover",
      "any-pointer",
      "any-hover",
      "update",
      "overflow-block",
      "overflow-inline",
    ],
  },
  {
    revision: "mq5@2020-03-03",
    adds: [
      "environment-blending",
      "scripting",
      "inverted-colors",
      "prefers-reduced-motion",
      "prefers-reduced-transparency",
      "prefers-contrast",
      "prefers-color-scheme",
      "forced-colors",
    ],
  },
  {
    revision: "mq5@2020-06-03",
    adds: ["dynamic-range", "video-color-gamut", "video-dynamic-range"],
  },
  {
    revision: "mq5@2021-12-18",
    adds: [
      "display-mode",
      "horizontal-viewport-segments",
      "vertical-viewport-segments",
      "nav-controls",
    ],
  },
];

/** Buckets sorted oldest → newest by date (the world mapping relies on order). */
const ORDERED_BUCKETS = [...REVISION_FEATURE_ADDITIONS].sort((a, b) =>
  revisionDate(a.revision).localeCompare(revisionDate(b.revision)),
);

/**
 * The feature definitions that exist in the given world. "latest" returns the
 * full current set; a dated revision returns the frozen world in effect at its
 * date — every bucket dated on/before it. Parser grammar keys and feature eras
 * without their own bucket inherit the previous bucket's world. Unknown
 * revision keys throw (runtime guard for plain-JS callers).
 */
export const getFeatureDefinitionsForRevision = (
  revision: Revision,
): Record<string, FeatureKnowledge> => {
  if (revision === "latest") return { ...DEFAULT_KNOWN_FEATURES };
  assertKnownRevision(revision);

  const date = revisionDate(revision);
  const included = new Set<string>();
  for (const bucket of ORDERED_BUCKETS) {
    if (revisionDate(bucket.revision) > date) break;
    for (const name of bucket.adds) included.add(name);
  }

  const definitions: Record<string, FeatureKnowledge> = {};
  for (const [name, knowledge] of Object.entries(DEFAULT_KNOWN_FEATURES)) {
    if (included.has(name)) definitions[name] = knowledge;
  }
  return definitions;
};

export interface ResolveFeatureWithDefinitionsOptions {
  /** Unknown features evaluate to "unknown" when true, "false" when false. */
  shouldAllowUnknownFeatures: boolean;
  /** Values outside a known feature's knowledge evaluate to "unknown" when true, "false" when false. */
  shouldAllowUnknownFeatureExtensions: boolean;
}

const ZERO_NUMBER = { _t: "number", value: 0, flag: "integer", start: 0, end: 0 } as const;
const ZERO_RESOLUTION = { _t: "dimension", value: 0, unit: "x", start: 0, end: 0 } as const;

const isExtraValue = (knowledge: FeatureKnowledge, v: ValueNode): boolean =>
  v._t === "ident" &&
  knowledge.type === "range" &&
  knowledge.extraValues !== undefined &&
  v.value in knowledge.extraValues;

/** Whether the feature's queried value lies within the feature's knowledge. */
const isValueWithinKnowledge = (knowledge: FeatureKnowledge, feature: ResolvedFeature): boolean => {
  const raw = feature.raw;
  if (!("value" in raw)) return true; // boolean / double-range nodes carry no single value
  const v = raw.value;
  if (isExtraValue(knowledge, v)) return true;

  if (knowledge.type === "discrete") {
    // values may be undefined at runtime for plain-JS callers (guarded in config conversion)
    const values = knowledge.values ?? [];
    if (v._t === "ident") return values.includes(v.value);
    if (isValueInteger(v)) return values.includes(v.value);
    return false;
  }

  switch (knowledge.valueType) {
    case "integer":
      return (
        isValueInteger(v) &&
        (knowledge.canBeNegative || v.value >= 0) &&
        (knowledge.canBeZero || v.value !== 0)
      );
    case "length": {
      if (!isValueLength(v)) return false;
      const c = compareLength(v, ZERO_NUMBER);
      return !((c === "lt" && !knowledge.canBeNegative) || (c === "eq" && !knowledge.canBeZero));
    }
    case "ratio": {
      if (!isValueRatio(v)) return false;
      const l = v._t === "number" ? v.value : v.left;
      const r = v._t === "number" ? 1 : v.right;
      return !(
        (l === 0 && !knowledge.canNumeratorBeZero) ||
        (r === 0 && !knowledge.canDenominatorBeZero)
      );
    }
    case "resolution": {
      if (!isValueResolution(v)) return false;
      const c = compareResolution(v, ZERO_RESOLUTION);
      return !((c === "lt" && !knowledge.canBeNegative) || (c === "eq" && !knowledge.canBeZero));
    }
  }
};

/**
 * Build the default feature resolver from a definitions record. The returned
 * function classifies each call by ignorance source (see module header); the
 * flags decide whether construct-ignorance defaults to "unknown" (open) or
 * "false" (closed world).
 */
export const resolveFeatureWithDefinitions = (
  definitions: Record<string, FeatureKnowledge>,
  options: ResolveFeatureWithDefinitionsOptions,
): ((feature: ResolvedFeature) => Kleene3) => {
  return (feature) => {
    const knowledge = definitions[feature.name];
    if (knowledge === undefined) {
      return options.shouldAllowUnknownFeatures ? "unknown" : "false";
    }
    if (feature.context === "boolean") return "unknown"; // value-ignorance
    if (!isValueWithinKnowledge(knowledge, feature)) {
      return options.shouldAllowUnknownFeatureExtensions ? "unknown" : "false";
    }
    return "unknown"; // value-ignorance
  };
};
