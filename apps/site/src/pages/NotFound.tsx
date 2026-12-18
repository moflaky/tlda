import { useTitle } from "../nav";
import { SUGGEST_COMPANY } from "../links";

export function NotFoundView({ what = "page" }: { what?: string }) {
  useTitle("Not found · tl;da");
  return (
    <div className="w">
      <div className="max-w-[640px] pt-16 pb-28 max-md:pt-10 max-md:pb-20">
        <p className="disp big404" aria-hidden="true">
          404
        </p>
        <h1 className="mt-4" style={{ fontSize: "var(--tl-text-display-md)" }}>
          {what === "company"
            ? "We don't track that company, or the link is wrong."
            : `We can't find that ${what}, or the link is wrong.`}
        </h1>
        <p className="mt-3 text-ink-2">
          Try the search above. If it's a company on Greenhouse, Lever or Ashby, you can ask us to
          add it.
        </p>
        <div className="mt-6 flex gap-3 flex-wrap">
          <a href="/" className="btn">
            Home
          </a>
          <a
            href={SUGGEST_COMPANY}
            rel="noopener noreferrer"
            target="_blank"
            className="btn outline"
          >
            Suggest a company ↗<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export default function NotFound() {
  return <NotFoundView />;
}
