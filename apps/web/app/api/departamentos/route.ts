import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";
import { createDepartamento, listDepartamentosForUser } from "@/lib/repositories/departamentos-repo";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  try {
    const data = await listDepartamentosForUser(session.username, session.role);
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao listar departamentos.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as {
    codigo?: string;
    nome?: string;
    ativo?: boolean;
  } | null;

  if (!body?.codigo || !body.nome) {
    return NextResponse.json({ error: "codigo e nome sao obrigatorios." }, { status: 400 });
  }

  try {
    const created = await createDepartamento({
      codigo: body.codigo.trim(),
      nome: body.nome.trim(),
      ativo: body.ativo ?? true,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao criar departamento.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
