import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/auth/guards";
import { createUsuario, listUsuarios } from "@/lib/repositories/usuarios-repo";

export const runtime = "nodejs";

export async function GET() {
  const unauthorized = await requireApiAdmin();
  if (unauthorized) {
    return unauthorized;
  }

  try {
    const users = await listUsuarios();
    return NextResponse.json(users);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao listar usuarios.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const unauthorized = await requireApiAdmin();
  if (unauthorized) {
    return unauthorized;
  }

  const body = (await request.json().catch(() => null)) as {
    username?: string;
    nome?: string;
    password?: string;
    ativo?: boolean;
  } | null;

  if (!body?.username || !body.nome || !body.password) {
    return NextResponse.json({ error: "username, nome e password sao obrigatorios." }, { status: 400 });
  }
  if (body.password.length < 6) {
    return NextResponse.json({ error: "Senha deve ter ao menos 6 caracteres." }, { status: 400 });
  }

  try {
    const created = await createUsuario({
      username: body.username.trim(),
      nome: body.nome.trim(),
      password: body.password,
      role: "operador",
      ativo: body.ativo ?? true,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao criar usuario.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
