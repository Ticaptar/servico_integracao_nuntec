import { getPgPool } from "@/lib/db";
import type { ContaContabil } from "@/lib/types/financeiro";

interface ContaRow {
  id: number;
  departamento_id: number;
  codigo: string;
  nome: string;
  centro_custo: string;
  centro_custo_nome: string;
  ativo: boolean;
}

function toConta(row: ContaRow): ContaContabil {
  return {
    id: row.id,
    departamentoId: row.departamento_id,
    codigo: row.codigo,
    nome: row.nome,
    centroCusto: row.centro_custo,
    centroCustoNome: row.centro_custo_nome,
    ativo: row.ativo,
  };
}

export async function listContasByDepartamento(departamentoId: number): Promise<ContaContabil[]> {
  const pool = getPgPool();
  const result = await pool.query<ContaRow>(
    `SELECT id, departamento_id, codigo, nome, centro_custo, centro_custo_nome, ativo
       FROM public.gf_conta_contabil
      WHERE departamento_id = $1
        AND ativo = true
      ORDER BY centro_custo, codigo, nome`,
    [departamentoId],
  );
  return result.rows.map(toConta);
}

export async function createContaContabil(input: {
  departamentoId: number;
  codigo: string;
  nome: string;
  centroCusto: string;
  centroCustoNome: string;
  ativo?: boolean;
}): Promise<ContaContabil> {
  const pool = getPgPool();
  const result = await pool.query<ContaRow>(
    `INSERT INTO public.gf_conta_contabil (departamento_id, codigo, nome, centro_custo, centro_custo_nome, ativo)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, departamento_id, codigo, nome, centro_custo, centro_custo_nome, ativo`,
    [input.departamentoId, input.codigo, input.nome, input.centroCusto, input.centroCustoNome, input.ativo ?? true],
  );

  return toConta(result.rows[0]);
}
