import { useTitle } from "../nav";
import { SUGGEST_COMPANY } from "../links";

export function NotFoundView({ what = "page" }: { what?: string }) {
  useTitle("Not found · tl;da");
  return (
    <div className="max-w-[520px] pt-[120px] pb-[160px] max-md:pt-16 max-md:pb-24">
      <p className="mono text-sm text-ink-3">404</p>
      <h1 className="mt-1">
        {what === "company"
          ? "We don't track that company, or the link is wrong."
          : `We can't find that ${what}, or the link is wrong.`}
      </h1>
      <p className="mt-3 text-ink-2">
        Try the search above. If it's a company on Greenhouse, Lever or Ashby, you can ask us to add
        it.
      </p>
      <div className="mt-6 flex gap-5">
        <a href="/" className="link inline-flex items-center min-h-touch">
          Home
        </a>
        <a
          href={SUGGEST_COMPANY}
          rel="noopener noreferrer"
          target="_blank"
          className="link inline-flex items-center min-h-touch"
        >
          Suggest a company ↗<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </div>
  );
}

export default function NotFound() {
  return <NotFoundView />;
}
