/**
 * evaluateMediaCondition.ts — media conditions (and/or/not) over parenthesised
 * terms, combined with the kleene3 combinators.
 */

import type { ConditionNode, ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaInParens_ } from "./evaluateMediaInParens.ts";
import type {
  EvaluateOptions,
  Evaluation,
  EvaluatorConfig,
  Kleene3,
} from "./evaluateMediaQueryList.ts";
import { and, createEvaluatorConfig, not, or, toParserRevision } from "./evaluateMediaQueryList.ts";
import { tryMergeCondition } from "./rangeMerging.ts";

export const evaluateMediaCondition = (
  condition: string | ConditionNode | ParserError,
  options?: EvaluateOptions,
): Evaluation => {
  if (typeof condition === "string") {
    const revision = toParserRevision(options?.revision ?? "latest");
    const parsed = parseMediaCondition(condition, { revision });
    return isParserError(parsed)
      ? "syntax-error"
      : evaluateMediaCondition_(parsed, createEvaluatorConfig(options));
  }
  return isParserError(condition)
    ? "false"
    : evaluateMediaCondition_(condition, createEvaluatorConfig(options));
};

export const evaluateMediaCondition_ = (
  condition: ConditionNode,
  config: EvaluatorConfig,
): Kleene3 => {
  const merged = tryMergeCondition(condition, config);
  if (merged !== undefined) return merged;
  if (condition.op === "and") {
    return and(...condition.nodes.map((inParens) => evaluateMediaInParens_(inParens, config)));
  } else if (condition.op === "or") {
    return or(...condition.nodes.map((inParens) => evaluateMediaInParens_(inParens, config)));
  } else {
    return not(evaluateMediaInParens_(condition.nodes[0], config));
  }
};
