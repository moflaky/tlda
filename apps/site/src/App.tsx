import { Layout } from "./Layout";
import { Landing } from "./pages/Landing";
import { NotFound } from "./pages/NotFound";
import { Privacy } from "./pages/Privacy";
import { Terms } from "./pages/Terms";
import type { Route } from "./routes";

export function App({ route }: { route: Route }) {
  return (
    <Layout home={route === "home"}>
      {route === "home" && <Landing />}
      {route === "privacy" && <Privacy />}
      {route === "terms" && <Terms />}
      {route === "not-found" && <NotFound />}
    </Layout>
  );
}
