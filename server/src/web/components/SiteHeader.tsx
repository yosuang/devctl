import type { AppRoute } from "../lib/router";
import styles from "../styles/app.module.css";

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
    <header class={styles.siteHeader}>
      <div class={styles.headerInner}>
        <a class={styles.brand} href="/" onClick={handleLink("/")}>
          <img class={styles.brandMark} src="/icon.svg" alt="" width="22" height="22" />
          <span>DevCTL</span>
        </a>
        <nav class={styles.nav} aria-label="Primary">
          <a
            class={[styles.navLink, isHome() && styles.navLinkActive]}
            href="/"
            aria-current={isHome() ? "page" : undefined}
            onClick={handleLink("/")}
          >
            Overview
          </a>
          <a
            class={[styles.navLink, isArtifacts() && styles.navLinkActive]}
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
