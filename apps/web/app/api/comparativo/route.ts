import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";
import { userHasDepartamentoAccess } from "@/lib/repositories/departamentos-repo";
import { getComparativoAnual } from "@/lib/repositories/lancamentos-repo";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const departamentoId = Number.parseInt(searchParams.get("departamentoId") ?? "", 10);
  const anoAtual = Number.parseInt(searchParams.get("anoAtual") ?? "", 10);
  const anoAnterior = Number.parseInt(searchParams.get("anoAnterior") ?? "", 10);

  if (Number.isNaN(departamentoId) || Number.isNaN(anoAtual) || Number.isNaN(anoAnterior)) {
    return NextResponse.json({ error: "Parametros invalidos." }, { status: 400 });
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
    const data = await getComparativoAnual({ departamentoId, anoAtual, anoAnterior });
    return NextResponse.json(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao montar comparativo.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
