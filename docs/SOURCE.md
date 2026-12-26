# XZX_PACKAGE_NAME_ZXZ

XZX_BADGE_NPM_ZXZ XZX_BADGE_TYPES_ZXZ XZX_BADGE_SIZE_ZXZ
XZX_BADGE_LICENCE_ZXZ XZX_BADGE_COVERAGE_ZXZ

- **Evaluate CSS media queries** - detect if they always match, never match, or are unknown
- **Merge feature ranges** - correlated ranges on one feature are combined statically
- **Detect useless media queries** - find ones that can safely be removed
- **TypeScript friendly**
- **Zero-config** - works out of the box with sensible defaults for all standard media features

## Why?

Media queries in CSS can be statically analysed to determine if they will always match, never
match, or depend on the environment. This is useful for:

- **Dead code elimination** - remove media queries that never match
- **Simplification** - replace always-true queries with `@media all`
- **Analysis** - understand the behaviour of media queries at build time

## Example

```ts
import { evaluateMediaQuery, evaluateMediaQueryList } from "media-query-evaluator";

evaluateMediaQuery(`(width > 968px)`);
// => "unknown" (depends on the environment)
evaluateMediaQuery(`(width > 968px)`, { env: { features: { width: "1000px" } } });
// => "true"

evaluateMediaQuery(`not all`);
// => "false"
evaluateMediaQuery(`all`);
// => "true"
evaluateMediaQueryList(`all, not all`);
// => "true" (media query lists match if any sub media query is "true")

evaluateMediaQuery(`'unclosed string`);
// => "syntax-error" (the input could not be parsed)
```

Possible results are `"true" | "false" | "unknown" | "syntax-error"`.

> Can also be imported via `require("media-query-evaluator")`.

## Range and permutation merging

This library can account for how different media features can cancel each other out, e.g.

```ts
evaluateMediaQuery(`(width > 1in) or (width <= 2.54cm)`); // => "true"
evaluateMediaQuery(`not ((orientation: portrait) or (orientation: landscape))`); // => "false"
```

Where units can be directly compared, they are, else they fall back to `"unknown"`.

## Options

All `evaluate*` functions accept an optional options object:

- **`revision`** - the media queries specification revision to parse and evaluate against:
  `"latest"` (default) or a dated revision such as `"mq3@2012-06-19"`. Dated keys cover
  both grammar changes and feature-knowledge eras; each resolves to the grammar and
  feature world in effect at its date. Constructs that did not exist at the given
  revision produce `"syntax-error"`.
- **`env`** - the environment: `{ type, features }`. `type` is
  `"screen" | "print" | "unknown"` (default `"unknown"`); `features` holds known
  feature values as raw CSS value strings parsed by `media-query-parser`,
  e.g. `{ type: "screen", features: { width: "50px" } }` (one value per
  feature for now). Known features absent from `features` evaluate as `"unknown"`.
- **`customEvaluateGeneralEnclosed`** - callback for general-enclosed constructs such as
  `(foo)` (default: `() => "false"`).

## Install

```sh
npm add XZX_PACKAGE_NAME_ZXZ
```

## [**API Docs**](https://tmgldn.github.io/media-query-evaluator/api/)

## Node versions

Minimum version support: `node ^22.18.0 || >=24.2.0` (for unflagged `require(esm)`;
node 20/21/23 are EOL).

## Contributing

- PRs welcome and accepted
- Issues also very welcome
- Treat others with common courtesy and respect 🤝

Dev environment (for contributing):

- node >= 20.11.0
- npm install, then `npm run test`, `npm run lint` and `npm run build`

## Licence

XZX_LICENCE_ZXZ
