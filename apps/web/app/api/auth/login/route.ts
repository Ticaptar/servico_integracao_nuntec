import { NextResponse } from "next/server";
import { setSessionCookie } from "@/lib/auth/session";
import { authenticateUsuario } from "@/lib/repositories/usuarios-repo";

export const runtime = "nodejs";

const DEFAULT_FALLBACK_USER = "admin";
const DEFAULT_FALLBACK_PASS = "Admin@123";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { username?: string; password?: string } | null;

  if (!body?.username || !body.password) {
    return NextResponse.json({ error: "Credenciais invalidas." }, { status: 400 });
  }

  try {
    const user = await authenticateUsuario(body.username.trim(), body.password);
    if (user) {
      await setSessionCookie(user.username, user.role);
      return NextResponse.json({ ok: true, username: user.username, nome: user.nome, role: user.role });
    }
  } catch {
    // fallback below
  }

  const expectedUser = process.env.APP_LOGIN_USER ?? DEFAULT_FALLBACK_USER;
  const expectedPass = process.env.APP_LOGIN_PASS ?? DEFAULT_FALLBACK_PASS;

  if (body.username !== expectedUser || body.password !== expectedPass) {
    return NextResponse.json({ error: "Usuario ou senha invalidos." }, { status: 401 });
  }

  await setSessionCookie(expectedUser, "admin");
  return NextResponse.json({ ok: true, username: expectedUser, role: "admin" });
}
