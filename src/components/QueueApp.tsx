"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AgentView, Priority, RequestView, Skill } from "@/lib/types";

type PriorityFilter = "all" | "1" | "2" | "3";
type AssignmentFilter = "all" | "assigned" | "unassigned";

interface QueueState {
  agents: AgentView[];
  requests: RequestView[];
}

interface AssignmentSummary {
  assignedCount: number;
  unassigned: Array<{ id: string; reason: string | null }>;
}

interface FieldErrors {
  title?: string;
  priority?: string;
  skill?: string;
  effortPoints?: string;
  body?: string;
}

const SKILL_OPTIONS: Skill[] = ["api", "ui", "data", "security"];
const PRIORITY_LABEL: Record<Priority, string> = {
  1: "P1 Highest",
  2: "P2 Medium",
  3: "P3 Lowest",
};

const REASON_LABEL: Record<string, string> = {
  no_matching_skill: "No matching skill",
  no_capacity: "No capacity",
};

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export function QueueApp() {
  const [agents, setAgents] = useState<AgentView[]>([]);
  const [requests, setRequests] = useState<RequestView[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [creating, setCreating] = useState(false);
  const [banner, setBanner] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>("all");
  const [assignmentFilter, setAssignmentFilter] = useState<AssignmentFilter>("all");
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>(2);
  const [skill, setSkill] = useState<Skill>("api");
  const [effortPoints, setEffortPoints] = useState(2);
  const [formErrors, setFormErrors] = useState<FieldErrors>({});

  const applyQueue = useCallback((queue: QueueState) => {
    setAgents(queue.agents);
    setRequests(queue.requests);
  }, []);

  const loadQueue = useCallback(async () => {
    setLoadError(null);
    const [agentsRes, requestsRes] = await Promise.all([
      fetch("/api/agents", { cache: "no-store" }),
      fetch("/api/requests", { cache: "no-store" }),
    ]);

    if (!agentsRes.ok || !requestsRes.ok) {
      throw new Error("Could not load the queue.");
    }

    const agentsBody = (await agentsRes.json()) as { agents: AgentView[] };
    const requestsBody = (await requestsRes.json()) as { requests: RequestView[] };
    applyQueue({ agents: agentsBody.agents, requests: requestsBody.requests });
  }, [applyQueue]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadQueue();
      } catch (error) {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "Could not load the queue.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadQueue]);

  const filteredRequests = useMemo(() => {
    return requests.filter((request) => {
      if (priorityFilter !== "all" && String(request.priority) !== priorityFilter) {
        return false;
      }
      if (assignmentFilter === "assigned" && !request.assignedAgentId) {
        return false;
      }
      if (assignmentFilter === "unassigned" && request.assignedAgentId) {
        return false;
      }
      return true;
    });
  }, [assignmentFilter, priorityFilter, requests]);

  const assignedCount = requests.filter((request) => request.assignedAgentId).length;
  const unassignedCount = requests.length - assignedCount;

  async function handleAssign() {
    setAssigning(true);
    setBanner(null);
    try {
      const response = await fetch("/api/assignments", { method: "POST" });
      const body = (await readJson(response)) as
        | (QueueState & AssignmentSummary)
        | { error?: string }
        | null;

      if (!response.ok || !body || !("assignedCount" in body)) {
        throw new Error(
          body && "error" in body && body.error ? body.error : "Assignment failed.",
        );
      }

      applyQueue({ agents: body.agents, requests: body.requests });
      const leftover = body.unassigned
        .map((item) => `${item.id} (${REASON_LABEL[item.reason ?? ""] ?? "unassigned"})`)
        .join(", ");
      setBanner({
        kind: "success",
        text:
          body.assignedCount === 0
            ? `No new assignments. ${body.unassigned.length} remain unassigned${leftover ? `: ${leftover}` : "."}`
            : `Assigned ${body.assignedCount} request${body.assignedCount === 1 ? "" : "s"}. ${body.unassigned.length} remain unassigned${leftover ? `: ${leftover}` : "."}`,
      });
    } catch (error) {
      setBanner({
        kind: "error",
        text: error instanceof Error ? error.message : "Assignment failed.",
      });
    } finally {
      setAssigning(false);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setFormErrors({});
    setBanner(null);

    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, priority, skill, effortPoints }),
      });
      const body = (await readJson(response)) as
        | { request: RequestView }
        | { error?: string; fields?: FieldErrors }
        | null;

      if (!response.ok) {
        const fields = body && "fields" in body ? body.fields ?? {} : {};
        setFormErrors(fields);
        throw new Error(
          body && "error" in body && body.error ? body.error : "Could not create the request.",
        );
      }

      if (!body || !("request" in body)) {
        throw new Error("Could not create the request.");
      }

      setRequests((current) =>
        [...current, body.request].sort((left, right) => {
          if (left.priority !== right.priority) return left.priority - right.priority;
          if (left.createdAt !== right.createdAt) {
            return left.createdAt.localeCompare(right.createdAt);
          }
          return left.id.localeCompare(right.id);
        }),
      );
      setTitle("");
      setPriority(2);
      setSkill("api");
      setEffortPoints(2);
      setBanner({
        kind: "success",
        text: `Added ${body.request.id}. Run assignment to place it in the queue.`,
      });
    } catch (error) {
      setBanner({
        kind: "error",
        text: error instanceof Error ? error.message : "Could not create the request.",
      });
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="mx-auto min-h-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-muted">
            QuickOps / Engineering
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Ops Queue</h1>
          <p className="mt-1 max-w-xl text-sm text-muted">
            Triage incoming work, then run a deterministic assignment across agent
            capacity.
          </p>
        </div>
        <button
          type="button"
          onClick={handleAssign}
          disabled={assigning || loading}
          className="inline-flex h-11 items-center justify-center rounded-md bg-accent px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-60"
        >
          {assigning ? "Assigning…" : "Run assignment"}
        </button>
      </header>

      {banner ? (
        <div
          role="status"
          className={`mb-5 rounded-md border px-4 py-3 text-sm ${
            banner.kind === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-red-300 bg-red-50 text-red-950"
          }`}
        >
          {banner.text}
        </div>
      ) : null}

      {loadError ? (
        <div className="rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-950">
          {loadError}
        </div>
      ) : loading ? (
        <p className="text-sm text-muted">Loading queue…</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-3">
              {agents.map((agent) => {
                const used = agent.capacity - agent.remainingCapacity;
                const fill = agent.capacity === 0 ? 0 : (used / agent.capacity) * 100;
                return (
                  <article
                    key={agent.id}
                    className="rounded-lg border border-line bg-panel p-4 shadow-[0_1px_0_rgba(15,23,42,0.06)] backdrop-blur-sm"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <h2 className="text-base font-semibold">{agent.name}</h2>
                      <span className="font-mono text-xs text-muted">{agent.id}</span>
                    </div>
                    <p className="mt-1 font-mono text-xs uppercase tracking-wide text-muted">
                      {agent.skills.join(" · ")}
                    </p>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-ink"
                        style={{ width: `${fill}%` }}
                      />
                    </div>
                    <p className="mt-2 text-sm">
                      <span className="font-medium">{agent.remainingCapacity}</span>
                      <span className="text-muted"> / {agent.capacity} pts remaining</span>
                    </p>
                  </article>
                );
              })}
            </section>

            <section className="rounded-lg border border-line bg-panel p-4 backdrop-blur-sm">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Requests</h2>
                  <p className="text-sm text-muted">
                    {assignedCount} assigned · {unassignedCount} unassigned
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                    Priority
                    <select
                      value={priorityFilter}
                      onChange={(event) =>
                        setPriorityFilter(event.target.value as PriorityFilter)
                      }
                      className="h-10 min-w-36 rounded-md border border-line bg-white/80 px-3 text-sm text-ink"
                    >
                      <option value="all">All priorities</option>
                      <option value="1">P1 Highest</option>
                      <option value="2">P2 Medium</option>
                      <option value="3">P3 Lowest</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-medium text-muted">
                    Assignment
                    <select
                      value={assignmentFilter}
                      onChange={(event) =>
                        setAssignmentFilter(event.target.value as AssignmentFilter)
                      }
                      className="h-10 min-w-36 rounded-md border border-line bg-white/80 px-3 text-sm text-ink"
                    >
                      <option value="all">All requests</option>
                      <option value="assigned">Assigned</option>
                      <option value="unassigned">Unassigned</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="hidden md:block">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                      <th className="py-2 pr-3 font-medium">ID</th>
                      <th className="py-2 pr-3 font-medium">Request</th>
                      <th className="py-2 pr-3 font-medium">Priority</th>
                      <th className="py-2 pr-3 font-medium">Skill</th>
                      <th className="py-2 pr-3 font-medium">Effort</th>
                      <th className="py-2 font-medium">Assignment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRequests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-muted">
                          No requests match these filters.
                        </td>
                      </tr>
                    ) : (
                      filteredRequests.map((request) => (
                        <tr key={request.id} className="border-b border-line/80 align-top">
                          <td className="py-3 pr-3 font-mono text-xs">{request.id}</td>
                          <td className="py-3 pr-3">
                            <div className="font-medium">{request.title}</div>
                            <div className="font-mono text-[11px] text-muted">
                              {formatTimestamp(request.createdAt)}
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <PriorityChip priority={request.priority} />
                          </td>
                          <td className="py-3 pr-3 uppercase">{request.skill}</td>
                          <td className="py-3 pr-3">{request.effortPoints} pts</td>
                          <td className="py-3">
                            <AssignmentCell request={request} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {filteredRequests.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted">
                    No requests match these filters.
                  </p>
                ) : (
                  filteredRequests.map((request) => (
                    <article
                      key={request.id}
                      className="rounded-md border border-line bg-white/80 p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-mono text-[11px] text-muted">{request.id}</p>
                          <h3 className="mt-1 font-medium">{request.title}</h3>
                        </div>
                        <PriorityChip priority={request.priority} />
                      </div>
                      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                        <div>
                          <dt className="text-xs text-muted">Skill</dt>
                          <dd className="uppercase">{request.skill}</dd>
                        </div>
                        <div>
                          <dt className="text-xs text-muted">Effort</dt>
                          <dd>{request.effortPoints} pts</dd>
                        </div>
                        <div className="col-span-2">
                          <dt className="text-xs text-muted">Assignment</dt>
                          <dd className="mt-1">
                            <AssignmentCell request={request} />
                          </dd>
                        </div>
                      </dl>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>

          <aside className="h-fit rounded-lg border border-line bg-panel p-4 backdrop-blur-sm">
            <h2 className="text-lg font-semibold">Add request</h2>
            <p className="mt-1 text-sm text-muted">
              New work stays unassigned until you run assignment.
            </p>
            <form className="mt-4 space-y-3" onSubmit={handleCreate} noValidate>
              <Field
                label="Title"
                error={formErrors.title}
                htmlFor="request-title"
              >
                <input
                  id="request-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  minLength={3}
                  maxLength={120}
                  required
                  className="h-10 w-full rounded-md border border-line bg-white/80 px-3 text-sm"
                  placeholder="Short description of the work"
                />
              </Field>
              <Field
                label="Priority"
                error={formErrors.priority}
                htmlFor="request-priority"
              >
                <select
                  id="request-priority"
                  value={priority}
                  onChange={(event) =>
                    setPriority(Number(event.target.value) as Priority)
                  }
                  className="h-10 w-full rounded-md border border-line bg-white/80 px-3 text-sm"
                >
                  <option value={1}>1 — Highest</option>
                  <option value={2}>2 — Medium</option>
                  <option value={3}>3 — Lowest</option>
                </select>
              </Field>
              <Field label="Skill" error={formErrors.skill} htmlFor="request-skill">
                <select
                  id="request-skill"
                  value={skill}
                  onChange={(event) => setSkill(event.target.value as Skill)}
                  className="h-10 w-full rounded-md border border-line bg-white/80 px-3 text-sm"
                >
                  {SKILL_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="Effort points"
                error={formErrors.effortPoints}
                htmlFor="request-effort"
              >
                <select
                  id="request-effort"
                  value={effortPoints}
                  onChange={(event) => setEffortPoints(Number(event.target.value))}
                  className="h-10 w-full rounded-md border border-line bg-white/80 px-3 text-sm"
                >
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </Field>
              {formErrors.body ? (
                <p className="text-sm text-red-700">{formErrors.body}</p>
              ) : null}
              <button
                type="submit"
                disabled={creating}
                className="h-11 w-full rounded-md border border-ink bg-ink text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {creating ? "Adding…" : "Add request"}
              </button>
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}

function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className="block text-sm font-medium">
      {label}
      <div className="mt-1">{children}</div>
      {error ? <p className="mt-1 text-xs font-normal text-red-700">{error}</p> : null}
    </label>
  );
}

function PriorityChip({ priority }: { priority: Priority }) {
  const tones: Record<Priority, string> = {
    1: "bg-red-100 text-red-800",
    2: "bg-amber-100 text-amber-900",
    3: "bg-slate-200/80 text-slate-800",
  };
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${tones[priority]}`}>
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

function AssignmentCell({ request }: { request: RequestView }) {
  if (request.assignedAgentId) {
    return (
      <span>
        {request.assignedAgentName}{" "}
        <span className="font-mono text-xs text-muted">({request.assignedAgentId})</span>
      </span>
    );
  }

  if (request.unassignedReason) {
    return (
      <span className="inline-flex rounded-full bg-orange-100 px-2 py-0.5 text-xs font-medium text-orange-950">
        {REASON_LABEL[request.unassignedReason] ?? request.unassignedReason}
      </span>
    );
  }

  return <span className="text-muted">Unassigned</span>;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
}
