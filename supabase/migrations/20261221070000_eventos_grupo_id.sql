-- Suporte a eventos simultâneos (ex.: Giro) em múltiplos laboratórios com exibição e contagem agrupadas

ALTER TABLE public.eventos_manutencao
  ADD COLUMN IF NOT EXISTS grupo_id UUID;

CREATE INDEX IF NOT EXISTS idx_eventos_manutencao_grupo_id
  ON public.eventos_manutencao (grupo_id)
  WHERE grupo_id IS NOT NULL;
