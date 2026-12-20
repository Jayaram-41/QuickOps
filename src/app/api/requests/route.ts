import { NextResponse } from "next/server";
import {
  createRequest,
  listAgents,
  listRequests,
  toRequestViews,
} from "@/lib/db";
import { validateCreateRequest } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const agents = listAgents();
  const requests = listRequests();
  return NextResponse.json({ requests: toRequestViews(agents, requests) });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: "Malformed JSON.",
        fields: { body: "Request body must be valid JSON." },
      },
      { status: 400 },
    );
  }

  const result = validateCreateRequest(body);
  if (!result.ok) {
    return NextResponse.json(result.failure, { status: 400 });
  }

  const created = createRequest(result.data);
  const agents = listAgents();
  return NextResponse.json(
    { request: toRequestViews(agents, [created])[0] },
    { status: 201 },
  );
}
