import { encodeHex, sha256, utf8 } from "../../shared/bytes";
import { protocol } from "../../shared/protocol";

export interface Grant {
  id: string;
  source_name: string;
  expires_at: number;
}

export interface RateLimited {
  error: "rate_limited";
}

export function windowId(now: number): number {
  return Math.floor(now / protocol.limits.window_ms);
}

export async function sourceObjectName(source: string): Promise<string> {
  return `source:${encodeHex(await sha256(utf8(source)))}`;
}

export async function shardObjectName(source: string): Promise<string> {
  const hash = await sha256(utf8(source));
  const index = (hash[0] ?? 0) % protocol.limits.shard_count;
  return `shard:${index}`;
}

export function sourceKey(request: Request): string {
  const header = request.headers.get("CF-Connecting-IP");
  if (!header) return protocol.local_source;
  return header;
}

export async function admit(env: Env, source: string): Promise<Grant | RateLimited> {
  const name = await sourceObjectName(source);
  const shard = env.GATE.getByName(await shardObjectName(source));
  const sourceDo = env.GATE.getByName(name);
  let released: number[] = [];
  try {
    released = await sourceDo.releaseExpired(Date.now());
  } catch {
    return { error: "rate_limited" };
  }
  for (const window of released) {
    try {
      await shard.refund(window);
    } catch {}
  }
  let debited = false;
  const debitedWindow = windowId(Date.now());
  try {
    debited = await shard.debit();
  } catch {
    return { error: "rate_limited" };
  }
  if (!debited) return { error: "rate_limited" };
  try {
    const grant = await sourceDo.tryAdmit(Date.now());
    if (!grant) {
      try {
        await shard.refund(debitedWindow);
      } catch {}
      return { error: "rate_limited" };
    }
    return { id: grant.id, source_name: name, expires_at: grant.expires_at };
  } catch {
    try {
      await shard.refund(debitedWindow);
    } catch {}
    return { error: "rate_limited" };
  }
}
