import { InstallWidget, type InstallPlatform } from "../components/InstallWidget";
import styles from "../styles/app.module.css";

export interface HomePageProps {
  origin?: string;
  initialPlatform?: InstallPlatform;
}

export function HomePage(props: HomePageProps) {
  return (
    <main class={[styles.container, styles.landingMain]}>
      <section id="install" class={styles.landingHero}>
        <h1>DevCTL</h1>
        <p class={styles.lead}>Developer control, in a single CLI.</p>
        <InstallWidget origin={props.origin} initialPlatform={props.initialPlatform} />
      </section>
    </main>
  );
}
