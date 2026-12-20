import type { ConditionNode, ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { solveMediaInParens_ } from "./solveMediaInParens.ts";
import type { Kleene3, SolverConfig, SolverConfigInput } from "./solveMediaQueryList.ts";
import { and, createSolverConfig, not, or } from "./solveMediaQueryList.ts";

export const solveMediaCondition = (
  condition: string | ConditionNode | ParserError,
  configInput?: SolverConfigInput,
): Kleene3 => {
  const mc = typeof condition === "string" ? parseMediaCondition(condition) : condition;

  return isParserError(mc) ? "false" : solveMediaCondition_(mc, createSolverConfig(configInput));
};

export const solveMediaCondition_ = (condition: ConditionNode, config: SolverConfig): Kleene3 => {
  if (condition.op === "and") {
    return and(...condition.nodes.map((inParens) => solveMediaInParens_(inParens, config)));
  } else if (condition.op === "or") {
    return or(...condition.nodes.map((inParens) => solveMediaInParens_(inParens, config)));
  } else {
    return not(solveMediaInParens_(condition.nodes[0], config));
  }
};
