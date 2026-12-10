import { Button } from "@ui-sdk/solid/button";
import { Field, FieldLabel } from "@ui-sdk/solid/field";
import { Textarea } from "@ui-sdk/solid/textarea";
import { Toggle, ToggleIcon } from "@ui-sdk/solid/toggle";
import { createSignal, onSettled } from "solid-js";
import { formatCountdown } from "../lib/format";
import { PAIR_PROTOCOL } from "../lib/pair-constants";
import { createCameraScanner, stopVideoStream } from "../lib/scanner";
import {
  postPairJson,
  sealPayload,
  sessionParamsFromHash,
  wipeSessionParams,
  type PairPost,
  type SessionParams,
} from "../lib/seal";
import styles from "../styles/pair.module.css";

const LOW_TIME_MS = 60_000;

type CardState = "loading" | "invalid" | "error" | "active" | "submitting" | "sent" | "expired";
type StatusTone = "info" | "success" | "warning" | "error";
type CountdownUrgency = "normal" | "low" | "done" | "expired";

export interface PairCardProps {
  hash?: string;
  post?: PairPost;
  clearHash?: () => void;
}

export function PairCard(props: PairCardProps) {
  const [cardState, setCardState] = createSignal<CardState>("loading");
  const [statusText, setStatusText] = createSignal("Connecting to session...");
  const [statusTone, setStatusTone] = createSignal<StatusTone>("info");
  const [fingerprintText, setFingerprintText] = createSignal("");
  const [countdownText, setCountdownText] = createSignal("");
  const [urgency, setUrgency] = createSignal<CountdownUrgency>("normal");
  const [sessionVisible, setSessionVisible] = createSignal(false);
  const [payload, setPayload] = createSignal("");
  const [scanning, setScanning] = createSignal(false);

  let params: SessionParams | null = null;
  let countdownId = 0;
  let videoEl: HTMLVideoElement | null = null;

  const setStatus = (text: string, tone: StatusTone) => {
    setStatusText(text);
    setStatusTone(tone);
  };

  const scanner = createCameraScanner({
    onDecoded: (decodedText) => {
      setPayload(decodedText);
      setStatus("QR scanned. Review and tap Send.", "success");
    },
    onError: (message) => {
      setStatus(message, "warning");
    },
    onStateChange: (active) => {
      setScanning(active);
    },
  });

  const wipeSecrets = () => {
    setPayload("");
    wipeSessionParams(params);
    params = null;
    scanner.stop(videoEl);
    stopVideoStream(videoEl);
    if (countdownId) {
      window.clearInterval(countdownId);
      countdownId = 0;
    }
  };

  const isActive = () => cardState() === "active";
  const canSubmit = () => isActive() && payload().trim().length > 0;
  const canClear = () => isActive() && payload().length > 0;

  onSettled(() => {
    const rawHash = props.hash ?? window.location.hash;
    const post = props.post ?? postPairJson;
    let disposed = false;

    const init = async () => {
      const parsed = sessionParamsFromHash(rawHash);
      if (!parsed) {
        if (disposed) return;
        setCardState("invalid");
        setStatus("Open this page from the terminal QR code.", "warning");
        return;
      }
      params = parsed;

      const preview = await post(PAIR_PROTOCOL.previewRoute, {
        v: PAIR_PROTOCOL.version,
        session_capability: parsed.sc,
      });
      if (disposed) {
        wipeSecrets();
        return;
      }

      if (typeof preview.error === "string" || typeof preview.fingerprint !== "string") {
        wipeSecrets();
        setCardState("error");
        setStatus(typeof preview.error === "string" ? preview.error : "session_not_found", "error");
        return;
      }

      setFingerprintText(preview.fingerprint);
      setSessionVisible(true);

      if (preview.state !== "active") {
        wipeSecrets();
        const submitted = preview.state === "submitted";
        setCardState(submitted ? "sent" : "expired");
        setUrgency(submitted ? "done" : "expired");
        const stateLabel = typeof preview.state === "string" ? preview.state : "expired";
        setStatus(
          submitted ? "Configuration was already submitted." : stateLabel,
          submitted ? "success" : "error",
        );
        return;
      }

      const remainingInitial =
        typeof preview.remaining_ms === "number" ? preview.remaining_ms : 300_000;
      const deadline = Date.now() + Math.max(0, remainingInitial);
      setCountdownText(formatCountdown(remainingInitial));
      setUrgency(remainingInitial <= LOW_TIME_MS ? "low" : "normal");
      setCardState("active");
      setStatus("Paste a node URI or Mihomo YAML, or scan a QR code.", "info");

      countdownId = window.setInterval(() => {
        if (cardState() !== "active" && cardState() !== "submitting") return;
        const left = deadline - Date.now();
        setCountdownText(formatCountdown(left));
        if (left <= 0) {
          wipeSecrets();
          setCardState("expired");
          setUrgency("expired");
          setStatus("Session expired. Restart devctl proxy start on your computer.", "error");
        } else {
          setUrgency(left <= LOW_TIME_MS ? "low" : "normal");
        }
      }, 1000);
    };

    void init();

    return () => {
      disposed = true;
      wipeSecrets();
    };
  });

  const handleScanChange = (nextPressed: boolean, details: { cancel: () => void }) => {
    if (!isActive() || !videoEl) {
      details.cancel();
      return;
    }
    if (!nextPressed) {
      scanner.stop(videoEl);
      return;
    }
    void scanner.start(videoEl);
  };

  const handleClear = () => {
    if (!isActive()) return;
    setPayload("");
  };

  const handleSubmit = async () => {
    if (!isActive() || !params) return;
    const text = payload().trim();
    if (!text) return;
    const currentParams = params;
    const capability = currentParams.sc;
    const post = props.post ?? postPairJson;
    const clearHash =
      props.clearHash ??
      (() => {
        window.history.replaceState(null, "", window.location.pathname || "/p");
      });

    setCardState("submitting");
    setStatus("Encrypting and sending...", "info");
    try {
      const envelope = await sealPayload(currentParams, text);
      if (cardState() !== "submitting" || !params) return;
      const res = await post(PAIR_PROTOCOL.submitRoute, {
        v: PAIR_PROTOCOL.version,
        session_capability: capability,
        envelope,
      });
      if (cardState() !== "submitting") return;
      if (typeof res.error === "string" || res.state !== "submitted") {
        setStatus(typeof res.error === "string" ? res.error : "bad_request", "error");
        if (res.error === "expired" || res.error === "consumed" || res.error === "conflict") {
          wipeSecrets();
          setCardState("expired");
          setUrgency("expired");
        } else if (params) {
          setCardState("active");
        }
        return;
      }
      wipeSecrets();
      clearHash();
      setCardState("sent");
      setUrgency("done");
      setStatus("Sent securely. You can close this page.", "success");
    } catch {
      if (cardState() !== "submitting" || !params) return;
      setCardState("active");
      setStatus("Failed to encrypt or send configuration.", "error");
    }
  };

  return (
    <>
      <main id="card" class={styles.card} data-state={cardState()}>
        <div class={styles.brandRow}>
          <div class={styles.brand}>
            <img class={styles.brandMark} src="/icon.svg" alt="" width="20" height="20" />
            <span>DevCTL</span>
          </div>
          <span class={styles.e2eBadge}>
            <svg class={styles.icon} viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect
                x="3"
                y="7"
                width="10"
                height="7"
                rx="1.5"
                stroke="currentColor"
                stroke-width="1.4"
              />
              <path
                d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
              />
            </svg>
            <span>E2E Encrypted</span>
          </span>
        </div>

        <header class={styles.cardHeader}>
          <h1>Send configuration</h1>
          <p class={styles.subtitle}>
            Verify the session code matches your terminal before sending.
          </p>
        </header>

        <section
          id="session-bar"
          class={styles.sessionBar}
          aria-label="Session details"
          hidden={!sessionVisible()}
        >
          <div class={styles.sessionCode}>
            <span class={styles.metaLabel}>Session code</span>
            <p id="fingerprint" class={[styles.fingerprintValue, "mono"]}>
              {fingerprintText()}
            </p>
          </div>
          <div id="countdown-pill" class={styles.countdownPill} data-urgency={urgency()}>
            <span class={styles.liveDot} aria-hidden="true" />
            <p id="countdown" class={[styles.countdownValue, "mono", "num"]}>
              {countdownText()}
            </p>
          </div>
        </section>

        <div id="scanner-box" class={styles.scannerBox} hidden={!scanning()}>
          <video
            id="camera"
            class={styles.cameraVideo}
            ref={(el) => {
              videoEl = el;
            }}
            autoplay
            muted
            playsinline
            hidden={!scanning()}
          />
          <div class={styles.scannerOverlay} aria-hidden="true">
            <div class={styles.scannerReticle}>
              <span />
              <span />
              <span />
              <span />
            </div>
            <span class={styles.scannerHint}>Align QR code within frame</span>
          </div>
        </div>

        <Field class={styles.fieldGroup} disabled={!isActive()}>
          <div class={styles.fieldHead}>
            <FieldLabel>Node URI or Mihomo YAML</FieldLabel>
            <Button
              id="clear"
              class={styles.textBtn}
              hidden={!canClear()}
              disabled={!canClear()}
              onClick={handleClear}
            >
              Clear
            </Button>
          </div>
          <Textarea
            id="payload"
            class={styles.payloadTextarea}
            rows={5}
            placeholder="vless://...  ss://...  hy2://...  or Mihomo YAML"
            spellcheck={false}
            autocomplete="off"
            autocapitalize="off"
            data-agent-secret
            value={payload()}
            onValueChange={setPayload}
          />
        </Field>

        <div class={styles.actions}>
          <Toggle
            id="scan"
            class={[styles.btn, styles.btnSecondary]}
            pressed={scanning()}
            disabled={!isActive()}
            onPressedChange={handleScanChange}
          >
            <ToggleIcon>
              <svg class={styles.icon} viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M2.5 5.5V3.5A1 1 0 0 1 3.5 2.5H5.5M10.5 2.5H12.5A1 1 0 0 1 13.5 3.5V5.5M13.5 10.5V12.5A1 1 0 0 1 12.5 13.5H10.5M5.5 13.5H3.5A1 1 0 0 1 2.5 12.5V10.5"
                  stroke="currentColor"
                  stroke-width="1.4"
                  stroke-linecap="round"
                />
                <rect
                  x="5.5"
                  y="5.5"
                  width="5"
                  height="5"
                  rx="0.75"
                  stroke="currentColor"
                  stroke-width="1.3"
                />
              </svg>
            </ToggleIcon>
            <span id="scan-label">{scanning() ? "Stop scan" : "Scan QR"}</span>
          </Toggle>

          <Button
            id="submit"
            class={[styles.btn, styles.btnPrimary]}
            disabled={!canSubmit()}
            data-agent-confirm="Encrypt and send this configuration to the paired DevCTL terminal"
            onClick={handleSubmit}
          >
            <svg class={styles.icon} viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M13.5 2.5L7.2 8.8M13.5 2.5L9.5 13.5L7.2 8.8L2.5 6.5L13.5 2.5Z"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>Send</span>
          </Button>
        </div>

        <p
          id="status"
          class={styles.status}
          role="status"
          aria-live="polite"
          data-tone={statusTone()}
        >
          {statusText()}
        </p>
      </main>

      <footer class={styles.trustNote}>
        <svg class={styles.icon} viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M8 1.8L3 3.8V7.6C3 10.9 5.1 13.5 8 14.3C10.9 13.5 13 10.9 13 7.6V3.8L8 1.8Z"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linejoin="round"
          />
          <path
            d="M6 8L7.4 9.4L10.3 6.5"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span>Encrypted locally with AES-256-GCM before upload · One-time handoff</span>
      </footer>
    </>
  );
}
