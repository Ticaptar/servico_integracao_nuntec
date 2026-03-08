import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";
import { createContaContabil, listContasByDepartamento } from "@/lib/repositories/contas-repo";
import { userHasDepartamentoAccess } from "@/lib/repositories/departamentos-repo";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const departamentoId = Number.parseInt(searchParams.get("departamentoId") ?? "", 10);
  if (Number.isNaN(departamentoId) || departamentoId <= 0) {
    return NextResponse.json({ error: "departamentoId invalido." }, { status: 400 });
  }

  const canRead = await userHasDepartamentoAccess({
    username: session.username,
    role: session.role,
    departamentoId,
    write: false,
  });

  if (!canRead) {
    return NextResponse.json({ error: "Sem acesso ao departamento." }, { status: 403 });
  }

  try {
    const data = await listContasByDepartamento(departamentoId);
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao listar contas.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    departamentoId?: number;
    codigo?: string;
    nome?: string;
    centroCusto?: string;
    centroCustoNome?: string;
    ativo?: boolean;
  } | null;

  if (!body?.departamentoId || !body.codigo || !body.nome || !body.centroCusto || !body.centroCustoNome) {
    return NextResponse.json({ error: "departamentoId, codigo, nome, centroCusto e centroCustoNome sao obrigatorios." }, { status: 400 });
  }

  const canWrite = await userHasDepartamentoAccess({
    username: session.username,
    role: session.role,
    departamentoId: body.departamentoId,
    write: true,
  });

  if (!canWrite) {
    return NextResponse.json({ error: "Sem permissao de edicao no departamento." }, { status: 403 });
  }

  try {
    const created = await createContaContabil({
      departamentoId: body.departamentoId,
      codigo: body.codigo.trim(),
      nome: body.nome.trim(),
      centroCusto: body.centroCusto.trim(),
      centroCustoNome: body.centroCustoNome.trim(),
      ativo: body.ativo ?? true,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao criar conta contabil.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
