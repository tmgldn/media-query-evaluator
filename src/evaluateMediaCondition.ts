import type { ConditionNode, ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaInParens_ } from "./evaluateMediaInParens.ts";
import type { EvaluatorConfig, EvaluatorConfigInput, Kleene3 } from "./evaluateMediaQueryList.ts";
import { and, createEvaluatorConfig, not, or } from "./evaluateMediaQueryList.ts";

export const evaluateMediaCondition = (
  condition: string | ConditionNode | ParserError,
  configInput?: EvaluatorConfigInput,
): Kleene3 => {
  const mc = typeof condition === "string" ? parseMediaCondition(condition) : condition;

  return isParserError(mc)
    ? "false"
    : evaluateMediaCondition_(mc, createEvaluatorConfig(configInput));
};

export const evaluateMediaCondition_ = (
  condition: ConditionNode,
  config: EvaluatorConfig,
): Kleene3 => {
  if (condition.op === "and") {
    return and(...condition.nodes.map((inParens) => evaluateMediaInParens_(inParens, config)));
  } else if (condition.op === "or") {
    return or(...condition.nodes.map((inParens) => evaluateMediaInParens_(inParens, config)));
  } else {
    return not(evaluateMediaInParens_(condition.nodes[0], config));
  }
};
