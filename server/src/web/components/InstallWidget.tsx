import { Button } from "@ui-sdk/solid/button";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs";
import { createSignal, onSettled } from "solid-js";
import { copyText } from "../lib/clipboard";

const DEFAULT_ORIGIN = "https://devctl.yosuang.dev";

export type InstallPlatform = "unix" | "windows";

function resolveOrigin(override?: string): string {
  const raw = override ?? window.location.origin;
  return raw.startsWith("https://") || raw.startsWith("http://") ? raw : DEFAULT_ORIGIN;
}

function detectPlatform(): InstallPlatform {
  return /windows/i.test(navigator.userAgent || "") ? "windows" : "unix";
}

export interface InstallWidgetProps {
  origin?: string;
  initialPlatform?: InstallPlatform;
}

export function InstallWidget(props: InstallWidgetProps) {
  const [platform, setPlatform] = createSignal<InstallPlatform>(
    () => props.initialPlatform ?? detectPlatform(),
  );
  const [copied, setCopied] = createSignal(false);
  let copyTimer: number | null = null;

  const clearTimer = () => {
    if (copyTimer !== null) {
      window.clearTimeout(copyTimer);
      copyTimer = null;
    }
  };

  onSettled(() => () => clearTimer());

  const origin = () => resolveOrigin(props.origin);
  const unixCommand = () => `curl -fsSL ${origin()}/install.sh | sh`;
  const windowsCommand = () => `irm ${origin()}/install.ps1 | iex`;
  const activeCommand = () => (platform() === "windows" ? windowsCommand() : unixCommand());

  const handlePlatformChange = (next: string | null) => {
    if (next === "unix" || next === "windows") {
      setPlatform(next);
      clearTimer();
      setCopied(false);
    }
  };

  const handleCopy = async () => {
    const ok = await copyText(activeCommand());
    if (!ok) return;
    clearTimer();
    setCopied(true);
    copyTimer = window.setTimeout(() => {
      setCopied(false);
      copyTimer = null;
    }, 1500);
  };

  return (
    <Tabs class="install-box" value={platform()} onValueChange={handlePlatformChange}>
      <div class="install-head">
        <TabsList class="install-tabs" aria-label="Install method">
          <TabsTab value="unix">macOS / Linux</TabsTab>
          <TabsTab value="windows">Windows (PowerShell)</TabsTab>
        </TabsList>
      </div>

      <div class="install-body">
        <TabsPanel value="unix" class="install-panel">
          <span class="install-prompt mono" aria-hidden="true">
            $
          </span>
          <pre class="install-cmd mono">{unixCommand()}</pre>
        </TabsPanel>

        <TabsPanel value="windows" class="install-panel">
          <span class="install-prompt mono" aria-hidden="true">
            PS&gt;
          </span>
          <pre class="install-cmd mono">{windowsCommand()}</pre>
        </TabsPanel>

        <Button
          class="btn btn-primary btn-sm"
          aria-label="Copy install command"
          onClick={handleCopy}
        >
          {copied() ? "Copied" : "Copy"}
        </Button>
      </div>
    </Tabs>
  );
}
