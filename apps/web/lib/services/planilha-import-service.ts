import type { PoolClient } from "pg";
import * as XLSX from "xlsx";
import { getPgPool } from "@/lib/db";

interface ParsedContaLinha {
  codigo: string;
  nome: string;
  centroCusto: string;
  centroCustoNome: string;
  valores: Array<{ ano: number; mes: number; valor: number }>;
}

export interface ImportacaoPlanilhaResumo {
  contasUpsert: number;
  lancamentosUpsert: number;
  resumoAno: Array<{ ano: number; linhas: number; total: string }>;
}

const MESES_MAP: Record<string, number> = {
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
};

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function toText(value: unknown): string {
  return String(value ?? "").trim();
}

function parseMoney(value: unknown): number {
  let s = String(value ?? "").trim();
  if (!s || s === "-") return 0;
  const neg = s.startsWith("(") && s.endsWith(")");
  s = s.replace(/[()]/g, "");
  s = s.replace(/\s/g, "").replace(/R\$/gi, "");
  if (s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  }
  s = s.replace(/[^\d.-]/g, "");
  let n = Number(s);
  if (!Number.isFinite(n)) n = 0;
  if (neg) n = -Math.abs(n);
  return n;
}

function parseMesHeader(value: unknown): { ano: number; mes: number } | null {
  const text = String(value ?? "").trim().toLowerCase();
  const m = text.match(/^([a-z]{3})\/(\d{2})$/);
  if (!m) return null;
  const mes = MESES_MAP[m[1]];
  if (!mes) return null;
  return { ano: 2000 + Number(m[2]), mes };
}

function pickColumnIndex(indices: number[], preferredOrder: number): number | null {
  if (indices.length === 0) return null;
  return indices[Math.min(preferredOrder, indices.length - 1)];
}

function parsePlanilhaBuffer(buffer: Buffer): ParsedContaLinha[] {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error("Planilha sem abas.");
  }

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" });
  if (matrix.length === 0) {
    throw new Error("Planilha vazia.");
  }

  let headerRowIndex = -1;
  for (let i = 0; i < Math.min(15, matrix.length); i += 1) {
    const normalized = (matrix[i] ?? []).map(normalizeHeader);
    if (normalized.includes("descricaodascontas") && normalized.some((h) => h.startsWith("contacontabil"))) {
      headerRowIndex = i;
      break;
    }
  }

  if (headerRowIndex < 0) {
    throw new Error("Cabecalho nao encontrado. Esperado layout padrao (linha com 'Descricao das contas' e meses).");
  }

  const headers = (matrix[headerRowIndex] ?? []).map((v) => String(v ?? "").trim());
  const normalizedHeaders = headers.map(normalizeHeader);

  const contaCols = normalizedHeaders.flatMap((h, idx) => (h.startsWith("contacontabil") ? [idx] : []));
  const centroCols = normalizedHeaders.flatMap((h, idx) => (h === "centrodecusto" ? [idx] : []));
  const descricaoCol = normalizedHeaders.findIndex((h) => h === "descricaodascontas" || h === "descricaodaconta");
  const centroNomeCol = normalizedHeaders.findIndex((h) => h === "nomecentrodecusto");

  const contaCol = pickColumnIndex(contaCols, 1);
  const centroCol = pickColumnIndex(centroCols, 1);

  if (contaCol === null || descricaoCol < 0 || centroCol === null || centroNomeCol < 0) {
    throw new Error("Colunas obrigatorias nao encontradas no template (conta, descricao, centro de custo, nome do centro).");
  }

  const monthCols: Array<{ idx: number; ano: number; mes: number }> = [];
  for (let idx = 0; idx < headers.length; idx += 1) {
    const parsed = parseMesHeader(headers[idx]);
    if (parsed) {
      monthCols.push({ idx, ...parsed });
    }
  }
  if (monthCols.length === 0) {
    throw new Error("Nenhuma coluna mensal encontrada. Use cabecalhos como jan/25, fev/25, jan/26...");
  }

  const result: ParsedContaLinha[] = [];
  for (let rowIndex = headerRowIndex + 1; rowIndex < matrix.length; rowIndex += 1) {
    const row = matrix[rowIndex] ?? [];
    const codigo = toText(row[contaCol]);
    if (!codigo) continue;

    const nome = toText(row[descricaoCol]) || codigo;
    const centroCusto = toText(row[centroCol]);
    const centroCustoNome = toText(row[centroNomeCol]);

    const valores: ParsedContaLinha["valores"] = [];
    for (const col of monthCols) {
      const valor = parseMoney(row[col.idx]);
      if (Math.abs(valor) < 1e-9) continue;
      valores.push({ ano: col.ano, mes: col.mes, valor });
    }

    result.push({
      codigo,
      nome,
      centroCusto,
      centroCustoNome,
      valores,
    });
  }

  if (result.length === 0) {
    throw new Error("Nenhuma conta encontrada na planilha.");
  }

  return result;
}

async function upsertConta(client: PoolClient, input: {
  departamentoId: number;
  codigo: string;
  nome: string;
  centroCusto: string;
  centroCustoNome: string;
}): Promise<number> {
  const res = await client.query<{ id: number }>(
    `INSERT INTO public.gf_conta_contabil (departamento_id, codigo, nome, centro_custo, centro_custo_nome, ativo)
     VALUES ($1, $2, $3, $4, $5, true)
     ON CONFLICT (departamento_id, codigo)
     DO UPDATE SET
       nome = EXCLUDED.nome,
       centro_custo = EXCLUDED.centro_custo,
       centro_custo_nome = EXCLUDED.centro_custo_nome,
       ativo = true
     RETURNING id`,
    [input.departamentoId, input.codigo, input.nome, input.centroCusto, input.centroCustoNome],
  );
  return res.rows[0].id;
}

async function upsertLancamento(client: PoolClient, input: {
  departamentoId: number;
  contaId: number;
  ano: number;
  mes: number;
  valor: number;
  username: string;
}): Promise<void> {
  await client.query(
    `INSERT INTO public.gf_lancamento_mensal
      (departamento_id, conta_id, ano, mes, valor, observacao, atualizado_por)
     VALUES ($1, $2, $3, $4, $5, NULL, $6)
     ON CONFLICT (departamento_id, conta_id, ano, mes)
     DO UPDATE SET
      valor = EXCLUDED.valor,
      atualizado_por = EXCLUDED.atualizado_por,
      atualizado_em = now()`,
    [input.departamentoId, input.contaId, input.ano, input.mes, input.valor, input.username],
  );
}

export async function importarPlanilhaRealizadoXlsx(input: {
  departamentoId: number;
  arquivoBuffer: Buffer;
  username: string;
}): Promise<ImportacaoPlanilhaResumo> {
  const linhas = parsePlanilhaBuffer(input.arquivoBuffer);
  const pool = getPgPool();
  const client = await pool.connect();

  let contasUpsert = 0;
  let lancamentosUpsert = 0;

  try {
    await client.query("BEGIN");

    for (const linha of linhas) {
      const contaId = await upsertConta(client, {
        departamentoId: input.departamentoId,
        codigo: linha.codigo,
        nome: linha.nome,
        centroCusto: linha.centroCusto || "",
        centroCustoNome: linha.centroCustoNome || "",
      });
      contasUpsert += 1;

      for (const valorMes of linha.valores) {
        await upsertLancamento(client, {
          departamentoId: input.departamentoId,
          contaId,
          ano: valorMes.ano,
          mes: valorMes.mes,
          valor: valorMes.valor,
          username: input.username,
        });
        lancamentosUpsert += 1;
      }
    }

    const resumo = await client.query<{ ano: number; linhas: number; total: string }>(
      `SELECT ano,
              COUNT(*)::int AS linhas,
              COALESCE(SUM(valor),0)::numeric(14,2)::text AS total
         FROM public.gf_lancamento_mensal
        WHERE departamento_id = $1
          AND ano IN (2025, 2026)
        GROUP BY ano
        ORDER BY ano`,
      [input.departamentoId],
    );

    await client.query("COMMIT");
    return {
      contasUpsert,
      lancamentosUpsert,
      resumoAno: resumo.rows,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
