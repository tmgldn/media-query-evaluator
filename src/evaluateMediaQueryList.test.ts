import { strictEqual, throws } from "node:assert/strict";
import { test } from "node:test";
import { isParserError, parseMediaQueryList } from "media-query-parser";
import type { Kleene3, ResolvedFeature } from "./evaluateMediaQueryList.ts";
import {
  and,
  createEvaluatorConfig,
  evaluateMediaQueryList,
  evaluateMediaQueryList_,
  not,
  or,
} from "./evaluateMediaQueryList.ts";

const r = ([s = ""]: TemplateStringsArray) => {
  const node = parseMediaQueryList(s);
  if (isParserError(node)) throw new Error(`unexpected parse error in test: ${s}`);
  return node;
};

const resolveFeature = (f: ResolvedFeature): Kleene3 => {
  if (f.name === "aspect-ratio" && f.context === "value") {
    const n = typeof f.value === "number" ? f.value : NaN;
    return n === 2 ? "true" : "false";
  }
  return "unknown";
};

test("simple", () => {
  strictEqual(evaluateMediaQueryList(r``), "true");
  strictEqual(evaluateMediaQueryList(r`all`), "true");
  strictEqual(evaluateMediaQueryList(r`screen`), "unknown");
  strictEqual(evaluateMediaQueryList(r`print`), "unknown");
  strictEqual(evaluateMediaQueryList(r`not all`), "false");
  strictEqual(evaluateMediaQueryList(r`not screen`), "unknown");
  strictEqual(evaluateMediaQueryList(r`not print`), "unknown");
  strictEqual(evaluateMediaQueryList(r`screen`, { isPrint: "false" }), "true");
  strictEqual(evaluateMediaQueryList(r`screen`, { isPrint: "true" }), "false");
  strictEqual(evaluateMediaQueryList(r`screen`, { isPrint: "unknown" }), "unknown");
  strictEqual(evaluateMediaQueryList(r`print`, { isPrint: "true" }), "true");
  strictEqual(evaluateMediaQueryList(r`print`, { isPrint: "false" }), "false");
  strictEqual(evaluateMediaQueryList(r`print`, { isPrint: "unknown" }), "unknown");
});

test("only prefix is a no-op", () => {
  strictEqual(evaluateMediaQueryList(r`only screen`), "unknown");
  strictEqual(evaluateMediaQueryList(r`only print`), "unknown");
  strictEqual(evaluateMediaQueryList(r`only screen`, { isPrint: "true" }), "false");
  strictEqual(evaluateMediaQueryList(r`only print`, { isPrint: "true" }), "true");
});

test("mql combos", () => {
  strictEqual(evaluateMediaQueryList(r`not all, not all`), "false");
  strictEqual(evaluateMediaQueryList(r`not all, all`), "true");
  strictEqual(evaluateMediaQueryList(r`all, screen`), "true");
  strictEqual(evaluateMediaQueryList(r`screen, screen`), "unknown");
});

test("unknown type", () => {
  strictEqual(evaluateMediaQueryList(r`audial`), "false");
});

test("unknown feature", () => {
  strictEqual(evaluateMediaQueryList(r`(ainsley: harriott)`), "false");
});

test("boolean features", () => {
  strictEqual(evaluateMediaQueryList(r`(width)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(orientation)`), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio)`), "unknown");
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio)`, {
      resolveFeature: (f) =>
        f.name === "aspect-ratio" && f.context === "boolean" ? "true" : "false",
    }),
    "true",
  );
});

test("display-mode values", () => {
  strictEqual(evaluateMediaQueryList(r`(display-mode: application)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: fullscreen)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: picture-in-picture)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: browser)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(display-mode: villain)`), "false");
});

test("ua-color-scheme", () => {
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme: light)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme: dark)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme: sepia)`), "false");
  strictEqual(evaluateMediaQueryList(r`(ua-color-scheme)`), "true");
});

test("prefers-bold-text", () => {
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text: bold)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text: no-preference)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text: bolder)`), "false");
  strictEqual(evaluateMediaQueryList(r`(prefers-bold-text)`), "unknown");
});

test("no-preference evaluates false in boolean context", () => {
  strictEqual(evaluateMediaQueryList(r`(prefers-reduced-motion)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-reduced-transparency)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-contrast)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-reduced-data)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(prefers-color-scheme)`), "true");
});

test("value features", () => {
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2/1)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2/1)`, { resolveFeature }), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2)`, { resolveFeature }), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 4/2)`, { resolveFeature }), "true");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 3)`, { resolveFeature }), "false");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 6/2)`, { resolveFeature }), "false");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`, { resolveFeature }), "false");
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: 2e5/1e5)`, { resolveFeature }), "true");
});

test("range features", () => {
  strictEqual(evaluateMediaQueryList(r`(width > 1000px)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(width > -1px)`), "true");
  strictEqual(evaluateMediaQueryList(r`(min-width: -1px)`), "true");
  strictEqual(evaluateMediaQueryList(r`(width < -1px)`), "false");
  strictEqual(evaluateMediaQueryList(r`(max-width: -1px)`), "false");
});

test("mq conditions (and)", () => {
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution >= 0x)`), "true");
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution = 0x)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution = -1x)`), "false");
  strictEqual(evaluateMediaQueryList(r`(width > 0) and (resolution = 0x)`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(width >= 0) and (resolution = -1x)`), "false");
  strictEqual(evaluateMediaQueryList(r`(width < 0) and (resolution = -1x)`), "false");
});

test("mq conditions (or)", () => {
  strictEqual(evaluateMediaQueryList(r`((width >= 0) or (resolution >= 0x))`), "true");
  strictEqual(evaluateMediaQueryList(r`((width >= 0) or (resolution = 0x))`), "true");
  strictEqual(evaluateMediaQueryList(r`((width >= 0) or (resolution = -1x))`), "true");
  strictEqual(evaluateMediaQueryList(r`((width > 0) or (resolution = 0x))`), "unknown");
  strictEqual(evaluateMediaQueryList(r`((width > 0) or (resolution = -1x))`), "unknown");
  strictEqual(evaluateMediaQueryList(r`((width < 0) or (resolution = -1x))`), "false");
});

test("mq conditions (not)", () => {
  strictEqual(evaluateMediaQueryList(r`(not (width >= 0))`), "false");
  strictEqual(evaluateMediaQueryList(r`(not (width > 0))`), "unknown");
  strictEqual(evaluateMediaQueryList(r`(not (width < 0))`), "true");
});

test("query list string input", () => {
  strictEqual(evaluateMediaQueryList("(width > 100px)"), "unknown");
  strictEqual(evaluateMediaQueryList("???"), "false");
  strictEqual(evaluateMediaQueryList("screen;"), "false");
});

test("query list with no queries", () => {
  strictEqual(
    evaluateMediaQueryList_({ _t: "query-list", nodes: [] }, createEvaluatorConfig()),
    "true",
  );
});

test("query list with empty queries", () => {
  strictEqual(evaluateMediaQueryList(r`,`), "false");
  strictEqual(evaluateMediaQueryList(r`screen,,print`), "unknown");
});

test("general enclosed", () => {
  strictEqual(evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`), "false");
  strictEqual(
    evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`, { evaluateGeneralEnclosed: () => "true" }),
    "true",
  );
});

test("discrete feature without values (js runtime)", () => {
  strictEqual(
    evaluateMediaQueryList(r`(my-discrete: x)`, {
      features: {
        "my-discrete": { type: "discrete" } as unknown as { type: "discrete"; values: string[] },
      },
    }),
    "false",
  );
});

test("resolveFeature receives a normalized feature", () => {
  const seen: ResolvedFeature[] = [];
  const capture = (f: ResolvedFeature): Kleene3 => {
    seen.push(f);
    return "unknown";
  };
  const last = (): ResolvedFeature => {
    const f = seen[seen.length - 1];
    if (f === undefined) throw new Error("expected a captured feature");
    return f;
  };

  evaluateMediaQueryList(r`(aspect-ratio: 2/1)`, { resolveFeature: capture });
  strictEqual(seen.length, 1);
  strictEqual(last().name, "aspect-ratio");
  strictEqual(last().context, "value");
  strictEqual(last().value, 2);
  strictEqual(last().raw._t, "feature");

  evaluateMediaQueryList(r`(color: 5)`, { resolveFeature: capture });
  strictEqual(last().value, 5);

  evaluateMediaQueryList(r`(orientation: portrait)`, { resolveFeature: capture });
  strictEqual(last().value, "portrait");

  evaluateMediaQueryList(r`(width: 100px)`, { resolveFeature: capture });
  strictEqual(last().value, "100px");

  evaluateMediaQueryList(r`(width)`, { resolveFeature: capture });
  strictEqual(last().context, "boolean");
  strictEqual(last().value, null);

  evaluateMediaQueryList(r`(width > 100px)`, { resolveFeature: capture });
  strictEqual(last().context, "range");
  strictEqual(last().value, "100px");
});

test("kleene3 validation", () => {
  throws(
    () =>
      evaluateMediaQueryList(r`(width > 100px)`, {
        resolveFeature: () => false as unknown as Kleene3,
      }),
    /resolveFeature\(\) return value must be "true", "false", or "unknown"/,
  );
  throws(
    () =>
      evaluateMediaQueryList(r`(width > 100px)`, {
        resolveFeature: () => undefined as unknown as Kleene3,
      }),
    TypeError,
  );
  throws(
    () =>
      evaluateMediaQueryList(r`(width > 100px)`, {
        resolveFeature: () => "yes" as unknown as Kleene3,
      }),
    TypeError,
  );
  throws(
    () =>
      evaluateMediaQueryList(r`(aspect-ratio: -2/-1)`, {
        evaluateGeneralEnclosed: () => 1 as unknown as Kleene3,
      }),
    /evaluateGeneralEnclosed\(\) return value must be "true", "false", or "unknown"/,
  );
  throws(() => not("yes" as unknown as Kleene3), /not\(\) argument/);
  throws(() => and("true", 0 as unknown as Kleene3), /and\(\) argument/);
  throws(() => or(false as unknown as Kleene3), /or\(\) argument/);
  throws(
    () => evaluateMediaQueryList(r`screen`, { isPrint: "yes" as unknown as Kleene3 }),
    /isPrint option must be "true", "false", or "unknown"/,
  );
  throws(
    () => evaluateMediaQueryList(r`screen`, { isPrint: false as unknown as Kleene3 }),
    /isPrint option/,
  );
});
