import { Match, Switch, createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { PublicLayout } from "./layouts/PublicLayout";
import { SensitiveLayout } from "./layouts/SensitiveLayout";
import { currentPathname, isSensitiveRoute, pageTitle, parseAppRoute } from "./lib/router";
import { ArtifactsPage } from "./pages/ArtifactsPage";
import { HomePage } from "./pages/HomePage";
import { PairPage } from "./pages/PairPage";
import styles from "./styles/app.module.css";

export interface AppProps {
  initialPath?: string;
}

export function App(props: AppProps) {
  const [pathname, setPathname] = createSignal<string>(() => currentPathname(props.initialPath));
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
    const targetRoute = parseAppRoute(path);
    if (isSensitiveRoute(targetRoute) !== isSensitiveRoute(route())) {
      window.location.assign(path);
      return;
    }
    window.history.pushState(null, "", path);
    setPathname(path);
  };

  return (
    <Switch>
      <Match when={route().kind === "pair"}>
        <SensitiveLayout>
          <PairPage />
        </SensitiveLayout>
      </Match>

      <Match when={route().kind !== "pair"}>
        <PublicLayout route={route()} onNavigate={navigate}>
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
              <main class={styles.container}>
                <section class={styles.emptyState}>
                  <h2>Page not found</h2>
                  <p>The requested path is not valid.</p>
                  <div class={styles.actions}>
                    <a
                      class={styles.btn}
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
        </PublicLayout>
      </Match>
    </Switch>
  );
}

export default App;
