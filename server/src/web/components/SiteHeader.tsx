import type { AppRoute } from "../lib/router";

export interface SiteHeaderProps {
  route: AppRoute;
  onNavigate: (path: string) => void;
}

export function SiteHeader(props: SiteHeaderProps) {
  const handleLink = (path: string) => (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    props.onNavigate(path);
  };

  const isHome = () => props.route.kind === "home";
  const isArtifacts = () => props.route.kind === "artifacts" || props.route.kind === "artifact";

  return (
    <header class="site-header">
      <div class="header-inner">
        <a class="brand" href="/" onClick={handleLink("/")}>
          <img class="brand-mark" src="/icon.svg" alt="" width="22" height="22" />
          <span>DevCTL</span>
        </a>
        <nav class="nav" aria-label="Primary">
          <a
            class={["nav-link", { "is-active": isHome() }]}
            href="/"
            aria-current={isHome() ? "page" : undefined}
            onClick={handleLink("/")}
          >
            Overview
          </a>
          <a
            class={["nav-link", { "is-active": isArtifacts() }]}
            href="/artifacts"
            aria-current={isArtifacts() ? "page" : undefined}
            onClick={handleLink("/artifacts")}
          >
            Artifacts
          </a>
        </nav>
      </div>
    </header>
  );
}
