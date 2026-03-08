import { getPgPool } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import type { Usuario } from "@/lib/types/usuario";

interface UsuarioRow {
  id: number;
  username: string;
  nome: string;
  role: "admin" | "operador";
  password_hash: string;
  ativo: boolean;
  criado_em: string | null;
}

function toUsuario(row: Omit<UsuarioRow, "password_hash">): Usuario {
  return {
    id: row.id,
    username: row.username,
    nome: row.nome,
    role: row.role,
    ativo: row.ativo,
    criadoEm: row.criado_em,
  };
}

export async function listUsuarios(): Promise<Usuario[]> {
  const pool = getPgPool();
  const result = await pool.query<Omit<UsuarioRow, "password_hash">>(
    `SELECT id, username, nome, role, ativo, criado_em::text
       FROM public.app_usuario
      ORDER BY id DESC`,
  );
  return result.rows.map(toUsuario);
}

export async function createUsuario(input: {
  username: string;
  nome: string;
  password: string;
  role?: "admin" | "operador";
  ativo?: boolean;
}): Promise<Usuario> {
  const pool = getPgPool();
  const passwordHash = await hashPassword(input.password);

  const result = await pool.query<Omit<UsuarioRow, "password_hash">>(
    `INSERT INTO public.app_usuario (username, nome, role, password_hash, ativo)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, username, nome, role, ativo, criado_em::text`,
    [input.username, input.nome, input.role ?? "operador", passwordHash, input.ativo ?? true],
  );

  return toUsuario(result.rows[0]);
}

export async function resetUsuarioPassword(userId: number, newPassword: string): Promise<void> {
  const pool = getPgPool();
  const passwordHash = await hashPassword(newPassword);
  await pool.query(
    `UPDATE public.app_usuario
        SET password_hash = $2,
            alteracao_senha_em = now()
      WHERE id = $1`,
    [userId, passwordHash],
  );
}

export async function getUsuarioByUsername(username: string): Promise<Usuario | null> {
  const pool = getPgPool();
  const result = await pool.query<Omit<UsuarioRow, "password_hash">>(
    `SELECT id, username, nome, role, ativo, criado_em::text
       FROM public.app_usuario
      WHERE username = $1
      LIMIT 1`,
    [username],
  );

  const user = result.rows[0];
  return user ? toUsuario(user) : null;
}

export async function authenticateUsuario(username: string, password: string): Promise<Usuario | null> {
  const pool = getPgPool();
  const result = await pool.query<UsuarioRow>(
    `SELECT id, username, nome, role, password_hash, ativo, criado_em::text
       FROM public.app_usuario
      WHERE username = $1
      LIMIT 1`,
    [username],
  );

  const user = result.rows[0];
  if (!user || !user.ativo) {
    return null;
  }

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) {
    return null;
  }

  return toUsuario({
    id: user.id,
    username: user.username,
    nome: user.nome,
    role: user.role,
    ativo: user.ativo,
    criado_em: user.criado_em,
  });
}
