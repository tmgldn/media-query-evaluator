/**!
 * You @license CC-BY-4.0 media-query-evaluator from Tom Golden <oss@tmgldn.com>.
 *
 * @example
 *
 * ```ts
 * import { evaluateMediaQuery, evaluateMediaQueryList } from "media-query-evaluator";
 *
 * evaluateMediaQuery(`not all`);
 * // => "false"
 * evaluateMediaQuery(`all`);
 * // => "true"
 * evaluateMediaQueryList(`all, not all`);
 * // => "true"
 * evaluateMediaQuery(`(width > 100px)`);
 * // => "unknown" (depends on the environment)
 * evaluateMediaQuery(`(width > 100px)`, {
 *   // provide custom feature evaluation (e.g. for custom or unknown features)
 *   customEvaluateFeature: () => "true",
 * });
 * // => "true"
 * evaluateMediaQuery(`'unclosed string`);
 * // => "syntax-error" (the input could not be parsed)
 * ```
 */

export type {
  FeatureRevision,
  ResolveFeatureWithDefinitionsOptions,
  Revision,
} from "./definitions.ts";
export {
  DEFAULT_KNOWN_FEATURES,
  FEATURE_REVISIONS,
  getFeatureDefinitionsForRevision,
  resolveFeatureWithDefinitions,
  toParserRevision,
} from "./definitions.ts";
export { evaluateMediaCondition } from "./evaluateMediaCondition.ts";
export { evaluateMediaFeature } from "./evaluateMediaFeature.ts";
export { evaluateMediaInParens } from "./evaluateMediaInParens.ts";
export { evaluateMediaQuery } from "./evaluateMediaQuery.ts";
export type {
  EvaluateOptions,
  Evaluation,
  EvaluatorConfig,
  FeatureKnowledge,
  Kleene3,
  KnownFeature,
  ResolvedFeature,
  ValueContinuousRange,
} from "./evaluateMediaQueryList.ts";
export {
  and,
  createEvaluatorConfig,
  createEvaluatorConfigFromDefinitions,
  evaluateMediaQueryList,
  evaluateMediaQueryList_,
  not,
  or,
} from "./evaluateMediaQueryList.ts";
export * from "./valueHelpers.ts";
