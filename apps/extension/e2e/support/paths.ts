import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

export const E2E_DIR = path.resolve(here, "..");
export const EXT_DIR = path.resolve(E2E_DIR, "..");
export const REPO_ROOT = path.resolve(EXT_DIR, "..", "..");
export const API_DIR = path.join(REPO_ROOT, "apps", "api");
export const DIST_DIR = path.join(EXT_DIR, "dist");
export const STATE_DIR = path.join(E2E_DIR, ".state");
export const ARTIFACTS_DIR = path.join(E2E_DIR, "artifacts");
export const RESUME_PDF = path.join(EXT_DIR, "test", "fixtures", "resume", "jordan-example.pdf");
