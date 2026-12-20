import { NextResponse } from "next/server";
import { runAssignment } from "@/lib/assignment";
import {
  listAgents,
  listRequests,
  persistAssignments,
  toAgentViews,
  toRequestViews,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const agents = listAgents();
  const requests = listRequests();
  const result = runAssignment(agents, requests);
  persistAssignments(result.requests);

  const updatedRequests = listRequests();
  const unassigned = toRequestViews(agents, updatedRequests)
    .filter((request) => request.assignedAgentId === null)
    .map((request) => ({
      id: request.id,
      reason: request.unassignedReason,
    }));

  return NextResponse.json({
    assignedCount: result.assignedCount,
    unassignedIds: result.unassignedIds,
    unassigned,
    agents: toAgentViews(agents, updatedRequests),
    requests: toRequestViews(agents, updatedRequests),
  });
}
