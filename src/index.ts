#!/usr/bin/env node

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
 * ```
 *
 * Internal reminder: every exported _module_ plus exports within should have a JSDoc comment.
 */

export { evaluateMediaCondition } from "./evaluateMediaCondition.ts";
export { evaluateMediaFeature } from "./evaluateMediaFeature.ts";
export { evaluateMediaInParens } from "./evaluateMediaInParens.ts";
export { evaluateMediaQuery } from "./evaluateMediaQuery.ts";
export type {
  EvaluateOptions,
  FeatureKnowledge,
  Kleene3,
  ResolvedFeature,
} from "./evaluateMediaQueryList.ts";
export {
  and,
  DEFAULT_KNOWN_FEATURES,
  evaluateMediaQueryList,
  not,
  or,
} from "./evaluateMediaQueryList.ts";
export * from "./valueHelpers.ts";

/* CLI Entrypoint */
if (import.meta.main === true) {
  const { evaluateMediaQueryList } = await import("./evaluateMediaQueryList.ts");

  const hasCol = !process.env.NO_COLOR;

  const cliFormat = (str: string, modifier: string): string => {
    return `${hasCol ? `\u001B[${modifier}m` : ""}${str}${hasCol ? "\u001B[0m" : ""}`;
  };

  const args = process.argv.slice(2);
  const query = args[0];
  if (query === undefined) {
    console.log("usage:\n\nmedia-query-evaluator <media-query>");
    process.exit(1);
  } else {
    console.log(cliFormat("evaluating this media query:", "36"));
    console.log("");
    console.log(cliFormat("@media ", "37") + query + cliFormat(" { /* ... */ }", "37"));
    console.log("");
    const result = evaluateMediaQueryList(query);
    console.log(`${cliFormat("=>", "37")} ${cliFormat(cliFormat(result, "1"), "33")}`);
    console.log("");
    if (result === "unknown") {
      console.log(cliFormat("some (but not all browsers) will match this media query", "33  "));
    } else if (result === "true") {
      console.log(
        cliFormat(
          "all browsers will match this media query\n\nit is equivalent to @media all {}",
          "33 ",
        ),
      );
    } else {
      console.log(
        cliFormat(
          "no browsers will match this media query\n\nit can safely be removed along with its contents",
          "33 ",
        ),
      );
    }
  }
}
