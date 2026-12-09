import vocabulary from "../../../internal/pair/protocol/v1.json";

export const protocol = vocabulary;

export type SessionState = "active" | "submitted" | "consumed" | "expired";
export type ServerError = keyof typeof protocol.error_status;
export type SignatureName = keyof typeof protocol.signatures;

const statusCodes: Readonly<Record<ServerError, number>> = protocol.error_status;

export function errorStatus(error: ServerError): number {
  return statusCodes[error];
}

export function isServerError(value: string): value is ServerError {
  return Object.hasOwn(statusCodes, value);
}

export function isTerminal(state: string): boolean {
  return (protocol.terminal_states as readonly string[]).includes(state);
}
