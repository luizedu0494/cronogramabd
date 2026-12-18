import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabaseConfig';
import { LISTA_LABORATORIOS, TIPOS_LABORATORIO } from '../constants/laboratorios';

export interface LaboratorioRegistro {
  id: number | string;
  dbId?: number;
  slug: string;
  name: string;
  tipo: string;
  sigla?: string | null;
  ordem: number;
  ativo: boolean;
  ativo_ate?: string | null;
  motivo?: string | null;
}

export interface TipoLaboratorioRegistro {
  id: string;
  name: string;
  ordem: number;
}

function mapFallbackLabs(): LaboratorioRegistro[] {
  return LISTA_LABORATORIOS.map((lab, idx) => ({
    id: lab.id,
    slug: lab.id,
    name: lab.name,
    tipo: lab.tipo,
    ordem: idx + 1,
    ativo: true,
  }));
}

function mapFallbackTipos(): TipoLaboratorioRegistro[] {
  return TIPOS_LABORATORIO.map((t, idx) => ({
    id: t.id,
    name: t.name,
    ordem: idx + 1,
  }));
}

/**
 * R1 / R3 / R4: Lê laboratórios e tipos do banco (Supabase) com fallback offline
 * para LISTA_LABORATORIOS até a migração completa dos componentes.
 */
export function useLaboratorios() {
  const labsQuery = useQuery({
    queryKey: ['laboratorios'],
    staleTime: 60 * 1000,
    queryFn: async (): Promise<LaboratorioRegistro[]> => {
      const { data, error } = await supabase
        .from('laboratorios')
        .select('id, slug, name, tipo, sigla, ordem, ativo, ativo_ate, motivo')
        .order('ordem', { ascending: true })
        .order('name', { ascending: true });

      if (error || !data || data.length === 0) {
        if (error) {
          console.warn('Fallback para LISTA_LABORATORIOS:', error.message);
        }
        return mapFallbackLabs();
      }

      return data.map((row) => ({
        id: row.slug || String(row.id),
        dbId: row.id,
        slug: row.slug || String(row.id),
        name: row.name,
        tipo: row.tipo,
        sigla: row.sigla,
        ordem: row.ordem ?? 0,
        ativo: Boolean(row.ativo),
        ativo_ate: row.ativo_ate,
        motivo: row.motivo,
      }));
    },
  });

  const tiposQuery = useQuery({
    queryKey: ['tipos_laboratorio'],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<TipoLaboratorioRegistro[]> => {
      const { data, error } = await supabase
        .from('tipos_laboratorio')
        .select('id, name, ordem')
        .order('ordem', { ascending: true });

      if (error || !data || data.length === 0) {
        return mapFallbackTipos();
      }
      return data;
    },
  });

  const todos = labsQuery.data ?? mapFallbackLabs();
  const tipos = tiposQuery.data ?? mapFallbackTipos();

  const derivados = useMemo(() => {
    const hoje = new Date().toISOString().slice(0, 10);
    const ativos = todos.filter(
      (lab) => lab.ativo && (!lab.ativo_ate || lab.ativo_ate >= hoje)
    );

    const porNome = new Map<string, LaboratorioRegistro>();
    const porId = new Map<number, LaboratorioRegistro>();
    const porSlug = new Map<string, LaboratorioRegistro>();
    const porTipo = new Map<string, LaboratorioRegistro[]>();

    for (const lab of todos) {
      porNome.set(lab.name.trim().toLowerCase(), lab);
      if (typeof lab.dbId === 'number') porId.set(lab.dbId, lab);
      porSlug.set(lab.slug, lab);
      const grupo = porTipo.get(lab.tipo) ?? [];
      grupo.push(lab);
      porTipo.set(lab.tipo, grupo);
    }

    return { ativos, porNome, porId, porSlug, porTipo };
  }, [todos]);

  return {
    todos,
    ativos: derivados.ativos,
    tipos,
    porNome: derivados.porNome,
    porId: derivados.porId,
    porSlug: derivados.porSlug,
    porTipo: derivados.porTipo,
    isLoading: labsQuery.isLoading || tiposQuery.isLoading,
    refetch: async () => {
      await Promise.all([labsQuery.refetch(), tiposQuery.refetch()]);
    },
  };
}
