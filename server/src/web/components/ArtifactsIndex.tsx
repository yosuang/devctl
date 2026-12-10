import { Field, FieldLabel } from "@ui-sdk/solid/field";
import { Input, InputClear, InputGroup } from "@ui-sdk/solid/input";
import { For, Show, createMemo, createSignal } from "solid-js";
import { isSafeName, type RootArtifactItem } from "../../shared/artifacts";
import styles from "../styles/app.module.css";

export interface ArtifactsIndexProps {
  items: readonly RootArtifactItem[];
  onNavigate: (path: string) => void;
}

export function ArtifactsIndex(props: ArtifactsIndexProps) {
  const [query, setQuery] = createSignal("");

  const safeItems = createMemo(() => props.items.filter((item) => isSafeName(item.name)));
  const hasLatest = createMemo(() =>
    safeItems().some((item) => typeof item.latest === "string" && item.latest.length > 0),
  );
  const filtered = createMemo(() => {
    const q = query().trim().toLowerCase();
    if (!q) return safeItems();
    return safeItems().filter((item) => item.name.toLowerCase().includes(q));
  });

  const countLabel = () => {
    const total = safeItems().length;
    const shown = filtered().length;
    const noun = total === 1 ? "artifact" : "artifacts";
    return query().trim() ? `${shown} of ${total} ${noun}` : `${total} ${noun}`;
  };

  const openArtifact = (href: string) => (event: MouseEvent) => {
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
    props.onNavigate(href);
  };

  return (
    <>
      <div class={styles.pageHead}>
        <div>
          <h1>Artifacts</h1>
          <p class={styles.pageSub}>
            Published tool binaries hosted in R2. Read-only distribution.
          </p>
        </div>
        <a class={[styles.btn, styles.btnSm, "mono"]} href="/artifacts?format=json">
          JSON
        </a>
      </div>

      <Show
        when={safeItems().length > 0}
        fallback={
          <section class={styles.emptyState}>
            <h2>No artifacts published yet</h2>
            <p>
              Upload binaries directly to the R2 bucket using the
              &lt;name&gt;/&lt;version&gt;/&lt;filename&gt; key structure:
            </p>
            <pre class="mono">
              {`pnpm exec wrangler r2 object put devctl-artifacts/mihomo/v1.19.0/mihomo-darwin-arm64-v1.19.0.gz \\\n  --file ./mihomo-darwin-arm64-v1.19.0.gz --remote`}
            </pre>
          </section>
        }
      >
        <div class={styles.toolbar}>
          <Field class={styles.searchField}>
            <FieldLabel class="sr-only">Filter artifacts</FieldLabel>
            <InputGroup class={styles.searchGroup}>
              <Input
                class={styles.searchInput}
                type="search"
                placeholder="Filter artifacts…"
                value={query()}
                onValueChange={setQuery}
              />
              <InputClear class={styles.searchClear} aria-label="Clear filter">
                ×
              </InputClear>
            </InputGroup>
          </Field>
          <span class={[styles.cardMeta, "num"]}>{countLabel()}</span>
        </div>

        <div class={styles.panel}>
          <table class={[styles.table, styles.tableRowHover]}>
            <thead>
              <tr>
                <th>Artifact</th>
                <Show when={hasLatest()}>
                  <th>Latest</th>
                </Show>
                <th class={styles.hideSm}>Endpoint</th>
                <th class={styles.cellRight} />
              </tr>
            </thead>
            <tbody>
              <For
                each={filtered()}
                fallback={
                  <tr>
                    <td class={styles.cardMeta} colspan={hasLatest() ? 4 : 3}>
                      No matching artifacts.
                    </td>
                  </tr>
                }
              >
                {(item) => {
                  const href = `/artifacts/${encodeURIComponent(item.name)}`;
                  return (
                    <tr>
                      <td>
                        <span class={styles.nameCell}>
                          <a
                            class={["mono", styles.fileName]}
                            href={href}
                            onClick={openArtifact(href)}
                          >
                            {item.name}
                          </a>
                          <Show when={item.type === "app" || item.type === "data"}>
                            <span class={[styles.badge, "mono"]}>{item.type}</span>
                          </Show>
                        </span>
                      </td>
                      <Show when={hasLatest()}>
                        <td>
                          <Show
                            when={item.latest}
                            fallback={<span class={styles.cardMeta}>—</span>}
                          >
                            {(ver) => <span class={[styles.badge, "mono"]}>{ver()}</span>}
                          </Show>
                        </td>
                      </Show>
                      <td class={[styles.hideSm, "mono", styles.cardMeta]}>{href}</td>
                      <td class={styles.cellRight}>
                        <a
                          class={[styles.btn, styles.btnSm]}
                          href={href}
                          onClick={openArtifact(href)}
                        >
                          Versions →
                        </a>
                      </td>
                    </tr>
                  );
                }}
              </For>
            </tbody>
          </table>
        </div>
      </Show>
    </>
  );
}
