import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";

export async function requireApiAuth(): Promise<NextResponse | null> {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }
  return null;
}

export async function requireApiAdmin(): Promise<NextResponse | null> {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }
  return null;
}
