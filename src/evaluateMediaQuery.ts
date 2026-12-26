/**
 * evaluateMediaQuery.ts — single media query: media type + condition.
 * Media type semantics per spec: "all" matches everything; "print"/"screen"
 * resolve against config.mediaType ("screen" = not print); deprecated and
 * unknown types match nothing ("false").
 */

import type { ParserError, QueryNode } from "media-query-parser";
import { isParserError, parseMediaQuery } from "media-query-parser";
import { evaluateMediaCondition_ } from "./evaluateMediaCondition.ts";
import type {
  EvaluateOptions,
  Evaluation,
  EvaluatorConfig,
  Kleene3,
} from "./evaluateMediaQueryList.ts";
import { and, createEvaluatorConfig, not, toParserRevision } from "./evaluateMediaQueryList.ts";

export const evaluateMediaQuery = (
  mediaQuery: string | QueryNode | ParserError,
  options?: EvaluateOptions,
): Evaluation => {
  if (typeof mediaQuery === "string") {
    const revision = toParserRevision(options?.revision ?? "latest");
    const parsed = parseMediaQuery(mediaQuery, { revision });
    return isParserError(parsed)
      ? "syntax-error"
      : evaluateMediaQuery_(parsed, createEvaluatorConfig(options));
  }
  return isParserError(mediaQuery)
    ? "false"
    : evaluateMediaQuery_(mediaQuery, createEvaluatorConfig(options));
};

export const evaluateMediaQuery_ = (mediaQuery: QueryNode, config: EvaluatorConfig): Kleene3 => {
  let typeMatch: Kleene3;
  const mediaType = config.mediaType;
  if (mediaQuery.type === undefined || mediaQuery.type === "all") typeMatch = "true";
  else if (mediaQuery.type === "print") {
    typeMatch = mediaType === "unknown" ? "unknown" : mediaType === "print" ? "true" : "false";
  } else if (mediaQuery.type === "screen") {
    typeMatch = mediaType === "unknown" ? "unknown" : mediaType === "screen" ? "true" : "false";
  } else typeMatch = "false";

  const conditionMatch =
    mediaQuery.condition === undefined
      ? "true"
      : evaluateMediaCondition_(mediaQuery.condition, config);

  const typeAndConditionMatch = and(typeMatch, conditionMatch);

  return mediaQuery.prefix === "not" ? not(typeAndConditionMatch) : typeAndConditionMatch;
};
