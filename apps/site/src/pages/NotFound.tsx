import { Eyebrow, PAGE } from "../components/ui";
import { useTitle } from "../nav";

export function NotFoundView({ what = "page" }: { what?: string }) {
  useTitle("Not found · tl;da");
  return (
    <section className={`${PAGE} py-16 md:py-24 flex flex-col gap-5 items-start`}>
      <Eyebrow accent>Not found</Eyebrow>
      <h1 className="m-0 display text-hero leading-[1.04]">Nothing here.</h1>
      <p className="m-0 text-xl text-ink-2 max-w-prose">
        We have no {what} at this address. Use the search above to find a company, or start from the
        home page.
      </p>
      <div className="flex flex-wrap gap-3 pt-2">
        <a href="/" className="btn-primary">
          Back to tl;da
        </a>
        <a href="/explore" className="btn-outline">
          Explore the market
        </a>
      </div>
    </section>
  );
}

export default function NotFound() {
  return <NotFoundView />;
}
