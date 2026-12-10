import type { JSX } from "@solidjs/web";
import styles from "../styles/pair.module.css";

export interface SensitiveLayoutProps {
  children?: JSX.Element;
}

export function SensitiveLayout(props: SensitiveLayoutProps) {
  return <div class={styles.pageShell}>{props.children}</div>;
}
