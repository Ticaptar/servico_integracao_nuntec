"use client";

import { FormEvent, useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = (localStorage.getItem("gf-theme") as "light" | "black" | null) ?? "black";
    document.documentElement.setAttribute("data-theme", saved);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        setError(payload?.error ?? "Falha no login.");
        setLoading(false);
        return;
      }

      const meRes = await fetch("/api/auth/me", { cache: "no-store" });
      if (!meRes.ok) {
        setError("Login respondeu OK, mas a sessao nao foi salva. Em producao HTTP, configure SESSION_COOKIE_SECURE=false.");
        setLoading(false);
        return;
      }

      window.location.replace("/");
    } catch {
      setError("Falha de conexao no login.");
      setLoading(false);
    }
  }

  return (
    <main className="login-shell page-shell flex min-h-screen items-center justify-center">
      <section className="card login-panel w-full max-w-5xl overflow-hidden p-0">
        <div className="grid md:grid-cols-[1.05fr_1fr]">
          <div className="login-aside p-7">
            <div className="login-brand">
              <BrandLogo compact />
            </div>
            <p className="login-badge mt-5">Gestao de realizado por departamento</p>
            <h1 className="mt-4 text-2xl font-semibold leading-tight text-[var(--foreground)]">
              Comparativo anual por conta contabil com entrada mensal centralizada.
            </h1>
            <p className="mt-3 text-sm text-[var(--muted)]">
              Acesso por permissao de departamento. Importacao `.xlsx`, lancamentos e comparativos no mesmo fluxo.
            </p>
            <div className="mt-6 space-y-2 text-sm text-[var(--muted)]">
              <p>1. Selecione o departamento</p>
              <p>2. Lance ou importe a planilha</p>
              <p>3. Analise 2025 x 2026 por conta</p>
            </div>
          </div>

          <div className="p-7 md:border-l md:border-[var(--line)]">
            <h2 className="text-lg font-semibold">Acesso</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">Use seu usuario do cadastro `app_usuario`.</p>

            <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
              <label className="block text-sm font-medium">
                Usuario
                <input
                  className="input-base mt-1"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  autoComplete="username"
                  required
                />
              </label>

              <label className="block text-sm font-medium">
                Senha
                <input
                  type="password"
                  className="input-base mt-1"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
              </label>

              {error && (
                <p className="rounded-lg border px-3 py-2 text-sm" style={{ borderColor: "color-mix(in srgb, var(--danger) 40%, transparent)", background: "color-mix(in srgb, var(--danger) 8%, transparent)", color: "var(--danger)" }}>
                  {error}
                </p>
              )}

              <button className="btn-primary w-full" disabled={loading} type="submit">
                {loading ? "Entrando..." : "Entrar"}
              </button>
            </form>

            <p className="mt-3 text-xs text-[var(--muted)]">
              Em producao via Docker/HTTP, use <code>SESSION_COOKIE_SECURE=false</code> em <code>.env.production</code>.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
