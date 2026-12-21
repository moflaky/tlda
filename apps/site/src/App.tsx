import { lazy, Suspense } from "react";
import { Layout } from "./Layout";
import { Loading, PAGE } from "./components/ui";
import { Home } from "./pages/Home";
import { routeFor } from "./routes";

const Company = lazy(() => import("./pages/Company"));
const Posting = lazy(() => import("./pages/Posting"));
const Explore = lazy(() => import("./pages/Explore"));
const Leaderboards = lazy(() => import("./pages/Leaderboards"));
const Pay = lazy(() => import("./pages/Pay"));
const Fit = lazy(() => import("./pages/Fit"));
const About = lazy(() => import("./pages/About"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Terms = lazy(() => import("./pages/Terms"));
const NotFound = lazy(() => import("./pages/NotFound"));

/** `pathname` picks the page. The home page ships in the main bundle; everything else is split. */
export function App({ pathname }: { pathname: string }) {
  const { route, param } = routeFor(pathname);
  return (
    <Layout pathname={pathname}>
      <Suspense
        fallback={
          <div className={`${PAGE} pt-8`}>
            <Loading className="h-[calc(var(--tl-space-8)*8)]" />
          </div>
        }
      >
        {route === "home" && <Home />}
        {route === "company" && <Company key={param} slug={param!} />}
        {route === "posting" && <Posting key={param} id={param!} />}
        {route === "explore" && <Explore />}
        {route === "leaderboards" && <Leaderboards />}
        {route === "pay" && <Pay />}
        {route === "fit" && <Fit />}
        {route === "about" && <About />}
        {route === "privacy" && <Privacy />}
        {route === "terms" && <Terms />}
        {route === "not-found" && <NotFound />}
      </Suspense>
    </Layout>
  );
}
