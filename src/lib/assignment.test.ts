import { describe, expect, it } from "vitest";
import { remainingCapacity, runAssignment, sortUnassigned } from "./assignment";
import type { Agent, OpsRequest, Skill } from "./types";

function agent(
  id: string,
  skills: Skill[],
  capacity: number,
  name = id,
): Agent {
  return { id, name, skills, capacity };
}

function request(
  id: string,
  overrides: Partial<OpsRequest> = {},
): OpsRequest {
  return {
    id,
    title: id,
    priority: 2,
    skill: "api",
    effortPoints: 1,
    createdAt: "2026-11-10T09:00:00.000Z",
    assignedAgentId: null,
    unassignedReason: null,
    ...overrides,
  };
}

describe("sortUnassigned", () => {
  it("orders by priority, then createdAt, then id, and skips assigned work", () => {
    const ordered = sortUnassigned([
      request("R3", {
        priority: 1,
        createdAt: "2026-11-10T09:20:00.000Z",
      }),
      request("R1", {
        priority: 2,
        createdAt: "2026-11-10T08:00:00.000Z",
      }),
      request("R2", {
        priority: 1,
        createdAt: "2026-11-10T09:10:00.000Z",
      }),
      request("R0", {
        priority: 1,
        assignedAgentId: "A1",
      }),
      request("R4", {
        priority: 1,
        createdAt: "2026-11-10T09:10:00.000Z",
      }),
    ]).map((item) => item.id);

    expect(ordered).toEqual(["R2", "R4", "R3", "R1"]);
  });
});

describe("runAssignment", () => {
  it("records no_matching_skill when no agent has the required skill", () => {
    const result = runAssignment(
      [agent("A1", ["api"], 5)],
      [request("R1", { skill: "security", effortPoints: 1, priority: 1 })],
    );

    expect(result.assignedCount).toBe(0);
    expect(result.unassignedIds).toEqual(["R1"]);
    expect(result.requests[0]?.unassignedReason).toBe("no_matching_skill");
    expect(result.requests[0]?.assignedAgentId).toBeNull();
  });

  it("records no_capacity when the skill exists but remaining capacity is too low", () => {
    const result = runAssignment(
      [agent("A1", ["api"], 2)],
      [request("R1", { skill: "api", effortPoints: 3, priority: 1 })],
    );

    expect(result.assignedCount).toBe(0);
    expect(result.unassignedIds).toEqual(["R1"]);
    expect(result.requests[0]?.unassignedReason).toBe("no_capacity");
  });

  it("chooses the eligible agent with the most remaining capacity after assignment", () => {
    const result = runAssignment(
      [agent("A1", ["api"], 4), agent("A2", ["api"], 5)],
      [request("R1", { skill: "api", effortPoints: 3, priority: 1 })],
    );

    expect(result.requests[0]?.assignedAgentId).toBe("A2");
    expect(remainingCapacity(agent("A2", ["api"], 5), result.requests)).toBe(2);
  });

  it("breaks remaining-capacity ties by the lowest agent id", () => {
    const result = runAssignment(
      [agent("A2", ["api"], 4), agent("A1", ["api"], 4)],
      [request("R1", { skill: "api", effortPoints: 2, priority: 1 })],
    );

    expect(result.assignedCount).toBe(1);
    expect(result.requests[0]?.assignedAgentId).toBe("A1");
  });

  it("never changes an existing assignment on a later run", () => {
    const agents = [agent("A1", ["api"], 5), agent("A2", ["api"], 5)];
    const alreadyAssigned = [
      request("R1", {
        skill: "api",
        effortPoints: 2,
        assignedAgentId: "A2",
      }),
      request("R2", { skill: "api", effortPoints: 2, priority: 1 }),
    ];

    const first = runAssignment(agents, alreadyAssigned);
    expect(first.requests.find((item) => item.id === "R1")?.assignedAgentId).toBe("A2");
    expect(first.requests.find((item) => item.id === "R2")?.assignedAgentId).toBe("A1");

    const second = runAssignment(agents, first.requests);
    expect(second.assignedCount).toBe(0);
    expect(second.requests).toEqual(first.requests);
  });

  it("is idempotent when run twice with no new requests", () => {
    const agents = [
      agent("A1", ["api", "ui"], 4, "Anika"),
      agent("A2", ["api", "data"], 5, "Dev"),
      agent("A3", ["ui", "data"], 3, "Mira"),
    ];
    const seed = [
      request("R101", {
        title: "Production API timeout",
        priority: 1,
        createdAt: "2026-11-10T09:00:00.000Z",
        skill: "api",
        effortPoints: 3,
      }),
      request("R102", {
        title: "Dashboard layout broken",
        priority: 2,
        createdAt: "2026-11-10T09:10:00.000Z",
        skill: "ui",
        effortPoints: 2,
      }),
      request("R103", {
        title: "Daily export failing",
        priority: 1,
        createdAt: "2026-11-10T09:20:00.000Z",
        skill: "data",
        effortPoints: 2,
      }),
      request("R105", {
        title: "Security review request",
        priority: 1,
        createdAt: "2026-11-10T09:40:00.000Z",
        skill: "security",
        effortPoints: 1,
      }),
    ];

    const first = runAssignment(agents, seed);
    const second = runAssignment(agents, first.requests);

    expect(second.assignedCount).toBe(0);
    expect(second.requests).toEqual(first.requests);
    expect(second.unassignedIds).toEqual(first.unassignedIds);
  });

  it("assigns the supplied seed according to the documented rules", () => {
    const agents = [
      agent("A1", ["api", "ui"], 4, "Anika"),
      agent("A2", ["api", "data"], 5, "Dev"),
      agent("A3", ["ui", "data"], 3, "Mira"),
    ];
    const seed = [
      request("R101", {
        priority: 1,
        createdAt: "2026-11-10T09:00:00.000Z",
        skill: "api",
        effortPoints: 3,
      }),
      request("R102", {
        priority: 2,
        createdAt: "2026-11-10T09:10:00.000Z",
        skill: "ui",
        effortPoints: 2,
      }),
      request("R103", {
        priority: 1,
        createdAt: "2026-11-10T09:20:00.000Z",
        skill: "data",
        effortPoints: 2,
      }),
      request("R104", {
        priority: 3,
        createdAt: "2026-11-10T09:30:00.000Z",
        skill: "api",
        effortPoints: 1,
      }),
      request("R105", {
        priority: 1,
        createdAt: "2026-11-10T09:40:00.000Z",
        skill: "security",
        effortPoints: 1,
      }),
      request("R106", {
        priority: 2,
        createdAt: "2026-11-10T09:50:00.000Z",
        skill: "api",
        effortPoints: 3,
      }),
      request("R107", {
        priority: 2,
        createdAt: "2026-11-10T10:00:00.000Z",
        skill: "ui",
        effortPoints: 2,
      }),
      request("R108", {
        priority: 2,
        createdAt: "2026-11-10T10:10:00.000Z",
        skill: "data",
        effortPoints: 3,
      }),
      request("R109", {
        priority: 3,
        createdAt: "2026-11-10T10:20:00.000Z",
        skill: "data",
        effortPoints: 1,
      }),
    ];

    const result = runAssignment(agents, seed);
    const assigned = Object.fromEntries(
      result.requests.map((item) => [item.id, item.assignedAgentId]),
    );
    const reasons = Object.fromEntries(
      result.requests.map((item) => [item.id, item.unassignedReason]),
    );

    expect(assigned).toEqual({
      R101: "A2",
      R102: "A1",
      R103: "A3",
      R104: "A2",
      R105: null,
      R106: null,
      R107: "A1",
      R108: null,
      R109: "A2",
    });
    expect(reasons.R105).toBe("no_matching_skill");
    expect(reasons.R106).toBe("no_capacity");
    expect(reasons.R108).toBe("no_capacity");
    expect(result.assignedCount).toBe(6);
    expect(result.unassignedIds).toEqual(["R105", "R106", "R108"]);
  });
});
