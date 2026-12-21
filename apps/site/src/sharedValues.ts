/**
 * The runtime values the site takes from `@tlda/shared`, imported from their own files. The package
 * index also builds every API schema and the role classifier at load time, and the bundler cannot
 * drop those. Types still come from `@tlda/shared`; they cost nothing.
 */
export { SKILLS, skillBySlug } from "../../../packages/shared/src/skills";
export { fitResults, matchPosting } from "../../../packages/shared/src/fit";
