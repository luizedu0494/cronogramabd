-- Sprint 19 (Q54): Reporte de erro em aula ("Algo errado nesta aula?") sem dados pessoais

CREATE TABLE IF NOT EXISTS public.reportes_aula (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aula_id uuid NOT NULL REFERENCES public.aulas(id) ON DELETE CASCADE,
  tipo text NOT NULL DEFAULT 'horario_ou_lab',
  comentario text,
  resolvido boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reportes_aula_abertos
  ON public.reportes_aula (resolvido, criado_em DESC);

ALTER TABLE public.reportes_aula ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reportes_aula_insert_public" ON public.reportes_aula;
CREATE POLICY "reportes_aula_insert_public"
  ON public.reportes_aula FOR INSERT
  TO anon, authenticated
  WITH CHECK (length(COALESCE(comentario, '')) <= 500);

DROP POLICY IF EXISTS "reportes_aula_coord_select" ON public.reportes_aula;
CREATE POLICY "reportes_aula_coord_select"
  ON public.reportes_aula FOR SELECT
  TO authenticated
  USING (public.is_coordenador());

DROP POLICY IF EXISTS "reportes_aula_coord_update" ON public.reportes_aula;
CREATE POLICY "reportes_aula_coord_update"
  ON public.reportes_aula FOR UPDATE
  TO authenticated
  USING (public.is_coordenador())
  WITH CHECK (public.is_coordenador());
