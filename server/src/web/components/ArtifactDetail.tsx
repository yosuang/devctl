import { Button } from "@ui-sdk/solid/button";
import { SegmentedControl, SegmentedControlItem } from "@ui-sdk/solid/segmented-control";
import { For, Show, createMemo, createSignal, onSettled } from "solid-js";
import {
  isSafeDownloadPath,
  isSafeHttpsUrl,
  isValidSha256,
  type ArtifactDetailResponse,
  type ArtifactFileEntry,
} from "../../shared/artifacts";
import { copyText } from "../lib/clipboard";
import { formatBytes, formatDate, formatPlatform, newestDateFromFiles } from "../lib/format";
import { currentOrigin } from "../lib/router";
import styles from "../styles/app.module.css";

interface CopyButtonProps {
  class: string | Array<string | undefined>;
  idleLabel: string;
  ariaLabel: string;
  value: string;
  title?: string;
}

function CopyButton(props: CopyButtonProps) {
  const [copied, setCopied] = createSignal(false);
  let timer: number | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };

  onSettled(() => () => clearTimer());

  const handleClick = async () => {
    const ok = await copyText(props.value);
    if (!ok) return;
    clearTimer();
    setCopied(true);
    timer = window.setTimeout(() => {
      setCopied(false);
      timer = null;
    }, 1500);
  };

  return (
    <Button
      class={props.class}
      aria-label={props.ariaLabel}
      title={props.title}
      onClick={handleClick}
    >
      {copied() ? "Copied" : props.idleLabel}
    </Button>
  );
}

export interface ArtifactDetailProps {
  name: string;
  detail: ArtifactDetailResponse;
  onNavigate: (path: string) => void;
}

export function ArtifactDetail(props: ArtifactDetailProps) {
  const [activeVersion, setActiveVersion] = createSignal<string>(() => {
    void props.name;
    return "all";
  });

  const versions = createMemo(() => props.detail.versions ?? []);
  const totalFiles = createMemo(() =>
    versions().reduce((sum, ver) => sum + (Array.isArray(ver.files) ? ver.files.length : 0), 0),
  );
  const visibleVersions = createMemo(() => {
    const selected = activeVersion();
    if (selected === "all") return versions();
    return versions().filter((ver) => ver.version === selected);
  });

  const summaryText = () => {
    const vCount = versions().length;
    const fCount = totalFiles();
    const base = `${vCount} ${vCount === 1 ? "version" : "versions"} · ${fCount} ${fCount === 1 ? "file" : "files"}`;
    return props.detail.latest ? `${base} · Latest ${props.detail.latest}` : base;
  };

  const navigateBack = (event: MouseEvent) => {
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
    props.onNavigate("/artifacts");
  };

  const safeFiles = (files: readonly ArtifactFileEntry[]) =>
    files.filter((file) => typeof file.name === "string" && isSafeDownloadPath(file.download_url));

  const origin = currentOrigin();

  return (
    <>
      <nav class={styles.breadcrumb} aria-label="Breadcrumb">
        <a href="/artifacts" onClick={navigateBack}>
          Artifacts
        </a>
        <span>/</span>
        <span class="mono">{props.name}</span>
      </nav>

      <div class={styles.pageHead}>
        <div>
          <h1 class="mono">{props.name}</h1>
          <p class={[styles.pageSub, "num"]}>{summaryText()}</p>
        </div>
        <div class={styles.actions}>
          <a
            class={[styles.btn, styles.btnSm, "mono"]}
            href={`/artifacts/${encodeURIComponent(props.name)}?format=json`}
          >
            JSON
          </a>
          <a class={[styles.btn, styles.btnSm]} href="/artifacts" onClick={navigateBack}>
            All Artifacts
          </a>
        </div>
      </div>

      <Show when={versions().length > 1}>
        <SegmentedControl
          class={styles.filterPills}
          aria-label="Filter version"
          value={activeVersion()}
          onValueChange={(next) => {
            if (next) setActiveVersion(next);
          }}
        >
          <SegmentedControlItem value="all">All</SegmentedControlItem>
          <For each={versions()}>
            {(ver) => (
              <SegmentedControlItem value={ver.version}>{ver.version}</SegmentedControlItem>
            )}
          </For>
        </SegmentedControl>
      </Show>

      <div>
        <For each={visibleVersions()}>
          {(ver) => {
            const files = safeFiles(ver.files);
            const newest = newestDateFromFiles(files);
            const countText = `${files.length} ${files.length === 1 ? "file" : "files"}`;
            const metaText = newest === "—" ? countText : `${countText} · ${newest}`;
            const upstream = isSafeHttpsUrl(ver.upstream_url) ? ver.upstream_url : null;

            return (
              <section class={styles.release} data-release={ver.version}>
                <div class={styles.releaseHead}>
                  <div class={styles.releaseTag}>
                    <span class="mono">{ver.version}</span>
                    <Show when={props.detail.latest === ver.version}>
                      <span class={[styles.badge, styles.badgeAccent]}>Latest</span>
                    </Show>
                  </div>
                  <div class={styles.releaseSide}>
                    <div class={[styles.releaseMeta, "num"]}>{metaText}</div>
                    <Show when={upstream}>
                      {(url) => (
                        <a
                          class={[styles.btn, styles.btnSm]}
                          href={url()}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Verify on GitHub
                        </a>
                      )}
                    </Show>
                  </div>
                </div>

                <table class={[styles.table, styles.tableRowHover]}>
                  <thead>
                    <tr>
                      <th>File</th>
                      <th class={styles.cellRight}>Size</th>
                      <th class={[styles.cellRight, styles.hideSm]}>Uploaded</th>
                      <th class={styles.cellRight} />
                    </tr>
                  </thead>
                  <tbody>
                    <For each={files}>
                      {(file) => {
                        const platform = formatPlatform(file);
                        const digest = isValidSha256(file.sha256)
                          ? file.sha256.toLowerCase()
                          : null;
                        const curlCmd = `curl -fLO ${origin}${file.download_url}`;

                        return (
                          <tr>
                            <td>
                              <a
                                class={["mono", styles.fileName]}
                                href={file.download_url}
                                download={file.name}
                              >
                                {file.name}
                              </a>
                              <Show when={platform || digest}>
                                <div class={styles.fileMeta}>
                                  <Show when={platform}>
                                    <span class={[styles.badge, "mono"]}>{platform}</span>
                                  </Show>
                                  <Show when={digest}>
                                    {(hash) => (
                                      <CopyButton
                                        class={[styles.shaBtn, "mono"]}
                                        idleLabel={`sha256:${hash().slice(0, 12)}…`}
                                        ariaLabel={`Copy SHA-256 for ${file.name}`}
                                        value={hash()}
                                        title={`Copy SHA-256: ${hash()}`}
                                      />
                                    )}
                                  </Show>
                                </div>
                              </Show>
                            </td>
                            <td class={[styles.cellRight, "num", styles.cardMeta]}>
                              {formatBytes(file.size)}
                            </td>
                            <td class={[styles.cellRight, "num", styles.cardMeta, styles.hideSm]}>
                              {formatDate(file.uploaded)}
                            </td>
                            <td class={styles.cellRight}>
                              <div class={styles.rowActions}>
                                <CopyButton
                                  class={[styles.btn, styles.btnSm]}
                                  idleLabel="Copy curl"
                                  ariaLabel={`Copy curl for ${file.name}`}
                                  value={curlCmd}
                                />
                                <a
                                  class={[styles.btn, styles.btnSm]}
                                  href={file.download_url}
                                  download={file.name}
                                >
                                  Download
                                </a>
                              </div>
                            </td>
                          </tr>
                        );
                      }}
                    </For>
                  </tbody>
                </table>
              </section>
            );
          }}
        </For>
      </div>
    </>
  );
}
