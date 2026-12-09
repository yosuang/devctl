import { Field, FieldLabel } from "@ui-sdk/solid/field";
import { Input, InputClear, InputGroup } from "@ui-sdk/solid/input";
import { For, Show, createMemo, createSignal } from "solid-js";
import { isSafeName, type RootArtifactItem } from "../../shared/artifacts";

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
      <div class="page-head">
        <div>
          <h1>Artifacts</h1>
          <p class="page-sub">Published tool binaries hosted in R2. Read-only distribution.</p>
        </div>
        <a class="btn btn-sm mono" href="/artifacts?format=json">
          JSON
        </a>
      </div>

      <Show
        when={safeItems().length > 0}
        fallback={
          <section class="empty-state">
            <h2>No artifacts published yet</h2>
            <p>
              Upload binaries directly to the R2 bucket using the
              &lt;name&gt;/&lt;version&gt;/&lt;filename&gt; key structure:
            </p>
            <pre class="mono">
              {`bunx wrangler r2 object put devctl-artifacts/mihomo/v1.19.0/mihomo-darwin-arm64-v1.19.0.gz \\\n  --file ./mihomo-darwin-arm64-v1.19.0.gz --remote`}
            </pre>
          </section>
        }
      >
        <div class="toolbar">
          <Field class="search-field">
            <FieldLabel class="sr-only">Filter artifacts</FieldLabel>
            <InputGroup class="search-group">
              <Input
                class="search-input"
                type="search"
                placeholder="Filter artifacts…"
                value={query()}
                onValueChange={setQuery}
              />
              <InputClear class="search-clear" aria-label="Clear filter">
                ×
              </InputClear>
            </InputGroup>
          </Field>
          <span class="card-meta num">{countLabel()}</span>
        </div>

        <div class="panel">
          <table class="table table-row-hover">
            <thead>
              <tr>
                <th>Artifact</th>
                <Show when={hasLatest()}>
                  <th>Latest</th>
                </Show>
                <th class="hide-sm">Endpoint</th>
                <th class="cell-right" />
              </tr>
            </thead>
            <tbody>
              <For
                each={filtered()}
                fallback={
                  <tr>
                    <td class="card-meta" colspan={hasLatest() ? 4 : 3}>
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
                        <span class="name-cell">
                          <a class="mono file-name" href={href} onClick={openArtifact(href)}>
                            {item.name}
                          </a>
                          <Show when={item.type === "app" || item.type === "data"}>
                            <span class="badge mono">{item.type}</span>
                          </Show>
                        </span>
                      </td>
                      <Show when={hasLatest()}>
                        <td>
                          <Show when={item.latest} fallback={<span class="card-meta">—</span>}>
                            {(ver) => <span class="badge mono">{ver()}</span>}
                          </Show>
                        </td>
                      </Show>
                      <td class="hide-sm mono card-meta">{href}</td>
                      <td class="cell-right">
                        <a class="btn btn-sm" href={href} onClick={openArtifact(href)}>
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
