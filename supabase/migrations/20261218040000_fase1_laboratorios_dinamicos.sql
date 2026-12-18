-- ==============================================================================
-- CronoLab Fase 1: Laboratórios Dinâmicos (Compatível com tabela existente)
-- Evolui public.laboratorios (id integer, name, tipo, ativo) sem perder compatibilidade.
-- ==============================================================================

-- 1. Tabela de tipos de laboratório
CREATE TABLE IF NOT EXISTS public.tipos_laboratorio (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE,
  ordem INT  NOT NULL DEFAULT 0
);

ALTER TABLE public.tipos_laboratorio ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tipos_laboratorio_select_public" ON public.tipos_laboratorio;
CREATE POLICY "tipos_laboratorio_select_public"
  ON public.tipos_laboratorio FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "tipos_laboratorio_write_coord" ON public.tipos_laboratorio;
CREATE POLICY "tipos_laboratorio_write_coord"
  ON public.tipos_laboratorio FOR ALL
  TO authenticated
  USING (public.is_coordenador())
  WITH CHECK (public.is_coordenador());

-- 2. Evoluir tabela public.laboratorios existente
ALTER TABLE public.laboratorios
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS sigla TEXT,
  ADD COLUMN IF NOT EXISTS ordem INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS ativo_ate DATE,
  ADD COLUMN IF NOT EXISTS desativado_em TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS desativado_por TEXT REFERENCES public.users(uid) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS motivo TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Garantir sequence/default para laboratorios.id caso tenha sido criada sem SERIAL/IDENTITY
DO $$
BEGIN
  IF pg_get_serial_sequence('public.laboratorios', 'id') IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'laboratorios'
         AND column_name = 'id'
         AND (column_default IS NOT NULL OR is_identity = 'YES')
     ) THEN
    CREATE SEQUENCE IF NOT EXISTS public.laboratorios_id_seq;
    PERFORM setval('public.laboratorios_id_seq', COALESCE((SELECT MAX(id) FROM public.laboratorios), 0) + 1, false);
    ALTER TABLE public.laboratorios ALTER COLUMN id SET DEFAULT nextval('public.laboratorios_id_seq');
    ALTER SEQUENCE public.laboratorios_id_seq OWNED BY public.laboratorios.id;
  END IF;
END $$;

-- Índices únicos (R8: idempotência e unicidade por nome)
CREATE UNIQUE INDEX IF NOT EXISTS uq_laboratorios_name
  ON public.laboratorios (lower(trim(name)));

CREATE UNIQUE INDEX IF NOT EXISTS uq_laboratorios_slug
  ON public.laboratorios (slug)
  WHERE slug IS NOT NULL;

-- RLS em laboratorios
ALTER TABLE public.laboratorios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acesso total laboratorios" ON public.laboratorios;
DROP POLICY IF EXISTS "laboratorios_select_public" ON public.laboratorios;
CREATE POLICY "laboratorios_select_public"
  ON public.laboratorios FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "laboratorios_write_coord" ON public.laboratorios;
CREATE POLICY "laboratorios_write_coord"
  ON public.laboratorios FOR ALL
  TO authenticated
  USING (public.is_coordenador())
  WITH CHECK (public.is_coordenador());

-- 3. Seed dos tipos de laboratório (idempotente)
INSERT INTO public.tipos_laboratorio (id, name, ordem) VALUES
  ('anatomia', 'Anatomia', 1),
  ('microscopia_normal', 'Microscopia Normal', 2),
  ('microscopia_galeria', 'Microscopia (Galeria)', 3),
  ('multidisciplinar', 'Multidisciplinar', 4),
  ('habilidade_ney_braga', 'Habilidade (Ney Braga)', 5),
  ('habilidade_santander', 'Habilidade (Santander)', 6),
  ('habilidade_galeria', 'Habilidade (Galeria)', 7),
  ('farmaceutico', 'Farmacêutico', 8),
  ('tecdietetica', 'Tec. Dietética', 9),
  ('uda', 'UDA', 10)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  ordem = EXCLUDED.ordem;

-- 4. Seed dos 30 laboratórios atuais (idempotente)
INSERT INTO public.laboratorios (slug, name, tipo, sigla, ordem, ativo) VALUES
  ('anatomia_1', 'Anatomia 1', 'anatomia', 'Anat 1', 1, TRUE),
  ('anatomia_2', 'Anatomia 2', 'anatomia', 'Anat 2', 2, TRUE),
  ('anatomia_3', 'Anatomia 3', 'anatomia', 'Anat 3', 3, TRUE),
  ('anatomia_4', 'Anatomia 4', 'anatomia', 'Anat 4', 4, TRUE),
  ('anatomia_5', 'Anatomia 5', 'anatomia', 'Anat 5', 5, TRUE),
  ('anatomia_6', 'Anatomia 6', 'anatomia', 'Anat 6', 6, TRUE),
  ('microscopia_1', 'Microscopia 1', 'microscopia_normal', 'Micro 1', 7, TRUE),
  ('microscopia_2', 'Microscopia 2', 'microscopia_normal', 'Micro 2', 8, TRUE),
  ('microscopia_3', 'Microscopia 3', 'microscopia_normal', 'Micro 3', 9, TRUE),
  ('microscopia_4', 'Microscopia 4', 'microscopia_normal', 'Micro 4', 10, TRUE),
  ('microscopia_5', 'Microscopia 5', 'microscopia_normal', 'Micro 5', 11, TRUE),
  ('microscopia_6_galeria', 'Microscopia 6 (Galeria)', 'microscopia_galeria', 'Micro 6G', 12, TRUE),
  ('microscopia_7_galeria', 'Microscopia 7 (Galeria)', 'microscopia_galeria', 'Micro 7G', 13, TRUE),
  ('multidisciplinar_1', 'Multidisciplinar 1', 'multidisciplinar', 'Multi 1', 14, TRUE),
  ('multidisciplinar_2', 'Multidisciplinar 2', 'multidisciplinar', 'Multi 2', 15, TRUE),
  ('multidisciplinar_3', 'Multidisciplinar 3', 'multidisciplinar', 'Multi 3', 16, TRUE),
  ('multidisciplinar_4', 'Multidisciplinar 4', 'multidisciplinar', 'Multi 4', 17, TRUE),
  ('habilidade_1_ney_braga', 'Habilidades 1 - Baixa Comp (Ney Braga)', 'habilidade_ney_braga', 'Hab 1 NB', 18, TRUE),
  ('habilidade_2_ney_braga', 'Habilidades 2 - Media Comp (Ney Braga)', 'habilidade_ney_braga', 'Hab 2 NB', 19, TRUE),
  ('habilidade_3_ney_braga', 'Habilidades 3 - Media Comp (Ney Braga)', 'habilidade_ney_braga', 'Hab 3 NB', 20, TRUE),
  ('habilidade_4_ney_braga', 'Habilidades 4 - Alta Comp (Ney Braga)', 'habilidade_ney_braga', 'Hab 4 NB', 21, TRUE),
  ('habilidades_1_santander', 'Habilidades 1 (Santander)', 'habilidade_santander', 'Hab 1 St', 22, TRUE),
  ('habilidades_2_santander', 'Habilidades 2 (Santander)', 'habilidade_santander', 'Hab 2 St', 23, TRUE),
  ('habilidades_3_santander', 'Habilidades 3 (Santander)', 'habilidade_santander', 'Hab 3 St', 24, TRUE),
  ('habilidades_1_galeria', 'Habilidades 1 (Galeria)', 'habilidade_galeria', 'Hab 1 Gal', 25, TRUE),
  ('habilidades_2_galeria', 'Habilidades 2 (Galeria)', 'habilidade_galeria', 'Hab 2 Gal', 26, TRUE),
  ('habilidades_3_galeria', 'Habilidades 3 (Galeria)', 'habilidade_galeria', 'Hab 3 Gal', 27, TRUE),
  ('farmaceutico', 'Farmacêutico', 'farmaceutico', 'Farm', 28, TRUE),
  ('tec_dietetica', 'Tec. Dietética', 'tecdietetica', 'Diet', 29, TRUE),
  ('uda', 'UDA', 'uda', 'UDA', 30, TRUE)
ON CONFLICT (lower(trim(name))) DO UPDATE SET
  slug = COALESCE(public.laboratorios.slug, EXCLUDED.slug),
  tipo = EXCLUDED.tipo,
  sigla = COALESCE(public.laboratorios.sigla, EXCLUDED.sigla),
  ordem = EXCLUDED.ordem;

-- 5. Coluna aulas.laboratorio_id (INTEGER para casar com laboratorios.id) + professor_nome + backfill
ALTER TABLE public.aulas
  ADD COLUMN IF NOT EXISTS laboratorio_id INTEGER REFERENCES public.laboratorios(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS professor_nome TEXT;

CREATE INDEX IF NOT EXISTS idx_aulas_laboratorio_id ON public.aulas (laboratorio_id);

UPDATE public.aulas a
SET laboratorio_id = l.id
FROM public.laboratorios l
WHERE lower(trim(a.laboratorio)) = lower(trim(l.name))
  AND a.laboratorio_id IS NULL;
