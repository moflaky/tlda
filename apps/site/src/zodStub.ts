/**
 * Build-only stand-in for `zod`. The site imports values (the skill list, `fitResults`) from
 * `@tlda/shared`, whose files also build zod schemas at load time. The site never validates with
 * them, so in the production build `zod` resolves here and the real library stays out of the bundle.
 * Tests and dev use the real `zod`. See vite.config.ts.
 */
const chain: unknown = new Proxy(function () {}, {
  get: () => chain,
  apply: () => chain,
});

export const z = chain;
export default chain;
