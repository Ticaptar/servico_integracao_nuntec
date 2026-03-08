import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";
import { listLancamentosByAno, upsertLancamento } from "@/lib/repositories/lancamentos-repo";
import { userHasDepartamentoAccess } from "@/lib/repositories/departamentos-repo";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const departamentoId = Number.parseInt(searchParams.get("departamentoId") ?? "", 10);
  const ano = Number.parseInt(searchParams.get("ano") ?? "", 10);

  if (Number.isNaN(departamentoId) || departamentoId <= 0 || Number.isNaN(ano)) {
    return NextResponse.json({ error: "departamentoId/ano invalidos." }, { status: 400 });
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
    const data = await listLancamentosByAno({ departamentoId, ano });
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao listar lancamentos.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    departamentoId?: number;
    ano?: number;
    contaId?: number;
    mes?: number;
    valor?: number;
    observacao?: string;
  } | null;

  if (!body?.departamentoId || !body.ano || !body.contaId || !body.mes || body.valor === undefined) {
    return NextResponse.json({ error: "Campos obrigatorios ausentes." }, { status: 400 });
  }
  if (body.mes < 1 || body.mes > 12) {
    return NextResponse.json({ error: "mes deve ser entre 1 e 12." }, { status: 400 });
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
    await upsertLancamento({
      departamentoId: body.departamentoId,
      ano: body.ano,
      username: session.username,
      item: {
        contaId: body.contaId,
        mes: body.mes,
        valor: Number(body.valor),
        observacao: body.observacao,
      },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao salvar lancamento.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
