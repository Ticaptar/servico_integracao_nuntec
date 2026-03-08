-- Reaproveita a tabela public.app_usuario do projeto de embarque.
-- Execute este script no mesmo banco do app.

CREATE TABLE IF NOT EXISTS public.app_usuario (
  id serial PRIMARY KEY,
  username varchar(80) NOT NULL UNIQUE,
  nome varchar(150) NOT NULL,
  role varchar(20) NOT NULL DEFAULT 'operador',
  password_hash text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp without time zone NOT NULL DEFAULT now(),
  alteracao_senha_em timestamp without time zone,
  CONSTRAINT app_usuario_role_check CHECK (role IN ('admin', 'operador'))
);

CREATE INDEX IF NOT EXISTS idx_app_usuario_username ON public.app_usuario (username);

CREATE TABLE IF NOT EXISTS public.gf_departamento (
  id serial PRIMARY KEY,
  codigo varchar(30) NOT NULL UNIQUE,
  nome varchar(140) NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp without time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.gf_usuario_departamento (
  id serial PRIMARY KEY,
  usuario_id integer NOT NULL REFERENCES public.app_usuario(id) ON DELETE CASCADE,
  departamento_id integer NOT NULL REFERENCES public.gf_departamento(id) ON DELETE CASCADE,
  pode_editar boolean NOT NULL DEFAULT false,
  criado_em timestamp without time zone NOT NULL DEFAULT now(),
  UNIQUE (usuario_id, departamento_id)
);

CREATE TABLE IF NOT EXISTS public.gf_conta_contabil (
  id serial PRIMARY KEY,
  departamento_id integer NOT NULL REFERENCES public.gf_departamento(id) ON DELETE CASCADE,
  centro_custo varchar(50) NOT NULL,
  centro_custo_nome varchar(150) NOT NULL,
  codigo varchar(50) NOT NULL,
  nome varchar(200) NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamp without time zone NOT NULL DEFAULT now(),
  UNIQUE (departamento_id, codigo)
);

CREATE TABLE IF NOT EXISTS public.gf_lancamento_mensal (
  id serial PRIMARY KEY,
  departamento_id integer NOT NULL REFERENCES public.gf_departamento(id) ON DELETE CASCADE,
  conta_id integer NOT NULL REFERENCES public.gf_conta_contabil(id) ON DELETE CASCADE,
  ano integer NOT NULL,
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  valor numeric(14,2) NOT NULL DEFAULT 0,
  observacao text,
  atualizado_por varchar(80) NOT NULL,
  atualizado_em timestamp without time zone NOT NULL DEFAULT now(),
  UNIQUE (departamento_id, conta_id, ano, mes)
);

CREATE INDEX IF NOT EXISTS idx_gf_lancamento_departamento_ano ON public.gf_lancamento_mensal (departamento_id, ano);

-- Exemplos iniciais:
-- INSERT INTO public.gf_departamento (codigo, nome) VALUES ('TI', 'Tecnologia da Informacao');
-- INSERT INTO public.gf_conta_contabil (departamento_id, centro_custo, centro_custo_nome, codigo, nome)
-- VALUES (1, '1001', 'Infraestrutura TI', '3.1.01', 'Licencas de Software'),
--        (1, '1002', 'Cloud TI', '3.1.02', 'Servicos de Nuvem');
-- INSERT INTO public.gf_usuario_departamento (usuario_id, departamento_id, pode_editar)
-- VALUES (1, 1, true);

