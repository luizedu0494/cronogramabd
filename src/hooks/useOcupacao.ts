import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../supabaseConfig';

export interface ItemOcupacao {
  laboratorio: string;
  origem: 'aula_aprovada' | 'aula_pendente' | 'evento' | 'periodo_sem_atividade' | 'laboratorio_inativo';
  id: string;
  titulo: string;
  status: string;
  professor_nome?: string | null;
  bloqueia: boolean;
}

/**
 * R6 / R11: Consulta ocupação real dos laboratórios no Supabase para uma janela de data/horário.
 */
export function useOcupacao(inicioISO?: string | null, fimISO?: string | null, ignorarAulaId?: string | null) {
  const enabled = Boolean(inicioISO && fimISO);

  const query = useQuery({
    queryKey: ['ocupacao_labs', inicioISO, fimISO, ignorarAulaId || null],
    enabled,
    staleTime: 10 * 1000,
    queryFn: async (): Promise<ItemOcupacao[]> => {
      const { data, error } = await supabase.rpc('listar_ocupacao_periodo', {
        p_inicio: inicioISO,
        p_fim: fimISO,
        p_ignorar_aula: ignorarAulaId || null,
      });

      if (error) {
        console.warn('Erro ao consultar ocupação no banco:', error.message);
        throw error;
      }
      return data || [];
    },
  });

  const ocupacaoPorLab = useMemo(() => {
    const mapa = new Map<string, ItemOcupacao[]>();
    for (const item of query.data || []) {
      const chave = item.laboratorio.trim().toLowerCase();
      const lista = mapa.get(chave) ?? [];
      lista.push(item);
      mapa.set(chave, lista);
    }
    return mapa;
  }, [query.data]);

  const verificarLaboratorio = async (labNome: string, inicio: string, fim: string, ignorarId?: string | null) => {
    const { data, error } = await supabase.rpc('laboratorio_ocupado', {
      p_lab: labNome,
      p_inicio: inicio,
      p_fim: fim,
      p_ignorar_aula: ignorarId || null,
    });
    if (error) throw error;
    return (data || []) as ItemOcupacao[];
  };

  return {
    itens: query.data || [],
    ocupacaoPorLab,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    verificarLaboratorio,
  };
}
