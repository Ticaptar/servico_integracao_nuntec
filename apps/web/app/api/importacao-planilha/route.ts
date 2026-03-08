import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth/session";
import { userHasDepartamentoAccess } from "@/lib/repositories/departamentos-repo";
import { importarPlanilhaRealizadoXlsx } from "@/lib/services/planilha-import-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Nao autenticado." }, { status: 401 });
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Falha ao ler formulario." }, { status: 400 });
  }

  const departamentoId = Number.parseInt(String(formData.get("departamentoId") ?? ""), 10);
  const arquivo = formData.get("arquivo");

  if (Number.isNaN(departamentoId) || departamentoId <= 0) {
    return NextResponse.json({ error: "departamentoId invalido." }, { status: 400 });
  }
  if (!(arquivo instanceof File)) {
    return NextResponse.json({ error: "Arquivo .xlsx obrigatorio." }, { status: 400 });
  }
  if (!arquivo.name.toLowerCase().endsWith(".xlsx")) {
    return NextResponse.json({ error: "Formato invalido. Envie um arquivo .xlsx." }, { status: 400 });
  }

  const canWrite = await userHasDepartamentoAccess({
    username: session.username,
    role: session.role,
    departamentoId,
    write: true,
  });
  if (!canWrite) {
    return NextResponse.json({ error: "Sem permissao de edicao no departamento." }, { status: 403 });
  }

  try {
    const arrayBuffer = await arquivo.arrayBuffer();
    const resumo = await importarPlanilhaRealizadoXlsx({
      departamentoId,
      arquivoBuffer: Buffer.from(arrayBuffer),
      username: session.username,
    });

    return NextResponse.json({
      ok: true,
      arquivo: arquivo.name,
      ...resumo,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao importar planilha.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
