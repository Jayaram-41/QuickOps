import type {
  Agent,
  AssignmentResult,
  OpsRequest,
  Skill,
} from "./types";

export function remainingCapacity(agent: Agent, requests: OpsRequest[]): number {
  const used = requests
    .filter((request) => request.assignedAgentId === agent.id)
    .reduce((sum, request) => sum + request.effortPoints, 0);
  return agent.capacity - used;
}

export function sortUnassigned(requests: OpsRequest[]): OpsRequest[] {
  return requests
    .filter((request) => request.assignedAgentId === null)
    .sort((left, right) => {
      if (left.priority !== right.priority) {
        return left.priority - right.priority;
      }
      if (left.createdAt !== right.createdAt) {
        return left.createdAt.localeCompare(right.createdAt);
      }
      return left.id.localeCompare(right.id);
    });
}

function agentHasSkill(agent: Agent, skill: Skill): boolean {
  return agent.skills.includes(skill);
}

function pickEligibleAgent(
  agents: Agent[],
  requests: OpsRequest[],
  effortPoints: number,
): Agent | null {
  const ranked = agents
    .map((agent) => {
      const remaining = remainingCapacity(agent, requests);
      const after = remaining - effortPoints;
      return { agent, after };
    })
    .filter((candidate) => candidate.after >= 0)
    .sort((left, right) => {
      if (left.after !== right.after) {
        return right.after - left.after;
      }
      return left.agent.id.localeCompare(right.agent.id);
    });

  return ranked[0]?.agent ?? null;
}

export function runAssignment(
  agents: Agent[],
  requests: OpsRequest[],
): AssignmentResult {
  const next = requests.map((request) => ({ ...request }));
  let assignedCount = 0;

  for (const request of sortUnassigned(next)) {
    const current = next.find((item) => item.id === request.id);
    if (!current || current.assignedAgentId !== null) {
      continue;
    }

    const skillHolders = agents.filter((agent) =>
      agentHasSkill(agent, current.skill),
    );

    if (skillHolders.length === 0) {
      current.unassignedReason = "no_matching_skill";
      continue;
    }

    const chosen = pickEligibleAgent(skillHolders, next, current.effortPoints);
    if (!chosen) {
      current.unassignedReason = "no_capacity";
      continue;
    }

    current.assignedAgentId = chosen.id;
    current.unassignedReason = null;
    assignedCount += 1;
  }

  const unassignedIds = next
    .filter((request) => request.assignedAgentId === null)
    .map((request) => request.id);

  return { requests: next, assignedCount, unassignedIds };
}
