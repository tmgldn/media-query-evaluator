import type { ParserError, QueryNode } from "media-query-parser";
import { isParserError, parseMediaQuery } from "media-query-parser";
import { evaluateMediaCondition_ } from "./evaluateMediaCondition.ts";
import type { EvaluatorConfig, EvaluatorConfigInput, Kleene3 } from "./evaluateMediaQueryList.ts";
import { and, createEvaluatorConfig, not } from "./evaluateMediaQueryList.ts";

export const evaluateMediaQuery = (
  mediaQuery: string | QueryNode | ParserError,
  configInput?: EvaluatorConfigInput,
): Kleene3 => {
  const mq = typeof mediaQuery === "string" ? parseMediaQuery(mediaQuery) : mediaQuery;

  return isParserError(mq) ? "false" : evaluateMediaQuery_(mq, createEvaluatorConfig(configInput));
};

export const evaluateMediaQuery_ = (mediaQuery: QueryNode, config: EvaluatorConfig): Kleene3 => {
  if (config.isLegacyBrowser === "true" && mediaQuery.prefix === "only") {
    return "false";
  }

  let typeMatch: Kleene3;
  if (mediaQuery.type === undefined || mediaQuery.type === "all") typeMatch = "true";
  else if (mediaQuery.type === "screen") typeMatch = config.isMediaTypeScreen;
  else if (mediaQuery.type === "print") typeMatch = not(config.isMediaTypeScreen);
  else typeMatch = "false";

  const conditionMatch =
    mediaQuery.condition === undefined
      ? "true"
      : evaluateMediaCondition_(mediaQuery.condition, config);

  const typeAndConditionMatch = and(typeMatch, conditionMatch);

  return mediaQuery.prefix === "not" ? not(typeAndConditionMatch) : typeAndConditionMatch;
};
