import { desc, eq, gte, and, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  GameMaster,
  InsertGameMaster,
  InsertPlayerMaster,
  InsertPlayerProviderIdentity,
  InsertScoutingNote,
  InsertTeamMaster,
  InsertUptimeMonitorCheck,
  InsertUser,
  InsertVenueMaster,
  PlayerMaster,
  gameMaster,
  playerMaster,
  playerProviderIdentities,
  ScoutingNote,
  scoutingNotes,
  sourceImports,
  teamMaster,
  UptimeMonitorCheck,
  uptimeMonitorChecks,
  uptimeMonitorSchedules,
  users,
  venueMaster,
} from "../drizzle/schema.js";
import { ENV } from "./_core/env.js";

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db
    .select()
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);

  return result.length > 0 ? result[0] : undefined;
}

/** Source-backed operational records only; no stat or projection values are stored here. */
export async function upsertPlayerMaster(record: InsertPlayerMaster): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for player master persistence");
  await db.insert(playerMaster).values(record).onDuplicateKeyUpdate({
    set: {
      displayName: record.displayName,
      firstName: record.firstName,
      lastName: record.lastName,
      birthDate: record.birthDate,
      bats: record.bats,
      throws: record.throws,
      primaryPosition: record.primaryPosition,
      currentTeamMlbId: record.currentTeamMlbId,
      active: record.active,
      source: record.source,
      sourceUpdatedAt: record.sourceUpdatedAt,
      updatedAt: new Date(),
    },
  });
}

export async function getPlayerMasterByMlbId(mlbId: string): Promise<PlayerMaster | undefined> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for player master queries");
  const rows = await db.select().from(playerMaster).where(eq(playerMaster.mlbId, mlbId)).limit(1);
  return rows[0];
}

export async function upsertPlayerProviderIdentity(record: InsertPlayerProviderIdentity): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for provider identity persistence");
  await db.insert(playerProviderIdentities).values(record).onDuplicateKeyUpdate({
    set: {
      source: record.source,
      sourceVersion: record.sourceVersion,
      matchMethod: record.matchMethod,
      confidence: record.confidence,
      sourceUpdatedAt: record.sourceUpdatedAt,
      lastVerifiedAt: record.lastVerifiedAt || new Date(),
      retiredAt: record.retiredAt,
      updatedAt: new Date(),
    },
  });
}

export async function upsertTeamMaster(record: InsertTeamMaster): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for team master persistence");
  await db.insert(teamMaster).values(record).onDuplicateKeyUpdate({
    set: {
      franchiseMlbId: record.franchiseMlbId,
      name: record.name,
      abbreviation: record.abbreviation,
      league: record.league,
      division: record.division,
      venueMlbId: record.venueMlbId,
      active: record.active,
      source: record.source,
      sourceUpdatedAt: record.sourceUpdatedAt,
      updatedAt: new Date(),
    },
  });
}

export async function upsertVenueMaster(record: InsertVenueMaster): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for venue master persistence");
  await db.insert(venueMaster).values(record).onDuplicateKeyUpdate({
    set: {
      name: record.name,
      city: record.city,
      state: record.state,
      timezone: record.timezone,
      capacity: record.capacity,
      source: record.source,
      sourceUpdatedAt: record.sourceUpdatedAt,
      updatedAt: new Date(),
    },
  });
}

export async function upsertGameMaster(record: InsertGameMaster): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for game master persistence");
  await db.insert(gameMaster).values(record).onDuplicateKeyUpdate({
    set: {
      season: record.season,
      scheduledAt: record.scheduledAt,
      homeTeamMlbId: record.homeTeamMlbId,
      awayTeamMlbId: record.awayTeamMlbId,
      venueMlbId: record.venueMlbId,
      status: record.status,
      source: record.source,
      sourceUpdatedAt: record.sourceUpdatedAt,
      updatedAt: new Date(),
    },
  });
}

export async function recordSourceImport(input: {
  source: string;
  sourceVersion: string;
  sourceUrl: string;
  checksum?: string | null;
  rowCount: number;
}): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for source-import persistence");
  await db.insert(sourceImports).values(input).onDuplicateKeyUpdate({
    set: {
      sourceUrl: input.sourceUrl,
      checksum: input.checksum,
      rowCount: input.rowCount,
      importedAt: new Date(),
    },
  });
}

export async function recordUptimeMonitorCheck(
  check: InsertUptimeMonitorCheck
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for uptime-monitor persistence");
  await db.insert(uptimeMonitorChecks).values(check).onDuplicateKeyUpdate({
    set: {
      statusCode: check.statusCode,
      latencyMs: check.latencyMs,
      passed: check.passed,
      checkedAt: check.checkedAt,
    },
  });
}

export async function listUptimeMonitorChecksSince(
  since: Date
): Promise<UptimeMonitorCheck[]> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for uptime-monitor queries");
  return db
    .select()
    .from(uptimeMonitorChecks)
    .where(gte(uptimeMonitorChecks.checkedAt, since))
    .orderBy(desc(uptimeMonitorChecks.checkedAt));
}

export async function getUptimeMonitorScheduleByTaskUid(taskUid: string) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for uptime-monitor schedule lookup");
  const rows = await db
    .select()
    .from(uptimeMonitorSchedules)
    .where(eq(uptimeMonitorSchedules.scheduleCronTaskUid, taskUid))
    .limit(1);
  return rows[0];
}

export async function getUserNotes(userId: number): Promise<ScoutingNote[]> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for scouting notes");
  return db
    .select()
    .from(scoutingNotes)
    .where(eq(scoutingNotes.userId, userId))
    .orderBy(desc(scoutingNotes.updatedAt));
}

export async function syncUserNotes(
  userId: number,
  localNotes: Omit<InsertScoutingNote, "userId">[]
): Promise<ScoutingNote[]> {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable for scouting notes sync");

  if (localNotes.length > 0) {
    for (const note of localNotes) {
      // Ensure userId matches
      const noteToUpsert = { ...note, userId };
      
      await db.insert(scoutingNotes)
        .values(noteToUpsert)
        .onDuplicateKeyUpdate({
          set: {
            type: note.type,
            player: note.player,
            team: note.team,
            pos: note.pos,
            pinned: note.pinned,
            text: note.text,
            summary: note.summary,
            isPitcher: note.isPitcher,
            grades: note.grades,
            fv: note.fv,
            risk: note.risk,
            eta: note.eta,
            updatedAt: note.updatedAt || new Date(),
            deletedAt: note.deletedAt,
          }
        });
    }
  }

  return db
    .select()
    .from(scoutingNotes)
    .where(eq(scoutingNotes.userId, userId))
    .orderBy(desc(scoutingNotes.updatedAt));
}
