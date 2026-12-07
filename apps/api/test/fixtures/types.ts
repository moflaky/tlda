import type { JobInput } from "@tlda/shared";
import type { JobExpectations } from "../../src/prompts/evalRules";

export type { JobExpectations };

export interface JobFixture {
  id: string;
  /** Short human label for the eval table. */
  label: string;
  job: JobInput;
  expect: JobExpectations;
}

export interface ResumeFixture {
  id: string;
  label: string;
  text: string;
}
