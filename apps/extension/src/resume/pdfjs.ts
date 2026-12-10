import type * as Pdfjs from "pdfjs-dist";

/**
 * Loads pdf.js with its worker served from the extension bundle itself (Vite emits the worker as a
 * local asset and `?url` resolves to chrome-extension://<id>/assets/...). Never a CDN. Tests mock
 * this module with the legacy Node build.
 */
export async function loadPdfjs(): Promise<typeof Pdfjs> {
  const [lib, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  return lib;
}
