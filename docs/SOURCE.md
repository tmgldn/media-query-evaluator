# XZX_PACKAGE_NAME_ZXZ

XZX_BADGE_NPM_ZXZ XZX_BADGE_TYPES_ZXZ XZX_BADGE_DEPENDENCIES_ZXZ XZX_BADGE_SIZE_ZXZ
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
// => "unknown"
evaluateMediaQueryList(`(width > 100px)`, {
  // this function can be modified to provide custom functionality
  evaluateUnknownFeature: (featureNode) => "true",
});
// => "true"
```

Can also be imported via `require("media-query-evaluator")`.

## Install

```sh
npm add XZX_PACKAGE_NAME_ZXZ
```

## CLI

```sh
npx media-query-evaluator "(width > 100px)"
```

## [**API Docs**](https://tmgldn.github.io/media-query-evaluator/api/)

## Node versions

Minimum version support: `node ^20.11.0 || >=21.2.0` (for the lib-easy toolchain and
`node --test` on TypeScript sources).

## Contributing

- PRs welcome and accepted
- Issues also very welcome
- Treat others with common courtesy and respect 🤝

Dev environment (for contributing):

- node >= 20.11.0
- npm install, then `npm run test`, `npm run lint` and `npm run build`

## Licence

XZX_LICENCE_ZXZ
