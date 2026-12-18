import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabaseConfig';

export interface ProfessorRegistro {
  id: string;
  nome: string;
  email?: string | null;
  telefone?: string | null;
  observacao?: string | null;
  ativo: boolean;
  pendente_aprovacao: boolean;
}

/**
 * R1 / R8: Lê professores do Supabase (somente para usuários autenticados — Decisão #3).
 */
export function useProfessores(enabled = true) {
  const query = useQuery({
    queryKey: ['professores'],
    enabled,
    staleTime: 60 * 1000,
    queryFn: async (): Promise<ProfessorRegistro[]> => {
      const { data, error } = await supabase
        .from('professores')
        .select('id, nome, email, telefone, observacao, ativo, pendente_aprovacao')
        .order('nome', { ascending: true });

      if (error) {
        console.warn('Erro ao carregar professores:', error.message);
        return [];
      }
      return data || [];
    },
  });

  const todos = query.data || [];

  const { ativos, pendentes } = useMemo(() => ({
    ativos: todos.filter((p) => p.ativo),
    pendentes: todos.filter((p) => p.pendente_aprovacao),
  }), [todos]);

  const sugerirProfessor = async (nome: string): Promise<ProfessorRegistro> => {
    const { data, error } = await supabase.rpc('sugerir_professor', { p_nome: nome.trim() });
    if (error) throw error;
    await query.refetch();
    return data as ProfessorRegistro;
  };

  return {
    todos,
    ativos,
    pendentes,
    isLoading: query.isLoading,
    refetch: query.refetch,
    sugerirProfessor,
  };
}
