"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";

interface Departamento {
  id: number;
  nome: string;
}

interface Conta {
  id: number;
  codigo: string;
  nome: string;
}

interface Lancamento {
  conta_id: number;
  mes: number;
  valor: string;
}

interface ImportacaoResumo {
  arquivo: string;
  contasUpsert: number;
  lancamentosUpsert: number;
  resumoAno: Array<{ ano: number; linhas: number; total: string }>;
}

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export default function LancamentosPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const yearAtual = new Date().getFullYear();
  const mesAtual = new Date().getMonth() + 1;
  const mesesVisiveis = MESES;

  const [username, setUsername] = useState("-");
  const [role, setRole] = useState<"admin" | "operador">("operador");
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
  const [departamentoId, setDepartamentoId] = useState<number>(0);
  const [contas, setContas] = useState<Conta[]>([]);
  const [lancamentos, setLancamentos] = useState<Record<string, number>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filtroConta, setFiltroConta] = useState("");
  const [arquivoImportacao, setArquivoImportacao] = useState<File | null>(null);
  const [importando, setImportando] = useState(false);
  const [importacaoResumo, setImportacaoResumo] = useState<ImportacaoResumo | null>(null);
  const [theme, setTheme] = useState<"light" | "black">("black");

  async function loadSessionAndDeps() {
    const me = await fetch("/api/auth/me");
    if (!me.ok) {
      router.replace("/login");
      return;
    }

    const meBody = (await me.json()) as { username: string; role: "admin" | "operador" };
    setUsername(meBody.username);
    setRole(meBody.role);

    const depsRes = await fetch("/api/departamentos");
    if (!depsRes.ok) {
      setError("Falha ao carregar departamentos.");
      return;
    }

    const deps = (await depsRes.json()) as Departamento[];
    setDepartamentos(deps);

    const depQuery = Number(searchParams.get("departamentoId") || 0);
    if (depQuery && deps.some((d) => d.id === depQuery)) {
      setDepartamentoId(depQuery);
      return;
    }

    if (deps.length > 0) {
      setDepartamentoId(deps[0].id);
    }
  }

  async function loadLancamentos(depId: number) {
    if (!depId) {
      return;
    }

    setLoading(true);
    setError(null);

    const [contasRes, lancRes] = await Promise.all([
      fetch(`/api/contas?departamentoId=${depId}`),
      fetch(`/api/lancamentos?departamentoId=${depId}&ano=${yearAtual}`),
    ]);

    if (!contasRes.ok || !lancRes.ok) {
      setError("Falha ao carregar dados de lancamentos.");
      setLoading(false);
      return;
    }

    const contasData = (await contasRes.json()) as Conta[];
    const lancData = (await lancRes.json()) as Lancamento[];

    const map: Record<string, number> = {};
    for (const item of lancData) {
      map[`${item.conta_id}-${item.mes}`] = Number(item.valor);
    }

    setContas(contasData);
    setLancamentos(map);
    setLoading(false);
  }

  useEffect(() => {
    loadSessionAndDeps().catch(() => setError("Falha ao validar sessao."));
  }, []);

  useEffect(() => {
    const saved = (localStorage.getItem("gf-theme") as "light" | "black" | null) ?? "black";
    setTheme(saved);
    document.documentElement.setAttribute("data-theme", saved);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("gf-theme", theme);
  }, [theme]);

  useEffect(() => {
    loadLancamentos(departamentoId).catch(() => setError("Falha ao carregar dados."));
  }, [departamentoId]);

  async function salvarCelula(contaId: number, mes: number, valor: number) {
    if (!departamentoId) {
      return;
    }

    const key = `${contaId}-${mes}`;
    if (savingKey === key) {
      return;
    }

    const valorAnterior = lancamentos[key] ?? 0;
    if (Math.abs(valorAnterior - valor) < 0.005) {
      return;
    }

    setSavingKey(key);
    setError(null);

    const response = await fetch("/api/lancamentos", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        departamentoId,
        ano: yearAtual,
        contaId,
        mes,
        valor,
      }),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Falha ao salvar.");
    } else {
      setLancamentos((prev) => ({ ...prev, [key]: valor }));
    }

    setSavingKey(null);
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
  }

  async function importarPlanilha() {
    if (!departamentoId) {
      setError("Selecione um departamento antes de importar.");
      return;
    }
    if (!arquivoImportacao) {
      setError("Selecione um arquivo .xlsx para importar.");
      return;
    }

    setImportando(true);
    setError(null);
    setImportacaoResumo(null);

    const form = new FormData();
    form.append("departamentoId", String(departamentoId));
    form.append("arquivo", arquivoImportacao);

    const response = await fetch("/api/importacao-planilha", {
      method: "POST",
      body: form,
    });

    const payload = (await response.json().catch(() => null)) as ({ error?: string } & Partial<ImportacaoResumo>) | null;
    if (!response.ok) {
      setError(payload?.error ?? "Falha ao importar planilha.");
      setImportando(false);
      return;
    }

    setImportacaoResumo({
      arquivo: payload?.arquivo ?? arquivoImportacao.name,
      contasUpsert: Number(payload?.contasUpsert ?? 0),
      lancamentosUpsert: Number(payload?.lancamentosUpsert ?? 0),
      resumoAno: Array.isArray(payload?.resumoAno) ? (payload?.resumoAno as ImportacaoResumo["resumoAno"]) : [],
    });
    await loadLancamentos(departamentoId);
    setImportando(false);
  }

  const contasFiltradas = useMemo(() => {
    const filtro = filtroConta.trim().toLowerCase();
    if (!filtro) {
      return contas;
    }

    return contas.filter((conta) => {
      const alvo = `${conta.codigo} ${conta.nome}`.toLowerCase();
      return alvo.includes(filtro);
    });
  }, [contas, filtroConta]);

  const resumo = useMemo(() => {
    let preenchidos = 0;
    let total = 0;

    for (const conta of contasFiltradas) {
      for (let mes = 1; mes <= 12; mes += 1) {
        const valor = lancamentos[`${conta.id}-${mes}`] ?? 0;
        if (valor !== 0) {
          preenchidos += 1;
          total += valor;
        }
      }
    }

    return { preenchidos, total };
  }, [contasFiltradas, lancamentos]);

  function formatMoneyInput(value: number): string {
    return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function parseMoneyInput(raw: string): number {
    const normalized = raw
      .replace(/\s/g, "")
      .replace(/\./g, "")
      .replace(",", ".")
      .replace(/[^\d.-]/g, "");
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return (
    <main className="page-shell mx-auto max-w-none space-y-4">
      <header className="card p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <BrandLogo compact />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-[var(--muted)]">{username} ({role})</span>
            <button className="btn-secondary" onClick={() => router.back()}>Voltar</button>
            <button className="btn-secondary" onClick={() => router.push("/")}>Painel</button>
            <button className="btn-secondary" onClick={() => setTheme((prev) => (prev === "light" ? "black" : "light"))}>
              Tema: {theme === "light" ? "Light" : "Black"}
            </button>
            {role === "admin" && <button className="btn-secondary" onClick={() => router.push("/usuarios")}>Usuarios</button>}
            <button className="btn-secondary" onClick={logout}>Sair</button>
          </div>
        </div>
      </header>

      <section className="card lanc-hero p-4">
        <div className="lanc-hero-main">
          <p className="lanc-eyebrow">Modulo Operacional</p>
          <h1>Lancamentos Mensais {yearAtual}</h1>
          <p className="text-sm text-[var(--muted)]">Entrada rapida por conta contabil, com os 12 meses liberados para digitacao e conferencia.</p>
        </div>
        <div className="lanc-hero-kpis">
          <div className="lanc-kpi">
            <span>Linhas com valor</span>
            <strong>{resumo.preenchidos}</strong>
          </div>
          <div className="lanc-kpi">
            <span>Total filtrado no ano</span>
            <strong>R$ {resumo.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong>
          </div>
        </div>
      </section>

      <section className="card p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_280px]">
          <label className="text-sm font-medium">
            Buscar conta
            <input
              className="input-base mt-1"
              placeholder="Codigo ou nome da conta"
              value={filtroConta}
              onChange={(e) => setFiltroConta(e.target.value)}
            />
          </label>
          <label className="text-sm font-medium">
            Departamento
            <select className="select-base mt-1" value={departamentoId || ""} onChange={(e) => setDepartamentoId(Number(e.target.value))}>
              <option value="">Selecione</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>{d.nome}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 grid gap-3 xl:grid-cols-[1fr_auto] xl:items-end">
          <label className="text-sm font-medium">
            Importar planilha (.xlsx) para o departamento selecionado
            <input
              className="input-base mt-1"
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                setArquivoImportacao(file);
                setImportacaoResumo(null);
              }}
            />
          </label>
          <button className="btn-primary" type="button" onClick={importarPlanilha} disabled={importando || !departamentoId || !arquivoImportacao}>
            {importando ? "Importando..." : "Importar Planilha"}
          </button>
        </div>
        <p className="mt-2 text-xs text-[var(--muted)]">
          Padrao esperado: cabecalho na linha 5, dados a partir da linha 6, colunas de conta/descricao/centro de custo e meses no formato
          {" "}<code>jan/25</code>, <code>fev/25</code>, <code>jan/26</code>.
        </p>
        {importacaoResumo && (
          <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-3 text-sm">
            <p className="font-medium">Importacao concluida: {importacaoResumo.arquivo}</p>
            <p className="mt-1 text-[var(--muted)]">
              Contas (upsert): {importacaoResumo.contasUpsert} | Lancamentos (upsert): {importacaoResumo.lancamentosUpsert}
            </p>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {importacaoResumo.resumoAno.map((item) => (
                <span key={item.ano} className="cc-chip">
                  {item.ano}: {item.linhas} linhas | R$ {Number(item.total).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}

      <section className="card p-2">
        <div className="lanc-table-wrap table-wrap">
          {loading && <p className="p-3 text-sm text-[var(--muted)]">Carregando...</p>}
          {!loading && (
            <table className="lanc-table">
              <thead>
                <tr>
                  <th>Conta</th>
                  {mesesVisiveis.map((mes) => (
                    <th key={mes}>{mes}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {contasFiltradas.map((conta) => (
                  <tr key={conta.id}>
                    <td title={`${conta.codigo} - ${conta.nome}`}>{conta.codigo} - {conta.nome}</td>
                    {mesesVisiveis.map((_, index) => {
                      const mes = index + 1;
                      const key = `${conta.id}-${mes}`;
                      const isFuture = mes > mesAtual;
                      return (
                        <td key={key} className={isFuture ? "lanc-cell-future" : ""}>
                          <input
                            className="input-base lanc-money-input"
                            type="text"
                            inputMode="decimal"
                            defaultValue={formatMoneyInput(lancamentos[key] ?? 0)}
                            onBlur={(e) => {
                              const valor = parseMoneyInput(e.target.value);
                              e.target.value = formatMoneyInput(valor);
                              salvarCelula(conta.id, mes, valor);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                (e.currentTarget as HTMLInputElement).blur();
                              }
                            }}
                            disabled={savingKey === key}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </main>
  );
}
