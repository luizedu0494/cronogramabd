import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseConfig';
import { Aula } from '../types';

export interface DateFilterOption {
  field: string;
  start: string;
  end: string;
}

export interface UseFetchAulasOptions {
  limitCount?: number | null;
  statusFilter?: string | null;
  authorFilter?: string | null;
  dateFilter?: DateFilterOption | null;
  orderByField?: string;
  orderByDirection?: 'asc' | 'desc';
}

export interface UseFetchAulasReturn {
  aulas: Aula[];
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
}

const useFetchAulas = (options: UseFetchAulasOptions = {}): UseFetchAulasReturn => {
  const {
    limitCount = null,
    statusFilter = null,
    authorFilter = null,
    dateFilter = null,
    orderByField = 'created_at',
    orderByDirection = 'desc',
  } = options;

  const [aulas, setAulas] = useState<Aula[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAulas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const selectCols = session?.user
        ? '*'
        : 'id, assunto, tipo_atividade, laboratorio, laboratorio_id, horario_slot, data_inicio, data_fim, status, is_revisao, tipo_revisao, tipo_revisao_label, is_prova, liga, observacoes, origem, created_at, updated_at';
      let query = supabase.from('aulas').select(selectCols);

      if (statusFilter) {
        query = query.eq('status', statusFilter);
      }

      if (authorFilter) {
        query = query.eq('proposto_por_uid', authorFilter);
      }

      if (dateFilter && dateFilter.field && dateFilter.start && dateFilter.end) {
        const campoDate = dateFilter.field === 'dataInicio' ? 'data_inicio' : dateFilter.field;
        query = query.gte(campoDate, dateFilter.start).lte(campoDate, dateFilter.end);
      }

      const campoOrder = orderByField === 'dataCriacao' ? 'created_at' : orderByField;
      query = query.order(campoOrder, { ascending: orderByDirection === 'asc' });

      if (limitCount) {
        query = query.limit(limitCount);
      }

      const { data, error: sbError } = await query;

      if (sbError) throw sbError;

      const aulasList: Aula[] = (data || []).map(item => ({
        id: item.id,
        titulo: item.assunto || item.titulo || 'Sem título',
        disciplina: item.assunto || '',
        professor: item.proposto_por_nome || '',
        autorNome: item.proposto_por_nome || item.autor_nome || '',
        laboratorio: item.laboratorio || '',
        status: item.status || 'aprovada',
        curso: Array.isArray(item.cursos) ? item.cursos.join(', ') : (item.curso || ''),
        cursos: item.cursos || [],
        turma: '',
        dataInicio: item.data_inicio || item.start || null,
        dataFim: item.data_fim || item.end || null,
        criadoEm: item.created_at || null,
        ...item,
      })) as Aula[];

      setAulas(aulasList);
    } catch (err: any) {
      console.error('Erro ao buscar aulas:', err);
      setError('Não foi possível carregar as aulas.');
    } finally {
      setLoading(false);
    }
  }, [limitCount, statusFilter, authorFilter, dateFilter, orderByField, orderByDirection]);

  useEffect(() => {
    fetchAulas();
  }, [fetchAulas]);

  return { aulas, loading, error, refetch: fetchAulas };
};

export default useFetchAulas;
