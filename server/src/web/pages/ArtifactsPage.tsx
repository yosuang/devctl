import { getRequestEvent, isServer } from "@solidjs/web";
import { Button } from "@ui-sdk/solid/button";
import { Errored, Loading, Match, Show, Switch, createMemo, createSignal } from "solid-js";
import type {
  ArtifactDetailResponse,
  ArtifactIndexResponse,
  RootArtifactItem,
} from "../../shared/artifacts";
import { ArtifactDetail } from "../components/ArtifactDetail";
import { ArtifactsIndex } from "../components/ArtifactsIndex";
import { fetchArtifactDetail, fetchArtifactsIndex, type ApiFetchResult } from "../lib/api";
import styles from "../styles/app.module.css";

interface ServerArtifactLocals {
  loadArtifactsIndex?: () => Promise<ApiFetchResult<ArtifactIndexResponse>>;
  loadArtifactDetail?: (name: string) => Promise<ApiFetchResult<ArtifactDetailResponse>>;
}

type ArtifactsViewState =
  | { kind: "index"; items: RootArtifactItem[] }
  | { kind: "detail"; name: string; detail: ArtifactDetailResponse }
  | { kind: "message"; title: string; message: string; backHref?: string };

interface MessageStateProps {
  title: string;
  message: string;
  backHref?: string;
  onNavigate: (path: string) => void;
  onRetry: () => void;
}

function MessageState(props: MessageStateProps) {
  const handleBack = (event: MouseEvent) => {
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
    if (props.backHref) props.onNavigate(props.backHref);
  };

  return (
    <section class={styles.emptyState}>
      <h2>{props.title}</h2>
      <p>{props.message}</p>
      <div class={styles.actions}>
        <Show when={props.backHref}>
          {(href) => (
            <a class={styles.btn} href={href()} onClick={handleBack}>
              Back to Artifacts
            </a>
          )}
        </Show>
        <Button class={styles.btn} onClick={props.onRetry}>
          Retry
        </Button>
      </div>
    </section>
  );
}

interface ArtifactsViewProps {
  state: ArtifactsViewState;
  onNavigate: (path: string) => void;
  onRetry: () => void;
}

function ArtifactsView(props: ArtifactsViewProps) {
  return (
    <Switch>
      <Match when={props.state.kind === "index" ? props.state : null}>
        {(entry) => <ArtifactsIndex items={entry().items} onNavigate={props.onNavigate} />}
      </Match>
      <Match when={props.state.kind === "detail" ? props.state : null}>
        {(entry) => (
          <ArtifactDetail
            name={entry().name}
            detail={entry().detail}
            onNavigate={props.onNavigate}
          />
        )}
      </Match>
      <Match when={props.state.kind === "message" ? props.state : null}>
        {(entry) => (
          <MessageState
            title={entry().title}
            message={entry().message}
            backHref={entry().backHref}
            onNavigate={props.onNavigate}
            onRetry={props.onRetry}
          />
        )}
      </Match>
    </Switch>
  );
}

export interface ArtifactsPageProps {
  artifactName?: string;
  onNavigate: (path: string) => void;
  loadIndex?: () => Promise<ApiFetchResult<ArtifactIndexResponse>>;
  loadDetail?: (name: string) => Promise<ApiFetchResult<ArtifactDetailResponse>>;
}

function serverLocals(): ServerArtifactLocals | undefined {
  if (!isServer) return undefined;
  return getRequestEvent()?.locals as ServerArtifactLocals | undefined;
}

export function ArtifactsPage(props: ArtifactsPageProps) {
  const [attempt, setAttempt] = createSignal(0);
  const key = createMemo(() => `${props.artifactName ?? "__index__"}:${attempt()}`);

  const viewState = createMemo(async (): Promise<ArtifactsViewState> => {
    void attempt();
    const locals = serverLocals();
    const name = props.artifactName;
    if (!name) {
      const fetchIndex = props.loadIndex ?? locals?.loadArtifactsIndex ?? fetchArtifactsIndex;
      const res = await fetchIndex();
      if (!res.ok) {
        return {
          kind: "message",
          title: res.kind === "network" ? "Network error" : "Unable to load artifacts",
          message:
            res.kind === "network"
              ? "Could not reach the artifact gateway."
              : "The artifact gateway returned an error.",
        };
      }
      return {
        kind: "index",
        items: Array.isArray(res.data.items) ? res.data.items : [],
      };
    }

    const fetchDetail = props.loadDetail ?? locals?.loadArtifactDetail ?? fetchArtifactDetail;
    const res = await fetchDetail(name);
    if (!res.ok) {
      if (res.kind === "not_found") {
        return {
          kind: "message",
          title: "Artifact not found",
          message: `No published files were found for "${name}".`,
          backHref: "/artifacts",
        };
      }
      return {
        kind: "message",
        title: res.kind === "network" ? "Network error" : "Unable to load artifact",
        message:
          res.kind === "network"
            ? "Could not reach the artifact gateway."
            : "The artifact gateway returned an error.",
        backHref: "/artifacts",
      };
    }
    return { kind: "detail", name, detail: res.data };
  });

  const retry = () => {
    setAttempt((n) => n + 1);
  };

  return (
    <main id="app" class={styles.container}>
      <Errored
        fallback={(_err, reset) => (
          <MessageState
            title="Unable to load artifacts"
            message="An unexpected error occurred while reading artifact metadata."
            backHref={props.artifactName ? "/artifacts" : undefined}
            onNavigate={props.onNavigate}
            onRetry={() => {
              reset();
              retry();
            }}
          />
        )}
      >
        <Loading on={key()} fallback={<p class={styles.statusLine}>Loading artifacts…</p>}>
          <ArtifactsView state={viewState()} onNavigate={props.onNavigate} onRetry={retry} />
        </Loading>
      </Errored>
    </main>
  );
}
