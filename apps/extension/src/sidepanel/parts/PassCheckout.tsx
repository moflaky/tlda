import { Button } from "../../ui";
import { useActions, useApp } from "../useApp";

/**
 * The purchase button and its states (opening, waiting, timeout, error), shared by screen 8 and
 * the Settings "Extend" button. The "paid" state is rendered by each screen.
 */
export function CheckoutButton({
  label,
  variant = "highlight",
  size = "default",
}: {
  label: string;
  variant?: "highlight" | "secondary";
  size?: "default" | "compact" | "hero";
}) {
  const app = useActions();
  const checkout = useApp((s) => s.checkout);
  const busy = checkout.status === "opening" || checkout.status === "waiting";
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant={variant}
        size={size}
        disabled={busy}
        loading={checkout.status === "opening"}
        onClick={() => void app.startCheckout()}
      >
        {checkout.status === "opening" ? "Opening checkout…" : label}
      </Button>
      {checkout.status === "waiting" ? (
        <p role="status" className="font-ui text-sm text-ink-2">
          Waiting for payment…
        </p>
      ) : null}
      {checkout.status === "timeout" ? (
        <p role="status" className="font-ui text-sm text-ink-2">
          Still waiting? If you paid, reopen tl;da in a minute and your Pass will show up.
        </p>
      ) : null}
      {checkout.status === "error" && checkout.error ? (
        <p role="alert" className="font-ui text-sm text-flag-ink">
          {checkout.error}
        </p>
      ) : null}
    </div>
  );
}
