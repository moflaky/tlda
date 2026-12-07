// Injected by chrome.scripting on Alt+Shift+D. Runs the adapters with the Readability fallback
// and hands the result to the worker. Reads only the page the user is on.
import { send } from "../lib/messages";
import { detectJobExplicit } from "./detect";

void send({
  type: "decode:request",
  job: detectJobExplicit(document, location.href, new Date()),
  open: false,
}).catch(() => undefined);
