export function NotFound() {
  return (
    <section className="mx-auto max-w-prose px-6 py-24 flex flex-col gap-4">
      <h1 className="font-display font-bold text-section">Nothing here.</h1>
      <p className="text-ink-2">That page doesn’t exist.</p>
      <a href="/" className="btn-outline self-start">
        Back to tl;da
      </a>
    </section>
  );
}
