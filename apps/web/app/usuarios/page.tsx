"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Usuario {
  id: number;
  username: string;
  nome: string;
  role: "admin" | "operador";
  ativo: boolean;
}

interface Departamento {
  id: number;
  codigo: string;
  nome: string;
}

export default function UsuariosPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState(false);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [departamentos, setDepartamentos] = useState<Departamento[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({ username: "", nome: "", password: "" });
  const [newDept, setNewDept] = useState({ codigo: "", nome: "" });
  const [newConta, setNewConta] = useState({ departamentoId: 0, codigo: "", nome: "", centroCusto: "", centroCustoNome: "" });
  const [grant, setGrant] = useState({ usuarioId: 0, departamentoId: 0, podeEditar: false });

  async function load() {
    const me = await fetch("/api/auth/me");
    if (!me.ok) {
      router.replace("/login");
      return;
    }
    const meBody = (await me.json()) as { role?: "admin" | "operador" };
    setIsAdmin(meBody.role === "admin");

    const dRes = await fetch("/api/departamentos");
    if (!dRes.ok) {
      setError("Falha ao carregar departamentos.");
      return;
    }

    const deps = (await dRes.json()) as Departamento[];
    setDepartamentos(deps);
    if (!newConta.departamentoId && deps.length > 0) {
      setNewConta((prev) => ({ ...prev, departamentoId: deps[0].id }));
    }

    if (meBody.role === "admin") {
      const uRes = await fetch("/api/usuarios");
      if (!uRes.ok) {
        setError("Falha ao carregar usuarios.");
        return;
      }
      setUsuarios((await uRes.json()) as Usuario[]);
    } else {
      setUsuarios([]);
    }
  }

  useEffect(() => {
    load().catch(() => setError("Falha ao carregar dados."));
  }, []);

  async function createUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const response = await fetch("/api/usuarios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newUser),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Erro ao criar usuario.");
      return;
    }

    setNewUser({ username: "", nome: "", password: "" });
    await load();
  }

  async function createDepartamento(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const response = await fetch("/api/departamentos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newDept),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Erro ao criar departamento.");
      return;
    }

    setNewDept({ codigo: "", nome: "" });
    await load();
  }

  async function createConta(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const response = await fetch("/api/contas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newConta),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Erro ao criar conta contabil.");
      return;
    }

    setNewConta((prev) => ({ ...prev, codigo: "", nome: "", centroCusto: "", centroCustoNome: "" }));
  }

  async function grantAccess(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const response = await fetch("/api/departamentos/acessos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(grant),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error ?? "Erro ao vincular acesso.");
      return;
    }

    setGrant({ usuarioId: 0, departamentoId: 0, podeEditar: false });
  }

  return (
    <main className="page-shell mx-auto max-w-7xl space-y-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{isAdmin ? "Administracao" : "Contas Contabeis"}</h1>
        <button className="btn-secondary" onClick={() => router.push("/")}>Voltar</button>
      </header>

      {error && <p className="text-sm text-[var(--danger)]">{error}</p>}

      <section className={`grid gap-4 ${isAdmin ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-1 xl:grid-cols-1"}`}>
        {isAdmin && (
          <form className="card p-4 space-y-3" onSubmit={createUser}>
            <h2 className="font-semibold">Novo Usuario</h2>
            <input className="input-base" placeholder="username" value={newUser.username} onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))} required />
            <input className="input-base" placeholder="nome" value={newUser.nome} onChange={(e) => setNewUser((p) => ({ ...p, nome: e.target.value }))} required />
            <input className="input-base" type="password" placeholder="senha" value={newUser.password} onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))} required />
            <p className="text-xs text-[var(--muted)]">Novo usuario sera criado como <strong>operador</strong>.</p>
            <button className="btn-primary" type="submit">Criar</button>
          </form>
        )}

        {isAdmin && (
          <form className="card p-4 space-y-3" onSubmit={createDepartamento}>
            <h2 className="font-semibold">Novo Departamento</h2>
            <input className="input-base" placeholder="codigo" value={newDept.codigo} onChange={(e) => setNewDept((p) => ({ ...p, codigo: e.target.value }))} required />
            <input className="input-base" placeholder="nome" value={newDept.nome} onChange={(e) => setNewDept((p) => ({ ...p, nome: e.target.value }))} required />
            <button className="btn-primary" type="submit">Criar</button>
          </form>
        )}

        <form className="card p-4 space-y-3" onSubmit={createConta}>
          <h2 className="font-semibold">Nova Conta Contabil</h2>
          <select className="select-base" value={newConta.departamentoId || ""} onChange={(e) => setNewConta((p) => ({ ...p, departamentoId: Number(e.target.value) }))} required>
            <option value="">Departamento</option>
            {departamentos.map((d) => (
              <option key={d.id} value={d.id}>{d.codigo} - {d.nome}</option>
            ))}
          </select>
          <input className="input-base" placeholder="centro de custo" value={newConta.centroCusto} onChange={(e) => setNewConta((p) => ({ ...p, centroCusto: e.target.value }))} required />
          <input className="input-base" placeholder="nome centro de custo" value={newConta.centroCustoNome} onChange={(e) => setNewConta((p) => ({ ...p, centroCustoNome: e.target.value }))} required />
          <input className="input-base" placeholder="codigo conta" value={newConta.codigo} onChange={(e) => setNewConta((p) => ({ ...p, codigo: e.target.value }))} required />
          <input className="input-base" placeholder="nome conta" value={newConta.nome} onChange={(e) => setNewConta((p) => ({ ...p, nome: e.target.value }))} required />
          <button className="btn-primary" type="submit">Criar</button>
        </form>

        {isAdmin && (
          <form className="card p-4 space-y-3" onSubmit={grantAccess}>
            <h2 className="font-semibold">Vincular Departamento</h2>
            <select className="select-base" value={grant.usuarioId || ""} onChange={(e) => setGrant((p) => ({ ...p, usuarioId: Number(e.target.value) }))} required>
              <option value="">Usuario</option>
              {usuarios.map((u) => (
                <option key={u.id} value={u.id}>{u.username} - {u.nome}</option>
              ))}
            </select>
            <select className="select-base" value={grant.departamentoId || ""} onChange={(e) => setGrant((p) => ({ ...p, departamentoId: Number(e.target.value) }))} required>
              <option value="">Departamento</option>
              {departamentos.map((d) => (
                <option key={d.id} value={d.id}>{d.codigo} - {d.nome}</option>
              ))}
            </select>
            <label className="text-sm">
              <input type="checkbox" checked={grant.podeEditar} onChange={(e) => setGrant((p) => ({ ...p, podeEditar: e.target.checked }))} />
              <span className="ml-2">Pode editar lancamentos</span>
            </label>
            <button className="btn-primary" type="submit">Vincular</button>
          </form>
        )}
      </section>

      {isAdmin && (
        <section className="card p-4 table-wrap">
          <h2 className="mb-2 font-semibold">Usuarios</h2>
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Usuario</th>
                <th>Nome</th>
                <th>Role</th>
                <th>Ativo</th>
              </tr>
            </thead>
            <tbody>
              {usuarios.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td>{u.username}</td>
                  <td>{u.nome}</td>
                  <td>{u.role}</td>
                  <td>{u.ativo ? "Sim" : "Nao"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}
