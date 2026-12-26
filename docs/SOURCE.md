# XZX_PACKAGE_NAME_ZXZ

XZX_BADGE_NPM_ZXZ XZX_BADGE_TYPES_ZXZ XZX_BADGE_SIZE_ZXZ
XZX_BADGE_LICENCE_ZXZ XZX_BADGE_COVERAGE_ZXZ

- **Evaluate CSS media queries** - detect if they always match, never match, or are unknown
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
import { evaluateMediaQueryList } from "media-query-evaluator";

evaluateMediaQueryList(`not all`);
// => "false"
evaluateMediaQueryList(`all`);
// => "true"
evaluateMediaQueryList(`(width > 100px)`);
// => "unknown" (depends on the environment)
evaluateMediaQueryList(`(width > 100px)`, {
  // provide custom feature evaluation (e.g. for custom or unknown features)
  customEvaluateFeature: () => "true",
});
// => "true"
evaluateMediaQueryList(`screen;`);
// => "syntax-error" (the input could not be parsed)
```

Results are `"true" | "false" | "unknown" | "syntax-error"`. An invalid query inside an
otherwise valid query list contributes `"false"` rather than failing the whole list.

Can also be imported via `require("media-query-evaluator")`.

## Options

All `evaluate*` functions accept an optional options object:

- **`revision`** - the media queries specification revision to parse and evaluate against:
  `"latest"` (default) or a dated revision such as `"mq3@2012-06-19"`. Dated keys cover
  both grammar changes and feature-knowledge eras; each resolves to the grammar and
  feature world in effect at its date. Constructs that did not exist at the given
  revision produce `"syntax-error"`.
- **`mediaType`** - `"screen" | "print" | "unknown"` (default `"unknown"`).
- **`envValues`** - environment values known for features, as `media-query-parser` value
  nodes, e.g. `{ width: [{ _t: "dimension", value: 50, unit: "px", start: 0, end: 0 }] }`.
  Known features absent from the record evaluate as `"unknown"`.
- **`customEvaluateFeature`** - callback to evaluate a feature yourself. By default a
  closed-world resolver is used: unknown features and out-of-knowledge values evaluate
  `"false"`, while known features with unknown environment values evaluate `"unknown"`.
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
