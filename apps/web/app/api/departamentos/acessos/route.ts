import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";
import { grantDepartamentoAccess } from "@/lib/repositories/departamentos-repo";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    usuarioId?: number;
    departamentoId?: number;
    podeEditar?: boolean;
  } | null;

  if (!body?.usuarioId || !body.departamentoId) {
    return NextResponse.json({ error: "usuarioId e departamentoId sao obrigatorios." }, { status: 400 });
  }

  try {
    await grantDepartamentoAccess({
      usuarioId: body.usuarioId,
      departamentoId: body.departamentoId,
      podeEditar: body.podeEditar ?? false,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao vincular acesso.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
