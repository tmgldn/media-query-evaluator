/**
 * evaluateMediaInParens.ts — a parenthesised term: a nested condition, a
 * feature, or general-enclosed content (delegated to config's handler).
 */

import type { InParensNode, ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { evaluateMediaCondition_ } from "./evaluateMediaCondition.ts";
import { evaluateMediaFeature_ } from "./evaluateMediaFeature.ts";
import type {
  EvaluateOptions,
  Evaluation,
  EvaluatorConfig,
  Kleene3,
} from "./evaluateMediaQueryList.ts";
import { createEvaluatorConfig, toParserRevision } from "./evaluateMediaQueryList.ts";

export const evaluateMediaInParens = (
  inParens: string | InParensNode | ParserError,
  options?: EvaluateOptions,
): Evaluation => {
  let ip: InParensNode | ParserError;
  if (typeof inParens === "string") {
    const revision = toParserRevision(options?.revision ?? "latest");
    const mc = parseMediaCondition(`(${inParens})`, { revision });
    ip = isParserError(mc) ? mc : mc.nodes[0];
  } else {
    ip = inParens;
  }

  if (isParserError(ip)) return typeof inParens === "string" ? "syntax-error" : "false";
  return evaluateMediaInParens_(ip, createEvaluatorConfig(options));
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
    return config.customEvaluateGeneralEnclosed(inParens.node);
  }
};
