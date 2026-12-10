import { Hono } from "hono";
import { DecodeResultSchema } from "@tlda/shared";
import type { Env } from "../env";
import demo from "../demo/demoDecode.json";

/** Parsed once at load: a malformed demo file fails the first request and the test, not silently. */
const DEMO = DecodeResultSchema.parse(demo);

/**
 * GET /v1/demo: a static example decode for the Example screen. Public on purpose. It touches
 * no database, no model and no user state, so it works signed out.
 */
export const demoRoutes = new Hono<{ Bindings: Env }>();

demoRoutes.get("/demo", (c) => c.json(DEMO));
