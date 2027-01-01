import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { providerRequestLeases } from "../drizzle/schema.js";
import { getDb } from "./db.js";

export type ProviderLeaseOptions = {
  provider: string;
  scope: string;
  leaseMs?: number;
};

export type ProviderLease = {
  acquired: boolean;
  coordinated: boolean;
  reason: "acquired" | "lease-held" | "database-unavailable";
  release: () => Promise<void>;
};

export function providerLeaseKey(provider: string, scope: string) {
  return `${String(provider).trim().toLowerCase()}:${String(scope).trim().toLowerCase()}`.slice(0, 256);
}

export async function acquireProviderLease({ provider, scope, leaseMs = 15 * 60_000 }: ProviderLeaseOptions): Promise<ProviderLease> {
  const db = await getDb();
  if (!db) {
    return {
      acquired: true,
      coordinated: false,
      reason: "database-unavailable",
      release: async () => undefined,
    };
  }

  const leaseKey = providerLeaseKey(provider, scope);
  const ownerToken = randomUUID();
  const leaseUntil = new Date(Date.now() + Math.max(1_000, leaseMs));
  try {
    await db.execute(sql`
    INSERT INTO provider_request_leases (lease_key, provider, scope, owner_token, lease_until, created_at, updated_at)
    VALUES (${leaseKey}, ${provider}, ${scope}, ${ownerToken}, ${leaseUntil}, UTC_TIMESTAMP(), UTC_TIMESTAMP())
    ON DUPLICATE KEY UPDATE
      owner_token = IF(lease_until <= UTC_TIMESTAMP(), VALUES(owner_token), owner_token),
      lease_until = IF(lease_until <= UTC_TIMESTAMP(), VALUES(lease_until), lease_until),
      updated_at = IF(lease_until <= UTC_TIMESTAMP(), UTC_TIMESTAMP(), updated_at)
  `);
    const rows = await db
      .select({ ownerToken: providerRequestLeases.ownerToken })
      .from(providerRequestLeases)
      .where(eq(providerRequestLeases.leaseKey, leaseKey))
      .limit(1);
    if (rows[0]?.ownerToken !== ownerToken) {
      return {
        acquired: false,
        coordinated: true,
        reason: "lease-held",
        release: async () => undefined,
      };
    }
  } catch (error) {
    console.warn("[provider-coordination] Lease unavailable; retaining in-process safeguards:", error instanceof Error ? error.message : String(error));
    return {
      acquired: true,
      coordinated: false,
      reason: "database-unavailable",
      release: async () => undefined,
    };
  }

  return {
    acquired: true,
    coordinated: true,
    reason: "acquired",
    release: async () => {
      try {
        await db
          .delete(providerRequestLeases)
          .where(and(eq(providerRequestLeases.leaseKey, leaseKey), eq(providerRequestLeases.ownerToken, ownerToken)));
      } catch (error) {
        console.warn("[provider-coordination] Lease release failed; it will expire naturally:", error instanceof Error ? error.message : String(error));
      }
    },
  };
}

export async function runWithProviderLease<T>(
  options: ProviderLeaseOptions,
  work: () => Promise<T>,
  acquire = acquireProviderLease
): Promise<{ executed: boolean; coordination: ProviderLease["reason"]; value?: T }> {
  const lease = await acquire(options);
  if (!lease.acquired) return { executed: false, coordination: lease.reason };
  try {
    return { executed: true, coordination: lease.reason, value: await work() };
  } finally {
    await lease.release();
  }
}
