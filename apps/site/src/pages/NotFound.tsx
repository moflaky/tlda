import { PAGE } from "../components/ui";
import { useTitle } from "../nav";

export function NotFoundView({ what = "page" }: { what?: string }) {
  useTitle("Not found · tl;da");
  return (
    <section className={`${PAGE} max-w-prose py-24 flex flex-col gap-4`}>
      <h1 className="m-0 font-display font-bold text-section leading-tight">Nothing here.</h1>
      <p className="m-0 text-ink-2">We have no {what} at this address.</p>
      <a href="/" className="btn-outline self-start">
        Back to tl;da
      </a>
    </section>
  );
}

export default function NotFound() {
  return <NotFoundView />;
}
