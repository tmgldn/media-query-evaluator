/**!
 * You @license CC-BY-4.0 media-query-evaluator from Tom Golden <oss@tmgldn.com>.
 *
 * @example
 *
 * ```ts
 * import { evaluateMediaQueryList } from "media-query-evaluator";
 *
 * evaluateMediaQueryList(`not all`);
 * // => "false"
 * evaluateMediaQueryList(`all`);
 * // => "true"
 * evaluateMediaQueryList(`(width > 100px)`);
 * // => "unknown"
 * evaluateMediaQueryList(`(width > 100px)`, {
 *   // this function can be modified to provide custom functionality
 *   customEvaluateFeature: () => "true",
 * });
 * // => "true"
 * ```
 *
 * Internal reminder: every exported _module_ plus exports within should have a JSDoc comment.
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
