/** Interactions with the side panel UI (opened as a tab) and the on-page pill/toast. */
import { expect, type Locator, type Page } from "@playwright/test";
import { RESUME_PDF } from "./paths";

export const RESUME_TEXT =
  "Jordan Example\nSenior Software Engineer\n7 years of experience building web platforms.\nSkills: TypeScript, React, Node.js, PostgreSQL, Redis, AWS, Go\nAcme Widgets, 2019 to present. Led a team of five engineers.";

/** Screen 1 -> dev sign-in. Lands on screen 2 (resume) for a fresh profile. */
export async function signIn(panel: Page, email: string, pass = false): Promise<void> {
  await panel.getByLabel("Dev email").fill(email);
  if (pass) await panel.getByLabel("Sign in with a Pass").check();
  await panel.getByRole("button", { name: "Continue (dev)" }).click();
  await expect(
    panel.getByRole("heading", { name: "Add your resume to get a fit score" }),
  ).toBeVisible();
}

/** Screens 2 -> 3 -> 4 with a real PDF through the file input. */
export async function uploadResume(panel: Page): Promise<void> {
  await panel.getByLabel("Resume file").setInputFiles(RESUME_PDF);
  await expect(panel.getByRole("heading", { name: "Here’s what we read" })).toBeVisible();
  await expect(panel.getByText("jordan-example.pdf")).toBeVisible();
  await panel.getByRole("button", { name: "Looks right" }).click();
  await expect(panel.getByRole("heading", { name: "No job on this page" })).toBeVisible();
}

/** Same, with pasted text. */
export async function pasteResume(panel: Page, text = RESUME_TEXT): Promise<void> {
  await panel.getByRole("button", { name: "Paste resume text" }).click();
  await panel.getByLabel("Resume text").fill(text);
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel.getByRole("heading", { name: "Here’s what we read" })).toBeVisible();
  await panel.getByRole("button", { name: "Looks right" }).click();
  await expect(panel.getByRole("heading", { name: "No job on this page" })).toBeVisible();
}

/** Sign in + paste a resume: the usual starting point. */
export async function onboard(panel: Page, email: string, pass = false): Promise<void> {
  await signIn(panel, email, pass);
  await pasteResume(panel);
}

export function pill(jobPage: Page): Locator {
  return jobPage.locator("tlda-root").getByRole("button", { name: "Decode this job with tl;da" });
}

/** Click the on-page pill; the panel (another tab) receives the job and shows screen 4. */
export async function sendJobToPanel(jobPage: Page, panel: Page, title: string): Promise<void> {
  await jobPage.bringToFront();
  await pill(jobPage).click();
  await panel.bringToFront();
  await expect(panel.getByRole("heading", { name: title, exact: true })).toBeVisible();
}

export const decodeButton = (panel: Page) => panel.getByRole("button", { name: "Decode this job" });
/** A gist row of the result (a button once the decode is done), e.g. `resultRow(panel, "Company")`. */
export const resultRow = (panel: Page, label: string): Locator =>
  panel.getByRole("button", { name: new RegExp(`^${label}`) });

/** Opens a gist row if it is closed and returns its pane. */
export async function openRow(panel: Page, label: string): Promise<Locator> {
  const row = resultRow(panel, label);
  await expect(row).toBeVisible();
  if ((await row.getAttribute("aria-expanded")) !== "true") await row.click();
  const pane = panel.getByRole("region", { name: new RegExp(`^${label}`) });
  await expect(pane).toBeVisible();
  return pane;
}

/** Screen 6: waits until the decode is done (the footer swaps its progress line for "I applied"). */
export async function waitForResults(panel: Page): Promise<void> {
  await expect(panel.getByRole("button", { name: "I applied", exact: true })).toBeVisible({
    timeout: 30_000,
  });
}

/** Screen 4 -> 5 -> 6. Returns once the result is on screen. */
export async function decodeToResults(panel: Page): Promise<void> {
  await decodeButton(panel).click();
  await waitForResults(panel);
}

/** Text of every reason in the Ghost reasons pane (opens it). No reasons: the row is plain, so []. */
export async function ghostReasons(panel: Page): Promise<string[]> {
  if ((await resultRow(panel, "Ghost reasons").count()) === 0) return [];
  const pane = await openRow(panel, "Ghost reasons");
  return (await pane.locator("li").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
}
