ALTER TABLE public.gf_conta_contabil
ADD COLUMN IF NOT EXISTS centro_custo varchar(50),
ADD COLUMN IF NOT EXISTS centro_custo_nome varchar(150);

UPDATE public.gf_conta_contabil
SET centro_custo = COALESCE(NULLIF(centro_custo, ''), 'SEM-CC'),
    centro_custo_nome = COALESCE(NULLIF(centro_custo_nome, ''), 'Sem centro de custo')
WHERE centro_custo IS NULL
   OR centro_custo_nome IS NULL
   OR centro_custo = ''
   OR centro_custo_nome = '';

ALTER TABLE public.gf_conta_contabil
ALTER COLUMN centro_custo SET NOT NULL,
ALTER COLUMN centro_custo_nome SET NOT NULL;
