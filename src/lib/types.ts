export const SKILLS = ["api", "ui", "data", "security"] as const;
export type Skill = (typeof SKILLS)[number];

export const PRIORITIES = [1, 2, 3] as const;
export type Priority = (typeof PRIORITIES)[number];

export const UNASSIGNED_REASONS = [
  "no_matching_skill",
  "no_capacity",
] as const;
export type UnassignedReason = (typeof UNASSIGNED_REASONS)[number];

export interface Agent {
  id: string;
  name: string;
  skills: Skill[];
  capacity: number;
}

export interface AgentView extends Agent {
  remainingCapacity: number;
  assignedRequestIds: string[];
}

export interface OpsRequest {
  id: string;
  title: string;
  priority: Priority;
  skill: Skill;
  effortPoints: number;
  createdAt: string;
  assignedAgentId: string | null;
  unassignedReason: UnassignedReason | null;
}

export interface RequestView extends OpsRequest {
  assignedAgentName: string | null;
}

export interface CreateRequestInput {
  title: string;
  priority: Priority;
  skill: Skill;
  effortPoints: number;
}

export interface AssignmentResult {
  requests: OpsRequest[];
  assignedCount: number;
  unassignedIds: string[];
}
