import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { remainingCapacity } from "./assignment";
import type {
  Agent,
  AgentView,
  CreateRequestInput,
  OpsRequest,
  Priority,
  RequestView,
  Skill,
  UnassignedReason,
} from "./types";

interface SeedFile {
  agents: Agent[];
  requests: Array<{
    id: string;
    title: string;
    priority: Priority;
    createdAt: string;
    skill: Skill;
    effortPoints: number;
  }>;
}

interface AgentRow {
  id: string;
  name: string;
  skills: string;
  capacity: number;
}

interface RequestRow {
  id: string;
  title: string;
  priority: number;
  skill: string;
  effort_points: number;
  created_at: string;
  assigned_agent_id: string | null;
  unassigned_reason: string | null;
}

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "quickops.db");
const SEED_PATH = path.join(process.cwd(), "seed.json");

const globalStore = globalThis as unknown as {
  quickopsDb?: DatabaseSync;
};

function openDatabase(): DatabaseSync {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      skills TEXT NOT NULL,
      capacity INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS requests (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      priority INTEGER NOT NULL,
      skill TEXT NOT NULL,
      effort_points INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      assigned_agent_id TEXT,
      unassigned_reason TEXT,
      FOREIGN KEY (assigned_agent_id) REFERENCES agents(id)
    );
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  seedIfNeeded(db);
  return db;
}

function seedIfNeeded(db: DatabaseSync): void {
  const seeded = db.prepare("SELECT value FROM meta WHERE key = 'seeded'").get() as
    | { value: string }
    | undefined;
  if (seeded?.value === "1") {
    return;
  }

  const seed = JSON.parse(fs.readFileSync(SEED_PATH, "utf8")) as SeedFile;
  db.exec("BEGIN");
  try {
    const insertAgent = db.prepare(
      "INSERT INTO agents (id, name, skills, capacity) VALUES (?, ?, ?, ?)",
    );
    for (const agent of seed.agents) {
      insertAgent.run(agent.id, agent.name, JSON.stringify(agent.skills), agent.capacity);
    }

    const insertRequest = db.prepare(
      `INSERT INTO requests
        (id, title, priority, skill, effort_points, created_at, assigned_agent_id, unassigned_reason)
       VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)`,
    );
    for (const request of seed.requests) {
      insertRequest.run(
        request.id,
        request.title,
        request.priority,
        request.skill,
        request.effortPoints,
        request.createdAt,
      );
    }

    db.prepare("INSERT INTO meta (key, value) VALUES ('seeded', '1')").run();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getDb(): DatabaseSync {
  if (!globalStore.quickopsDb) {
    globalStore.quickopsDb = openDatabase();
  }
  return globalStore.quickopsDb;
}

function mapAgent(row: AgentRow): Agent {
  return {
    id: row.id,
    name: row.name,
    skills: JSON.parse(row.skills) as Skill[],
    capacity: row.capacity,
  };
}

function mapRequest(row: RequestRow): OpsRequest {
  return {
    id: row.id,
    title: row.title,
    priority: row.priority as Priority,
    skill: row.skill as Skill,
    effortPoints: row.effort_points,
    createdAt: row.created_at,
    assignedAgentId: row.assigned_agent_id,
    unassignedReason: row.unassigned_reason as UnassignedReason | null,
  };
}

export function listAgents(): Agent[] {
  const rows = getDb()
    .prepare("SELECT * FROM agents ORDER BY id")
    .all() as unknown as AgentRow[];
  return rows.map(mapAgent);
}

export function listRequests(): OpsRequest[] {
  const rows = getDb()
    .prepare("SELECT * FROM requests ORDER BY priority ASC, created_at ASC, id ASC")
    .all() as unknown as RequestRow[];
  return rows.map(mapRequest);
}

export function toAgentViews(agents: Agent[], requests: OpsRequest[]): AgentView[] {
  return agents.map((agent) => ({
    ...agent,
    remainingCapacity: remainingCapacity(agent, requests),
    assignedRequestIds: requests
      .filter((request) => request.assignedAgentId === agent.id)
      .map((request) => request.id),
  }));
}

export function toRequestViews(agents: Agent[], requests: OpsRequest[]): RequestView[] {
  const names = new Map(agents.map((agent) => [agent.id, agent.name]));
  return requests.map((request) => ({
    ...request,
    assignedAgentName: request.assignedAgentId
      ? (names.get(request.assignedAgentId) ?? request.assignedAgentId)
      : null,
  }));
}

export function nextRequestId(requests: OpsRequest[]): string {
  let max = 100;
  for (const request of requests) {
    const match = /^R(\d+)$/.exec(request.id);
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `R${max + 1}`;
}

export function createRequest(input: CreateRequestInput): OpsRequest {
  const db = getDb();
  const request: OpsRequest = {
    id: nextRequestId(listRequests()),
    title: input.title,
    priority: input.priority,
    skill: input.skill,
    effortPoints: input.effortPoints,
    createdAt: new Date().toISOString(),
    assignedAgentId: null,
    unassignedReason: null,
  };

  db.prepare(
    `INSERT INTO requests
      (id, title, priority, skill, effort_points, created_at, assigned_agent_id, unassigned_reason)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL)`,
  ).run(
    request.id,
    request.title,
    request.priority,
    request.skill,
    request.effortPoints,
    request.createdAt,
  );

  return request;
}

export function persistAssignments(requests: OpsRequest[]): void {
  const db = getDb();
  const update = db.prepare(
    "UPDATE requests SET assigned_agent_id = ?, unassigned_reason = ? WHERE id = ?",
  );
  db.exec("BEGIN");
  try {
    for (const request of requests) {
      update.run(request.assignedAgentId, request.unassignedReason, request.id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
