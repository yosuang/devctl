import { Match, Show, Switch, createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { SiteHeader } from "./components/SiteHeader";
import { parseAppRoute, type AppRoute } from "./lib/router";
import { ArtifactsPage } from "./pages/ArtifactsPage";
import { HomePage } from "./pages/HomePage";

function pageTitle(route: AppRoute): string {
  switch (route.kind) {
    case "home":
      return "DevCTL — Development CLI";
    case "artifacts":
      return "Artifacts — DevCTL";
    case "artifact":
      return `${route.name} — Artifacts — DevCTL`;
    case "not_found":
      return "Not Found — DevCTL";
  }
}

export interface AppProps {
  initialPath?: string;
}

export function App(props: AppProps) {
  const [pathname, setPathname] = createSignal<string>(
    () => props.initialPath ?? window.location.pathname,
  );
  const route = createMemo(() => parseAppRoute(pathname()));

  createEffect(
    () => pageTitle(route()),
    (title) => {
      document.title = title;
    },
  );

  onSettled(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  });

  const navigate = (path: string) => {
    if (pathname() === path) return;
    window.history.pushState(null, "", path);
    setPathname(path);
  };

  return (
    <div class="app-shell">
      <SiteHeader route={route()} onNavigate={navigate} />

      <Switch>
        <Match when={route().kind === "home"}>
          <HomePage />
        </Match>
        <Match when={route().kind === "artifacts"}>
          <ArtifactsPage onNavigate={navigate} />
        </Match>
        <Match when={route().kind === "artifact" ? route() : null}>
          {(matched) => {
            const name = () => {
              const r = matched();
              return r.kind === "artifact" ? r.name : "";
            };
            return <ArtifactsPage artifactName={name()} onNavigate={navigate} />;
          }}
        </Match>
        <Match when={route().kind === "not_found"}>
          <main class="container">
            <section class="empty-state">
              <h2>Page not found</h2>
              <p>The requested path is not valid.</p>
              <div class="actions">
                <a
                  class="btn"
                  href="/artifacts"
                  onClick={(event) => {
                    event.preventDefault();
                    navigate("/artifacts");
                  }}
                >
                  Back to Artifacts
                </a>
              </div>
            </section>
          </main>
        </Match>
      </Switch>

      <Show when={route().kind !== "home"}>
        <footer class="site-footer">
          <div class="footer-inner">
            <span>DevCTL</span>
            <span class="mono">Read-only R2 Artifact Gateway</span>
          </div>
        </footer>
      </Show>
    </div>
  );
}
