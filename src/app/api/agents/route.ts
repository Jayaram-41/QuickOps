import { NextResponse } from "next/server";
import { listAgents, listRequests, toAgentViews } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const agents = listAgents();
  const requests = listRequests();
  return NextResponse.json({ agents: toAgentViews(agents, requests) });
}
