import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth/guards";
import { resetUsuarioPassword } from "@/lib/repositories/usuarios-repo";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const unauthorized = await requireApiAdmin();
  if (unauthorized) {
    return unauthorized;
  }

  const { id } = await context.params;
  const userId = Number.parseInt(id, 10);
  if (Number.isNaN(userId) || userId <= 0) {
    return NextResponse.json({ error: "ID invalido." }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as { newPassword?: string } | null;
  if (!body?.newPassword || body.newPassword.length < 6) {
    return NextResponse.json({ error: "newPassword deve ter ao menos 6 caracteres." }, { status: 400 });
  }

  try {
    await resetUsuarioPassword(userId, body.newPassword);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao resetar senha.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
