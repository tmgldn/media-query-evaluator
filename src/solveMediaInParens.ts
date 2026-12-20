import type { InParensNode, ParserError } from "media-query-parser";
import { isParserError, parseMediaCondition } from "media-query-parser";
import { solveMediaCondition_ } from "./solveMediaCondition.ts";
import { solveMediaFeature_ } from "./solveMediaFeature.ts";
import type { Kleene3, SolverConfig, SolverConfigInput } from "./solveMediaQueryList.ts";
import { createSolverConfig } from "./solveMediaQueryList.ts";

export const solveMediaInParens = (
  inParens: string | InParensNode | ParserError,
  configInput?: SolverConfigInput,
): Kleene3 => {
  let ip: InParensNode | ParserError;
  if (typeof inParens === "string") {
    const mc = parseMediaCondition(`(${inParens})`);
    ip = isParserError(mc) ? mc : mc.nodes[0];
  } else {
    ip = inParens;
  }

  return isParserError(ip) ? "false" : solveMediaInParens_(ip, createSolverConfig(configInput));
};

export const solveMediaInParens_ = (inParens: InParensNode, config: SolverConfig): Kleene3 => {
  if (inParens.node._t === "condition") {
    return solveMediaCondition_(inParens.node, config);
  } else if (inParens.node._t === "feature") {
    return solveMediaFeature_(inParens.node, config);
  } else {
    return config.solveGeneralEnclosed(inParens.node);
  }
};
