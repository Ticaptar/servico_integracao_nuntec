import { getPgPool } from "@/lib/db";

export interface LancamentoItem {
  contaId: number;
  mes: number;
  valor: number;
  observacao?: string;
}

export async function upsertLancamento(input: {
  departamentoId: number;
  ano: number;
  item: LancamentoItem;
  username: string;
}): Promise<void> {
  const pool = getPgPool();
  await pool.query(
    `INSERT INTO public.gf_lancamento_mensal
      (departamento_id, conta_id, ano, mes, valor, observacao, atualizado_por)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (departamento_id, conta_id, ano, mes)
     DO UPDATE SET
      valor = EXCLUDED.valor,
      observacao = EXCLUDED.observacao,
      atualizado_por = EXCLUDED.atualizado_por,
      atualizado_em = now()`,
    [input.departamentoId, input.item.contaId, input.ano, input.item.mes, input.item.valor, input.item.observacao ?? null, input.username],
  );
}

export async function listLancamentosByAno(input: { departamentoId: number; ano: number }) {
  const pool = getPgPool();
  const result = await pool.query<{
    conta_id: number;
    conta_codigo: string;
    conta_nome: string;
    mes: number;
    valor: string;
    observacao: string | null;
  }>(
    `SELECT l.conta_id,
            c.codigo AS conta_codigo,
            c.nome AS conta_nome,
            l.mes,
            l.valor::text,
            l.observacao
       FROM public.gf_lancamento_mensal l
       JOIN public.gf_conta_contabil c ON c.id = l.conta_id
      WHERE l.departamento_id = $1
        AND l.ano = $2
      ORDER BY c.codigo, l.mes`,
    [input.departamentoId, input.ano],
  );

  return result.rows;
}

export async function getComparativoAnual(input: { departamentoId: number; anoAtual: number; anoAnterior: number }) {
  const pool = getPgPool();
  const result = await pool.query<{
    conta_codigo: string;
    conta_nome: string;
    mes: number;
    valor_ano_anterior: string;
    valor_ano_atual: string;
    acumulado_ano_anterior: string;
    acumulado_ano_atual: string;
    diferenca_acumulada: string;
  }>(
    `WITH base AS (
       SELECT
         c.codigo AS conta_codigo,
         c.nome AS conta_nome,
         l.mes,
         COALESCE(SUM(CASE WHEN l.ano = $3 THEN l.valor END), 0) AS valor_ano_anterior,
         COALESCE(SUM(CASE WHEN l.ano = $2 THEN l.valor END), 0) AS valor_ano_atual
       FROM public.gf_lancamento_mensal l
       JOIN public.gf_conta_contabil c ON c.id = l.conta_id
      WHERE l.departamento_id = $1
        AND l.ano IN ($2, $3)
      GROUP BY c.codigo, c.nome, l.mes
     )
     SELECT
       conta_codigo,
       conta_nome,
       mes,
       valor_ano_anterior::text,
       valor_ano_atual::text,
       SUM(valor_ano_anterior) OVER (
         PARTITION BY conta_codigo
         ORDER BY mes
       )::text AS acumulado_ano_anterior,
       SUM(valor_ano_atual) OVER (
         PARTITION BY conta_codigo
         ORDER BY mes
       )::text AS acumulado_ano_atual,
       (
         SUM(valor_ano_atual) OVER (
           PARTITION BY conta_codigo
           ORDER BY mes
         ) - SUM(valor_ano_anterior) OVER (
           PARTITION BY conta_codigo
           ORDER BY mes
         )
       )::text AS diferenca_acumulada
     FROM base
     ORDER BY conta_codigo, mes`,
    [input.departamentoId, input.anoAtual, input.anoAnterior],
  );

  return result.rows;
}
