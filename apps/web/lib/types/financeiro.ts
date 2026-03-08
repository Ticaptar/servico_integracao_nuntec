export interface Departamento {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
}

export interface ContaContabil {
  id: number;
  departamentoId: number;
  codigo: string;
  nome: string;
  centroCusto: string;
  centroCustoNome: string;
  ativo: boolean;
}

export interface LancamentoMensal {
  id: number;
  departamentoId: number;
  contaId: number;
  ano: number;
  mes: number;
  valor: number;
  observacao: string | null;
  atualizadoEm: string;
}
