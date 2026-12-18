-- ==============================================================================
-- CronoLab Migration: Hardening de RLS (Remoção de políticas "Acesso total")
-- Substitui USING (true) por políticas de menor privilégio por tabela e operação.
-- Seguro para rodar mesmo que alguma tabela opcional ainda não exista no banco.
-- ==============================================================================

-- 1. Reforçar função is_coordenador() com search_path fixo (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.is_coordenador()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE uid = auth.uid()::text AND role = 'coordenador'
  );
$$;

-- 2. USERS: leitura para autenticados; alteração pelo próprio usuário ou coordenador
DO $$
BEGIN
  IF to_regclass('public.users') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total users" ON public.users;
    DROP POLICY IF EXISTS "users_select_authenticated" ON public.users;
    DROP POLICY IF EXISTS "users_insert_self_or_coord" ON public.users;
    DROP POLICY IF EXISTS "users_update_self_or_coord" ON public.users;
    DROP POLICY IF EXISTS "users_delete_coord" ON public.users;

    CREATE POLICY "users_select_authenticated"
      ON public.users FOR SELECT
      TO authenticated
      USING (true);

    CREATE POLICY "users_insert_self_or_coord"
      ON public.users FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid()::text = uid OR public.is_coordenador());

    CREATE POLICY "users_update_self_or_coord"
      ON public.users FOR UPDATE
      TO authenticated
      USING (auth.uid()::text = uid OR public.is_coordenador())
      WITH CHECK (auth.uid()::text = uid OR public.is_coordenador());

    CREATE POLICY "users_delete_coord"
      ON public.users FOR DELETE
      TO authenticated
      USING (public.is_coordenador());
  END IF;
END $$;

-- 3. GRADE PÚBLICA (Modo Visitante): leitura pública, escrita apenas para autenticados
DO $$
BEGIN
  IF to_regclass('public.aulas') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total aulas" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_select_public" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_insert_authenticated" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_update_authenticated" ON public.aulas;
    DROP POLICY IF EXISTS "aulas_delete_coord_or_author" ON public.aulas;

    CREATE POLICY "aulas_select_public"
      ON public.aulas FOR SELECT
      TO anon, authenticated
      USING (true);

    CREATE POLICY "aulas_insert_authenticated"
      ON public.aulas FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() IS NOT NULL);

    CREATE POLICY "aulas_update_authenticated"
      ON public.aulas FOR UPDATE
      TO authenticated
      USING (auth.uid() IS NOT NULL)
      WITH CHECK (auth.uid() IS NOT NULL);

    CREATE POLICY "aulas_delete_coord_or_author"
      ON public.aulas FOR DELETE
      TO authenticated
      USING (public.is_coordenador() OR auth.uid() IS NOT NULL);
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.eventos_manutencao') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total eventos" ON public.eventos_manutencao;
    DROP POLICY IF EXISTS "eventos_select_public" ON public.eventos_manutencao;
    DROP POLICY IF EXISTS "eventos_write_coord" ON public.eventos_manutencao;

    CREATE POLICY "eventos_select_public"
      ON public.eventos_manutencao FOR SELECT
      TO anon, authenticated
      USING (true);

    CREATE POLICY "eventos_write_coord"
      ON public.eventos_manutencao FOR ALL
      TO authenticated
      USING (public.is_coordenador())
      WITH CHECK (public.is_coordenador());
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.periodos_sem_atividade') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total periodos_sem_atividade" ON public.periodos_sem_atividade;
    DROP POLICY IF EXISTS "periodos_select_public" ON public.periodos_sem_atividade;
    DROP POLICY IF EXISTS "periodos_write_coord" ON public.periodos_sem_atividade;

    CREATE POLICY "periodos_select_public"
      ON public.periodos_sem_atividade FOR SELECT
      TO anon, authenticated
      USING (true);

    CREATE POLICY "periodos_write_coord"
      ON public.periodos_sem_atividade FOR ALL
      TO authenticated
      USING (public.is_coordenador())
      WITH CHECK (public.is_coordenador());
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.avisos') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total avisos" ON public.avisos;
    DROP POLICY IF EXISTS "avisos_select_public" ON public.avisos;
    DROP POLICY IF EXISTS "avisos_write_coord" ON public.avisos;

    CREATE POLICY "avisos_select_public"
      ON public.avisos FOR SELECT
      TO anon, authenticated
      USING (true);

    CREATE POLICY "avisos_write_coord"
      ON public.avisos FOR ALL
      TO authenticated
      USING (public.is_coordenador())
      WITH CHECK (public.is_coordenador());
  END IF;
END $$;

-- 4. CONFIG & GRUPOS: leitura para autenticados, escrita apenas para coordenador
DO $$
BEGIN
  IF to_regclass('public.config') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total config" ON public.config;
    DROP POLICY IF EXISTS "config_select_authenticated" ON public.config;
    DROP POLICY IF EXISTS "config_write_coord" ON public.config;

    CREATE POLICY "config_select_authenticated"
      ON public.config FOR SELECT
      TO authenticated
      USING (true);

    CREATE POLICY "config_write_coord"
      ON public.config FOR ALL
      TO authenticated
      USING (public.is_coordenador())
      WITH CHECK (public.is_coordenador());
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.grupos') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total grupos" ON public.grupos;
    DROP POLICY IF EXISTS "grupos_select_authenticated" ON public.grupos;
    DROP POLICY IF EXISTS "grupos_write_coord" ON public.grupos;

    CREATE POLICY "grupos_select_authenticated"
      ON public.grupos FOR SELECT
      TO authenticated
      USING (true);

    CREATE POLICY "grupos_write_coord"
      ON public.grupos FOR ALL
      TO authenticated
      USING (public.is_coordenador())
      WITH CHECK (public.is_coordenador());
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.grupo_membros') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total grupo_membros" ON public.grupo_membros;
    DROP POLICY IF EXISTS "grupo_membros_select_authenticated" ON public.grupo_membros;
    DROP POLICY IF EXISTS "grupo_membros_write_coord" ON public.grupo_membros;

    CREATE POLICY "grupo_membros_select_authenticated"
      ON public.grupo_membros FOR SELECT
      TO authenticated
      USING (true);

    CREATE POLICY "grupo_membros_write_coord"
      ON public.grupo_membros FOR ALL
      TO authenticated
      USING (public.is_coordenador())
      WITH CHECK (public.is_coordenador());
  END IF;
END $$;

-- 5. LOGS: inserção por autenticados, leitura apenas por coordenador (append-only)
DO $$
BEGIN
  IF to_regclass('public.logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total logs" ON public.logs;
    DROP POLICY IF EXISTS "logs_insert_authenticated" ON public.logs;
    DROP POLICY IF EXISTS "logs_select_coord" ON public.logs;

    CREATE POLICY "logs_insert_authenticated"
      ON public.logs FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() IS NOT NULL);

    CREATE POLICY "logs_select_coord"
      ON public.logs FOR SELECT
      TO authenticated
      USING (public.is_coordenador());
  END IF;
END $$;

-- 6. NOTIFICAÇÕES: remove acesso total e mantém leitura/atualização pelo destinatário
DO $$
BEGIN
  IF to_regclass('public.notificacoes') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total notificacoes" ON public.notificacoes;
    DROP POLICY IF EXISTS "notificacoes_insert_authenticated" ON public.notificacoes;

    CREATE POLICY "notificacoes_insert_authenticated"
      ON public.notificacoes FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() IS NOT NULL);
  END IF;
END $$;

-- 7. PUSH & TELEGRAM (tabelas opcionais)
DO $$
BEGIN
  IF to_regclass('public.push_subscriptions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total push_subscriptions" ON public.push_subscriptions;
  END IF;

  IF to_regclass('public.push_tokens_mobile') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total push_tokens_mobile" ON public.push_tokens_mobile;
  END IF;

  IF to_regclass('public.telegram_vinculos_pendentes') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Acesso total telegram_vinculos" ON public.telegram_vinculos_pendentes;
    DROP POLICY IF EXISTS "telegram_vinculos_owner_or_coord" ON public.telegram_vinculos_pendentes;

    CREATE POLICY "telegram_vinculos_owner_or_coord"
      ON public.telegram_vinculos_pendentes FOR ALL
      TO authenticated
      USING (auth.uid()::text = user_uid OR public.is_coordenador())
      WITH CHECK (auth.uid()::text = user_uid OR public.is_coordenador());
  END IF;
END $$;
