import type { JSX } from "@solidjs/web";
import { Show, onSettled } from "solid-js";
import { SiteHeader } from "../components/SiteHeader";
import { connectWebMcp } from "../lib/agent";
import type { AppRoute } from "../lib/router";
import styles from "../styles/app.module.css";

export interface PublicLayoutProps {
  route: AppRoute;
  onNavigate: (path: string) => void;
  children?: JSX.Element;
}

export function PublicLayout(props: PublicLayoutProps) {
  onSettled(() => connectWebMcp());

  return (
    <div class={styles.appShell}>
      <SiteHeader route={props.route} onNavigate={props.onNavigate} />

      {props.children}

      <Show when={props.route.kind !== "home"}>
        <footer class={styles.siteFooter}>
          <div class={styles.footerInner}>
            <span>DevCTL</span>
            <span class="mono">Read-only R2 Artifact Gateway</span>
          </div>
        </footer>
      </Show>
    </div>
  );
}
