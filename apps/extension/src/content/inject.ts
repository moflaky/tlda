// Injected by chrome.scripting on Alt+Shift+D. Runs the adapters with the Readability fallback
// and hands the result to the worker. Reads only the page the user is on.
import { workday, DESCRIPTION_SEL } from "../adapters/workday";
import { send } from "../lib/messages";
import { detectJobExplicit } from "./detect";
import { waitForElement } from "./waitFor";

async function run(): Promise<void> {
  // Workday renders the description late: give it up to 5 s before reading.
  if (workday.matches(location.href)) await waitForElement(document, DESCRIPTION_SEL, 5000);
  await send({
    type: "decode:request",
    job: detectJobExplicit(document, location.href, new Date()),
    open: false,
  });
}

void run().catch(() => undefined);
