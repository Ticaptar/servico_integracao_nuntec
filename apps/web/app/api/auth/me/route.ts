import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  return NextResponse.json({ username: session.username, role: session.role });
}
