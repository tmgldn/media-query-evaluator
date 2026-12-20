import type { InParensNode, ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaCondition_ } from "./evaluateMediaCondition.ts";
import { evaluateMediaFeature_ } from "./evaluateMediaFeature.ts";
import type { EvaluatorConfig, EvaluatorConfigInput, Kleene3 } from "./evaluateMediaQueryList.ts";
import { createEvaluatorConfig } from "./evaluateMediaQueryList.ts";

export const evaluateMediaInParens = (
  inParens: string | InParensNode | ParserError,
  configInput?: EvaluatorConfigInput,
): Kleene3 => {
  let ip: InParensNode | ParserError;
  if (typeof inParens === "string") {
    const mc = parseMediaCondition(`(${inParens})`);
    ip = isParserError(mc) ? mc : mc.nodes[0];
  } else {
    ip = inParens;
  }

  return isParserError(ip)
    ? "false"
    : evaluateMediaInParens_(ip, createEvaluatorConfig(configInput));
};

export const evaluateMediaInParens_ = (
  inParens: InParensNode,
  config: EvaluatorConfig,
): Kleene3 => {
  if (inParens.node._t === "condition") {
    return evaluateMediaCondition_(inParens.node, config);
  } else if (inParens.node._t === "feature") {
    return evaluateMediaFeature_(inParens.node, config);
  } else {
    return config.evaluateGeneralEnclosed(inParens.node);
  }
};
