export type UserRole = "admin" | "operador";

export interface Usuario {
  id: number;
  username: string;
  nome: string;
  role: UserRole;
  ativo: boolean;
  criadoEm: string | null;
}
