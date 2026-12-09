interface CodeHit {
  rawValue?: string;
}

interface CodeDetector {
  detect(source: HTMLVideoElement): Promise<CodeHit[]>;
}

type QrDecodeFn = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
) => { data: string } | null;

function createBarcodeDetector(): CodeDetector | null {
  const Ctor = (
    globalThis as { BarcodeDetector?: new (options: { formats: string[] }) => CodeDetector }
  ).BarcodeDetector;
  if (typeof Ctor !== "function") return null;
  try {
    return new Ctor({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

async function loadQrFallback(): Promise<QrDecodeFn | null> {
  try {
    const mod = await import("jsqr");
    const fn = mod.default;
    return typeof fn === "function" ? fn : null;
  } catch {
    return null;
  }
}

function stopStream(stream: MediaStream | null | undefined): void {
  if (stream && typeof stream.getTracks === "function") {
    for (const track of stream.getTracks()) {
      track.stop();
    }
  }
}

export function stopVideoStream(video: HTMLVideoElement | null): void {
  if (!video) return;
  stopStream(video.srcObject as MediaStream | null);
  video.srcObject = null;
}

export interface CameraScanner {
  start(video: HTMLVideoElement): Promise<boolean>;
  stop(video: HTMLVideoElement | null): void;
}

export function createCameraScanner(options: {
  onDecoded: (text: string) => void;
  onError: (message: string) => void;
  onStateChange: (scanning: boolean) => void;
}): CameraScanner {
  let timerId = 0;
  let runId = 0;

  const clearTimer = (): void => {
    if (timerId) {
      window.clearInterval(timerId);
      timerId = 0;
    }
  };

  const stop = (video: HTMLVideoElement | null): void => {
    runId += 1;
    clearTimer();
    stopVideoStream(video);
    options.onStateChange(false);
  };

  const start = async (video: HTMLVideoElement): Promise<boolean> => {
    const myRun = ++runId;
    clearTimer();
    stopVideoStream(video);

    const detector = createBarcodeDetector();
    const decode = detector ? null : await loadQrFallback();
    if (myRun !== runId) return false;
    if (!detector && !decode) {
      stop(video);
      options.onError(
        "QR scanning is not supported in this browser; paste the configuration instead.",
      );
      return false;
    }

    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      stop(video);
      options.onError("Camera access is unavailable; paste the configuration instead.");
      return false;
    }

    let stream: MediaStream;
    try {
      stream = await media.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
    } catch {
      if (myRun !== runId) return false;
      stop(video);
      options.onError("Camera permission was denied; paste the configuration instead.");
      return false;
    }

    if (myRun !== runId) {
      stopStream(stream);
      return false;
    }

    try {
      video.srcObject = stream;
      options.onStateChange(true);
      await video.play();
    } catch {
      if (myRun !== runId) {
        stopStream(stream);
        return false;
      }
      stop(video);
      options.onError("Camera permission was denied; paste the configuration instead.");
      return false;
    }

    if (myRun !== runId) {
      stopVideoStream(video);
      return false;
    }

    let canvas: HTMLCanvasElement | null = null;
    let ctx: CanvasRenderingContext2D | null = null;
    let busy = false;

    timerId = window.setInterval(() => {
      if (myRun !== runId || busy || video.readyState < 2) return;
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (!width || !height) return;

      if (detector) {
        busy = true;
        void detector.detect(video).then(
          (hits) => {
            busy = false;
            const text = hits[0]?.rawValue;
            if (text && myRun === runId) {
              stop(video);
              options.onDecoded(text);
            }
          },
          () => {
            busy = false;
          },
        );
        return;
      }

      if (!decode) return;
      if (!canvas || !ctx) {
        canvas = document.createElement("canvas");
        ctx = canvas.getContext("2d");
      }
      if (!canvas || !ctx) return;
      canvas.width = width;
      canvas.height = height;
      ctx.drawImage(video, 0, 0);
      const frame = ctx.getImageData(0, 0, width, height);
      const hit = decode(frame.data, frame.width, frame.height);
      if (hit?.data && myRun === runId) {
        stop(video);
        options.onDecoded(hit.data);
      }
    }, 250);

    return true;
  };

  return { start, stop };
}
