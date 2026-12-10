import { useEffect, useState } from "react";
import { announcementFor } from "../../state/announce";
import { useActions } from "../useApp";

/**
 * The panel's one polite live region. It is mounted from the start (a region added together with
 * its text is not reliably announced) and its text changes when `announcementFor` has something to
 * say. Visually hidden; the undo toast is drawn separately and has no live region of its own.
 */
export function Announcer() {
  const { store } = useActions();
  const [line, setLine] = useState("");
  useEffect(
    () =>
      store.subscribe((next, prev) => {
        const said = announcementFor(prev, next);
        if (said === null) return;
        // Same words twice in a row still need a change to be read again.
        setLine((cur) => (cur === said ? `${said} ` : said));
      }),
    [store],
  );
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      data-testid="announcer"
      className="sr-only"
    >
      {line}
    </div>
  );
}
