import { getRequestEvent, isServer } from "@solidjs/web";
import { Button } from "@ui-sdk/solid/button";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/solid/tabs";
import { createSignal, onSettled } from "solid-js";
import { copyText } from "../lib/clipboard";
import { currentOrigin } from "../lib/router";
import styles from "../styles/app.module.css";

export type InstallPlatform = "unix" | "windows";

function detectPlatform(): InstallPlatform {
  const ua = isServer
    ? (getRequestEvent()?.request.headers.get("user-agent") ?? "")
    : (navigator.userAgent ?? "");
  return /windows/i.test(ua) ? "windows" : "unix";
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

  const origin = () => currentOrigin(props.origin);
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
    <Tabs class={styles.installBox} value={platform()} onValueChange={handlePlatformChange}>
      <div class={styles.installHead}>
        <TabsList class={styles.installTabs} aria-label="Install method">
          <TabsTab value="unix">macOS / Linux</TabsTab>
          <TabsTab value="windows">Windows (PowerShell)</TabsTab>
        </TabsList>
      </div>

      <div class={styles.installBody}>
        <TabsPanel value="unix" class={styles.installPanel}>
          <span class={[styles.installPrompt, "mono"]} aria-hidden="true">
            $
          </span>
          <pre class={[styles.installCmd, "mono"]}>{unixCommand()}</pre>
        </TabsPanel>

        <TabsPanel value="windows" class={styles.installPanel}>
          <span class={[styles.installPrompt, "mono"]} aria-hidden="true">
            PS&gt;
          </span>
          <pre class={[styles.installCmd, "mono"]}>{windowsCommand()}</pre>
        </TabsPanel>

        <Button
          class={[styles.btn, styles.btnPrimary, styles.btnSm]}
          aria-label="Copy install command"
          onClick={handleCopy}
        >
          {copied() ? "Copied" : "Copy"}
        </Button>
      </div>
    </Tabs>
  );
}
