#!/usr/bin/env node

/**!
 * You @license CC-BY-4.0 media-query-evaluator from Tom Golden <oss@tmgldn.com>.
 *
 * @example
 *
 * ```ts
 * import { solveMediaQueryList } from "media-query-evaluator";
 *
 * solveMediaQueryList(`not all`);
 * // => "false"
 * solveMediaQueryList(`all`);
 * // => "true"
 * solveMediaQueryList(`(width > 100px)`);
 * // => "unknown"
 * ```
 *
 * Internal reminder: every exported _module_ plus exports within should have a JSDoc comment.
 */

export { solveMediaCondition } from "./solveMediaCondition.ts";
export { solveMediaFeature } from "./solveMediaFeature.ts";
export { solveMediaInParens } from "./solveMediaInParens.ts";
export { solveMediaQuery } from "./solveMediaQuery.ts";
export { solveMediaQueryList } from "./solveMediaQueryList.ts";
export * from "./valueHelpers.ts";

/* CLI Entrypoint */
if (import.meta.main === true) {
  const { solveMediaQueryList } = await import("./solveMediaQueryList.ts");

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
    console.log(cliFormat("solving this media query:", "36"));
    console.log("");
    console.log(cliFormat("@media ", "37") + query + cliFormat(" { /* ... */ }", "37"));
    console.log("");
    const result = solveMediaQueryList(query);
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
