-- Suporte a aulas simultâneas em múltiplos laboratórios com contagem e exibição agrupadas

ALTER TABLE public.aulas
  ADD COLUMN IF NOT EXISTS grupo_id UUID;

CREATE INDEX IF NOT EXISTS idx_aulas_grupo_id
  ON public.aulas (grupo_id)
  WHERE grupo_id IS NOT NULL;
