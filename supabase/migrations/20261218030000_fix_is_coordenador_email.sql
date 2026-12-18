-- ==============================================================================
-- Fix: Permitir que is_coordenador() reconheça coordenadores autenticados no
-- Supabase Auth mesmo quando public.users.uid ainda é um UID legado (Firebase/usr_).
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.current_user_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT uid
  FROM public.users
  WHERE auth.uid() IS NOT NULL
    AND (
      uid = auth.uid()::text
      OR lower(trim(email)) = lower(trim(COALESCE(auth.jwt() ->> 'email', '')))
    )
  ORDER BY (uid = auth.uid()::text) DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_coordenador()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.users
      WHERE role = 'coordenador'
        AND (
          uid = auth.uid()::text
          OR lower(trim(email)) = lower(trim(COALESCE(auth.jwt() ->> 'email', '')))
        )
    );
$$;
