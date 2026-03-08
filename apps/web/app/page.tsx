"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";

interface Departamento {
  id: number;
  nome: string;
}

interface Conta {
  id: number;
  centroCusto: string;
  centroCustoNome: string;
  codigo: string;
  nome: string;
}

interface ComparativoItem {
  conta_codigo: string;
  conta_nome: string;
  mes: number;
  valor_ano_anterior: string;
  valor_ano_atual: string;
  acumulado_ano_anterior: string;
  acumulado_ano_atual: string;
  diferenca_acumulada: string;
}

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export default function HomePage() {
  const router = useRouter();
  const yearAtual = new Date().getFullYear();
  const yearAnterior = yearAtual - 1;
  const mesAtual = new Date().getMonth() + 1;

  const [username, setUsername] = useState("-");
  const [role, setRole] = useState<"admin" | "operador">("operador");
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
  const [departamentoId, setDepartamentoId] = useState<number>(0);
  const [contas, setContas] = useState<Conta[]>([]);
  const [comparativo, setComparativo] = useState<ComparativoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resumirComparativo, setResumirComparativo] = useState(true);
  const [filtroComparativo, setFiltroComparativo] = useState("");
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
    if (deps.length > 0) {
      setDepartamentoId(deps[0].id);
    }
  }

  async function loadFinanceiro(depId: number) {
    if (!depId) {
      return;
    }

    setLoading(true);
    setError(null);

    const [contasRes, compRes] = await Promise.all([
      fetch(`/api/contas?departamentoId=${depId}`),
      fetch(`/api/comparativo?departamentoId=${depId}&anoAtual=${yearAtual}&anoAnterior=${yearAnterior}`),
    ]);

    if (!contasRes.ok || !compRes.ok) {
      setError("Falha ao carregar dados financeiros.");
      setLoading(false);
      return;
    }

    const contasData = (await contasRes.json()) as Conta[];
    const compData = (await compRes.json()) as ComparativoItem[];

    setContas(contasData);
    setComparativo(compData);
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
    loadFinanceiro(departamentoId).catch(() => setError("Falha ao carregar dados."));
  }, [departamentoId]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
  }

  const dashboard = useMemo(() => {
    const totalPorMesAnterior = Array.from({ length: 12 }, () => 0);
    const totalPorMesAtual = Array.from({ length: 12 }, () => 0);
    const contaMetaPorCodigo = new Map(
      contas.map((conta) => [conta.codigo, { centroCusto: conta.centroCusto, centroCustoNome: conta.centroCustoNome }]),
    );
    const ytdPorContaAtual = new Map<
      string,
      { contaCodigo: string; contaNome: string; centroCusto: string; centroCustoNome: string; total: number }
    >();

    for (const item of comparativo) {
      const mesIdx = item.mes - 1;
      const valAnterior = Number(item.valor_ano_anterior);
      const valAtual = Number(item.valor_ano_atual);
      if (mesIdx >= 0 && mesIdx < 12) {
        totalPorMesAnterior[mesIdx] += valAnterior;
        totalPorMesAtual[mesIdx] += valAtual;
      }
      if (item.mes <= mesAtual) {
        const key = item.conta_codigo;
        const atual = ytdPorContaAtual.get(key);
        const meta = contaMetaPorCodigo.get(item.conta_codigo);
        if (atual) {
          atual.total += valAtual;
          ytdPorContaAtual.set(key, atual);
        } else {
          ytdPorContaAtual.set(key, {
            contaCodigo: item.conta_codigo,
            contaNome: item.conta_nome,
            centroCusto: meta?.centroCusto ?? "-",
            centroCustoNome: meta?.centroCustoNome ?? "Sem centro de custo",
            total: valAtual,
          });
        }
      }
    }

    const totalAnoAnterior = totalPorMesAnterior.reduce((acc, n) => acc + n, 0);
    const totalAnoAtualAteMomento = totalPorMesAtual.slice(0, mesAtual).reduce((acc, n) => acc + n, 0);
    const diferenca = totalAnoAtualAteMomento - totalAnoAnterior;
    const variacaoPercentual = totalAnoAnterior === 0 ? 0 : (diferenca / totalAnoAnterior) * 100;

    const topContas = [...ytdPorContaAtual.values()].sort((a, b) => b.total - a.total).slice(0, 5);
    const maxTop = topContas[0]?.total ?? 1;

    return {
      totalAnoAnterior,
      totalAnoAtualAteMomento,
      diferenca,
      variacaoPercentual,
      totalPorMesAnterior,
      totalPorMesAtual,
      topContas,
      maxTop,
    };
  }, [comparativo, mesAtual, contas]);

  const comparativoPorConta = useMemo(() => {
    const mapa = new Map<
      string,
      {
        contaCodigo: string;
        contaNome: string;
        meses: Record<number, { anterior: number; atual: number }>;
      }
    >();

    for (const item of comparativo) {
      const key = item.conta_codigo;
      const registro = mapa.get(key) ?? {
        contaCodigo: item.conta_codigo,
        contaNome: item.conta_nome,
        meses: {},
      };
      registro.meses[item.mes] = {
        anterior: Number(item.valor_ano_anterior),
        atual: Number(item.valor_ano_atual),
      };
      mapa.set(key, registro);
    }

    return [...mapa.values()].sort((a, b) => a.contaCodigo.localeCompare(b.contaCodigo));
  }, [comparativo]);

  const comparativoPorContaFiltrado = useMemo(() => {
    const filtro = filtroComparativo.trim().toLowerCase();
    if (!filtro) {
      return comparativoPorConta;
    }
    return comparativoPorConta.filter((conta) =>
      `${conta.contaCodigo} ${conta.contaNome}`.toLowerCase().includes(filtro),
    );
  }, [comparativoPorConta, filtroComparativo]);

  const centrosCustoVisiveis = useMemo(() => {
    const mapa = new Map<string, { codigo: string; nome: string }>();
    for (const conta of contas) {
      const codigo = (conta.centroCusto ?? "").trim();
      if (!codigo) {
        continue;
      }
      const key = `${codigo}|${(conta.centroCustoNome ?? "").trim()}`;
      if (!mapa.has(key)) {
        mapa.set(key, {
          codigo,
          nome: (conta.centroCustoNome ?? "").trim() || "Sem nome",
        });
      }
    }
    return [...mapa.values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [contas]);

  function formatExcelCell(value: number): string {
    return value.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }

  return (
    <main className="page-shell mx-auto max-w-none space-y-4">
      <header className="card p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <BrandLogo />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-[var(--muted)]">{username} ({role})</span>
            <button className="btn-primary" onClick={() => router.push(`/lancamentos?departamentoId=${departamentoId || ""}`)}>
              Modulo Lancamentos
            </button>
            <button className="btn-secondary" onClick={() => setTheme((prev) => (prev === "light" ? "black" : "light"))}>
              Tema: {theme === "light" ? "Light" : "Black"}
            </button>
            {role === "admin" && (
              <button className="btn-secondary" onClick={() => router.push("/usuarios")}>Usuarios</button>
            )}
            <button className="btn-secondary" onClick={logout}>Sair</button>
          </div>
        </div>
      </header>

      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}

      <section className="holo-strip">
        <div className="holo-kpi">
          <span>Total {yearAnterior}</span>
          <strong>R$ {dashboard.totalAnoAnterior.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong>
        </div>
        <div className="holo-kpi">
          <span>{yearAtual} ate {MESES[mesAtual - 1]}</span>
          <strong>R$ {dashboard.totalAnoAtualAteMomento.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong>
        </div>
        <div className="holo-kpi">
          <span>Variacao</span>
          <strong>{dashboard.variacaoPercentual.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}%</strong>
        </div>
        <div className="holo-kpi">
          <span>Diferenca</span>
          <strong>R$ {dashboard.diferenca.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong>
        </div>
        <div className="holo-departamento">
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
        <div className="holo-context">
          <span>Centro de custo das contas exibidas</span>
          <div className="holo-context-tags">
            {centrosCustoVisiveis.length === 0 && <p>Nenhum centro de custo vinculado.</p>}
            {centrosCustoVisiveis.map((cc) => (
              <span key={`${cc.codigo}-${cc.nome}`} className="cc-chip">
                {cc.codigo} - {cc.nome}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="card p-4">
          <h2 className="mb-3 font-semibold">Dashboard Mensal ({yearAnterior} x {yearAtual})</h2>
          <div className="space-y-2 text-xs">
            {MESES.map((mes, idx) => (
              <div key={`dash-mes-${mes}`} className="grid grid-cols-[50px_1fr_90px_90px] items-center gap-2">
                <span>{mes}</span>
                <div className="h-2 rounded bg-[var(--surface-strong)]">
                  <div
                    className="h-2 rounded bg-[var(--brand-blue)]"
                    style={{
                      width: `${Math.max(
                        4,
                        Math.round(
                          (dashboard.totalPorMesAtual[idx] /
                            Math.max(...dashboard.totalPorMesAtual, ...dashboard.totalPorMesAnterior, 1)) *
                            100,
                        ),
                      )}%`,
                    }}
                  />
                </div>
                <span>{dashboard.totalPorMesAnterior[idx].toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</span>
                <span>{dashboard.totalPorMesAtual[idx].toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</span>
              </div>
            ))}
          </div>
        </article>

        <article className="card p-4">
          <h2 className="mb-3 font-semibold">Top Contas {yearAtual} (ate {MESES[mesAtual - 1]})</h2>
          <div className="space-y-2 text-xs">
            {dashboard.topContas.length === 0 && <p className="text-sm text-[var(--muted)]">Sem dados.</p>}
            {dashboard.topContas.map((conta) => (
              <div key={conta.contaCodigo} className="grid grid-cols-[1fr_80px] items-center gap-2">
                <div>
                  <p className="truncate">{conta.contaCodigo} - {conta.contaNome}</p>
                  <p className="truncate text-[10px] text-[var(--muted)]">
                    CC {conta.centroCusto} - {conta.centroCustoNome}
                  </p>
                  <div className="mt-1 h-2 rounded bg-[var(--surface-strong)]">
                    <div
                      className="h-2 rounded bg-[var(--brand-green)]"
                      style={{ width: `${Math.max(5, Math.round((conta.total / dashboard.maxTop) * 100))}%` }}
                    />
                  </div>
                </div>
                <span className="text-right">{conta.total.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</span>
              </div>
            ))}
          </div>
        </article>
      </section>

      <section className="card p-2">
        <div className="mb-3 flex items-center justify-between gap-2 px-2 comparativo-toolbar">
          <h2 className="font-semibold">Comparativo {yearAnterior} x {yearAtual}</h2>
          <div className="flex items-center gap-2">
            <input
              className="input-base w-[340px]"
              placeholder="Filtrar conta por codigo ou nome"
              value={filtroComparativo}
              onChange={(e) => setFiltroComparativo(e.target.value)}
            />
            <button className="btn-secondary" onClick={() => setResumirComparativo((v) => !v)}>
              {resumirComparativo ? "Expandir" : "Resumir"}
            </button>
          </div>
        </div>
        {!loading && !resumirComparativo && <div className="table-wrap comparativo-table-scroll"><table className="table-excel">
          <colgroup>
            <col className="excel-col-conta" />
            {MESES.map((mes) => (
              <Fragment key={`col-${mes}`}>
                <col className="excel-col-valor" />
                <col className="excel-col-valor" />
              </Fragment>
            ))}
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2}>Conta</th>
              {MESES.map((mes) => (
                <th key={`h-${mes}`} colSpan={2}>{mes}</th>
              ))}
            </tr>
            <tr>
              {MESES.map((mes) => (
                <Fragment key={`sub-${mes}`}>
                  <th className="excel-subhead excel-year-prev">{yearAnterior}</th>
                  <th className="excel-subhead excel-year-current">{yearAtual}</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {comparativoPorContaFiltrado.map((conta) => (
              <tr key={conta.contaCodigo}>
                <td>{conta.contaCodigo} - {conta.contaNome}</td>
                {MESES.map((_, index) => {
                  const mes = index + 1;
                  const valores = conta.meses[mes] ?? { anterior: 0, atual: 0 };
                  return (
                    <Fragment key={`${conta.contaCodigo}-${mes}`}>
                      <td className="excel-year-prev" title={String(valores.anterior)}>
                        {formatExcelCell(valores.anterior)}
                      </td>
                      <td className="excel-year-current" title={String(valores.atual)}>
                        {formatExcelCell(valores.atual)}
                      </td>
                    </Fragment>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table></div>}
        {loading && <div className="px-2 pb-2 text-sm text-[var(--muted)]">Carregando comparativo...</div>}
        {!loading && resumirComparativo && (
          <div className="px-2 pb-2 text-sm text-[var(--muted)]">
            Tabela resumida. Clique em <strong>Expandir</strong> para ver o comparativo completo.
          </div>
        )}
        {!loading && !resumirComparativo && comparativoPorContaFiltrado.length === 0 && (
          <div className="px-2 pb-2 text-sm text-[var(--muted)]">
            Nenhuma conta encontrada para o filtro informado.
          </div>
        )}
      </section>
    </main>
  );
}
