export const PAIR_PROTOCOL = {
  version: 1,
  previewRoute: "/v1/sessions/preview",
  submitRoute: "/v1/sessions/submit",
  sessionParam: "sc",
  keyParam: "k",
  capabilityBytes: 32,
  keyBytes: 32,
  nonceBytes: 12,
  tagBytes: 16,
  envelopeName: "devctl-pair-v1",
  aead: "aes-256-gcm",
} as const;
