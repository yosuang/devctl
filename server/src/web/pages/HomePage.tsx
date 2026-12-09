import { InstallWidget, type InstallPlatform } from "../components/InstallWidget";

export interface HomePageProps {
  origin?: string;
  initialPlatform?: InstallPlatform;
}

export function HomePage(props: HomePageProps) {
  return (
    <main class="container landing-main">
      <section id="install" class="landing-hero">
        <h1>DevCTL</h1>
        <p class="lead">Developer control, in a single CLI.</p>
        <InstallWidget origin={props.origin} initialPlatform={props.initialPlatform} />
      </section>
    </main>
  );
}
