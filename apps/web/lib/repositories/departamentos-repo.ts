import { getPgPool } from "@/lib/db";
import type { Departamento } from "@/lib/types/financeiro";
import type { UserRole } from "@/lib/types/usuario";

interface DepartamentoRow {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
}

function toDepartamento(row: DepartamentoRow): Departamento {
  return {
    id: row.id,
    codigo: row.codigo,
    nome: row.nome,
    ativo: row.ativo,
  };
}

export async function listDepartamentosForUser(username: string, role: UserRole): Promise<Departamento[]> {
  const pool = getPgPool();

  if (role === "admin") {
    const result = await pool.query<DepartamentoRow>(
      `SELECT id, codigo, nome, ativo
         FROM public.gf_departamento
        WHERE ativo = true
        ORDER BY nome`,
    );
    return result.rows.map(toDepartamento);
  }

  const result = await pool.query<DepartamentoRow>(
    `SELECT d.id, d.codigo, d.nome, d.ativo
       FROM public.gf_departamento d
       JOIN public.app_usuario u ON u.username = $1
       JOIN public.gf_usuario_departamento ud ON ud.usuario_id = u.id
      WHERE d.id = ud.departamento_id
        AND d.ativo = true
      ORDER BY d.nome`,
    [username],
  );

  return result.rows.map(toDepartamento);
}

export async function createDepartamento(input: { codigo: string; nome: string; ativo?: boolean }): Promise<Departamento> {
  const pool = getPgPool();
  const result = await pool.query<DepartamentoRow>(
    `INSERT INTO public.gf_departamento (codigo, nome, ativo)
     VALUES ($1, $2, $3)
     RETURNING id, codigo, nome, ativo`,
    [input.codigo, input.nome, input.ativo ?? true],
  );

  return toDepartamento(result.rows[0]);
}

export async function grantDepartamentoAccess(input: {
  usuarioId: number;
  departamentoId: number;
  podeEditar: boolean;
}): Promise<void> {
  const pool = getPgPool();
  await pool.query(
    `INSERT INTO public.gf_usuario_departamento (usuario_id, departamento_id, pode_editar)
     VALUES ($1, $2, $3)
     ON CONFLICT (usuario_id, departamento_id)
     DO UPDATE SET pode_editar = EXCLUDED.pode_editar`,
    [input.usuarioId, input.departamentoId, input.podeEditar],
  );
}

export async function userHasDepartamentoAccess(input: {
  username: string;
  role: UserRole;
  departamentoId: number;
  write: boolean;
}): Promise<boolean> {
  if (input.role === "admin") {
    return true;
  }

  const pool = getPgPool();
  const result = await pool.query<{ exists: boolean }>(
    `SELECT EXISTS(
      SELECT 1
        FROM public.gf_usuario_departamento ud
        JOIN public.app_usuario u ON u.id = ud.usuario_id
       WHERE u.username = $1
         AND ud.departamento_id = $2
         AND ($3::boolean = false OR ud.pode_editar = true)
    )`,
    [input.username, input.departamentoId, input.write],
  );

  return Boolean(result.rows[0]?.exists);
}
