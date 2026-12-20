-- ==============================================================================
-- CronoLab Fase C: Observabilidade de Entregas (N-06), Emissores (N-08) e Rate Limit (S-04)
-- ==============================================================================

-- 1. Tabela de observabilidade de entregas Push (N-06)
CREATE TABLE IF NOT EXISTS public.entregas_notificacao (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notificacao_id UUID REFERENCES public.notificacoes(id) ON DELETE CASCADE,
  canal          TEXT NOT NULL CHECK (canal IN ('web_push', 'expo_push')),
  destino        TEXT,
  status         TEXT NOT NULL CHECK (status IN ('enviado', 'falha', 'silenciado', 'token_invalido')),
  http_status    INT,
  erro           TEXT,
  criado_em      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_entregas_notificacao_notif_id
  ON public.entregas_notificacao (notificacao_id, criado_em DESC);

ALTER TABLE public.entregas_notificacao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "entregas_select_coord" ON public.entregas_notificacao;
CREATE POLICY "entregas_select_coord"
  ON public.entregas_notificacao FOR SELECT
  TO authenticated
  USING (public.is_coordenador());

-- 2. Emissores faltantes (N-08): laboratorios (novo / reativado) e professores (sugestao / alterado)
CREATE OR REPLACE FUNCTION public.trg_notificar_laboratorios()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dest_uid TEXT;
  v_tipo TEXT;
  v_titulo TEXT;
  v_corpo TEXT;
  v_dedupe TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_tipo := 'sistema';
    v_titulo := '🏫 Novo laboratório cadastrado';
    v_corpo := format('O laboratório %s foi adicionado ao sistema.', NEW.name);
    v_dedupe := format('lab_ins:%s', NEW.id);
  ELSIF TG_OP = 'UPDATE' AND OLD.ativo = FALSE AND NEW.ativo = TRUE THEN
    v_tipo := 'laboratorio_ativado';
    v_titulo := '✅ Laboratório reativado';
    v_corpo := format('O laboratório %s foi reativado para novos agendamentos.', NEW.name);
    v_dedupe := format('lab_reat:%s:%s', NEW.id, extract(epoch FROM NOW())::bigint);
  ELSE
    RETURN NEW;
  END IF;

  FOR v_dest_uid IN
    SELECT uid FROM public.users WHERE role IN ('coordenador', 'tecnico') AND status = 'aprovado'
  LOOP
    PERFORM public._inserir_notificacao_segura(
      v_dest_uid, v_tipo, v_titulo, v_corpo, NULL, NULL,
      jsonb_build_object('laboratorio_id', NEW.id, 'laboratorio', NEW.name),
      v_dedupe || ':' || v_dest_uid, 'normal'
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cronolab_notificar_laboratorios ON public.laboratorios;
CREATE TRIGGER trg_cronolab_notificar_laboratorios
  AFTER INSERT OR UPDATE ON public.laboratorios
  FOR EACH ROW EXECUTE FUNCTION public.trg_notificar_laboratorios();

CREATE OR REPLACE FUNCTION public.trg_notificar_professores()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dest_uid TEXT;
  v_tipo TEXT;
  v_titulo TEXT;
  v_corpo TEXT;
  v_dedupe TEXT;
  v_apenas_coord BOOLEAN := FALSE;
BEGIN
  IF TG_OP = 'INSERT' AND NEW.pendente_aprovacao = TRUE THEN
    v_tipo := 'sistema';
    v_titulo := '👨‍🏫 Nova sugestão de professor';
    v_corpo := format('O professor "%s" aguarda aprovação da coordenação.', NEW.nome);
    v_dedupe := format('prof_sug:%s', NEW.id);
    v_apenas_coord := TRUE;
  ELSIF TG_OP = 'UPDATE' AND OLD.nome IS DISTINCT FROM NEW.nome AND NEW.ativo = TRUE THEN
    v_tipo := 'professor_alterado';
    v_titulo := '👨‍🏫 Cadastro de professor atualizado';
    v_corpo := format('"%s" foi atualizado para "%s".', OLD.nome, NEW.nome);
    v_dedupe := format('prof_upd:%s:%s', NEW.id, extract(epoch FROM NOW())::bigint);
  ELSE
    RETURN NEW;
  END IF;

  FOR v_dest_uid IN
    SELECT uid FROM public.users
    WHERE status = 'aprovado'
      AND (
        (v_apenas_coord AND role = 'coordenador')
        OR (NOT v_apenas_coord AND role IN ('coordenador', 'tecnico'))
      )
  LOOP
    PERFORM public._inserir_notificacao_segura(
      v_dest_uid, v_tipo, v_titulo, v_corpo, NULL, NULL,
      jsonb_build_object('professor_id', NEW.id, 'nome', NEW.nome),
      v_dedupe || ':' || v_dest_uid, 'normal'
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cronolab_notificar_professores ON public.professores;
CREATE TRIGGER trg_cronolab_notificar_professores
  AFTER INSERT OR UPDATE ON public.professores
  FOR EACH ROW EXECUTE FUNCTION public.trg_notificar_professores();

-- 3. Rate limit persistente para endpoints serverless (/api/groq) (S-04)
CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  chave         TEXT PRIMARY KEY,
  contagem      INT NOT NULL DEFAULT 0,
  janela_inicio TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.verificar_rate_limit_api(
  p_chave TEXT,
  p_max_req INT DEFAULT 20,
  p_janela_segundos INT DEFAULT 60
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_contagem INT;
BEGIN
  IF p_chave IS NULL OR trim(p_chave) = '' THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.api_rate_limits (chave, contagem, janela_inicio)
  VALUES (p_chave, 1, NOW())
  ON CONFLICT (chave) DO UPDATE
  SET
    contagem = CASE
      WHEN api_rate_limits.janela_inicio + make_interval(secs => p_janela_segundos) <= NOW()
      THEN 1
      ELSE api_rate_limits.contagem + 1
    END,
    janela_inicio = CASE
      WHEN api_rate_limits.janela_inicio + make_interval(secs => p_janela_segundos) <= NOW()
      THEN NOW()
      ELSE api_rate_limits.janela_inicio
    END
  RETURNING contagem INTO v_contagem;

  RETURN v_contagem <= p_max_req;
END;
$$;

REVOKE ALL ON FUNCTION public.verificar_rate_limit_api(TEXT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verificar_rate_limit_api(TEXT, INT, INT) TO service_role;
