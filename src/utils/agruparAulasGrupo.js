export function agruparAulasPorGrupo(aulas = []) {
  const resultado = [];
  const porGrupo = new Map();

  for (const a of aulas || []) {
    if (!a?.grupo_id) {
      resultado.push({
        ...a,
        laboratorios: a?.laboratorio ? [a.laboratorio] : [],
        grupoIds: a?.id ? [a.id] : [],
      });
      continue;
    }

    const existente = porGrupo.get(a.grupo_id);
    if (!existente) {
      const novo = {
        ...a,
        laboratorios: a.laboratorio ? [a.laboratorio] : [],
        grupoIds: a.id ? [a.id] : [],
        cursos: Array.isArray(a.cursos) ? [...a.cursos] : [],
      };
      porGrupo.set(a.grupo_id, novo);
      resultado.push(novo);
    } else {
      if (a.laboratorio && !existente.laboratorios.includes(a.laboratorio)) {
        existente.laboratorios.push(a.laboratorio);
      }
      if (a.id && !existente.grupoIds.includes(a.id)) {
        existente.grupoIds.push(a.id);
      }
      if (Array.isArray(a.cursos)) {
        a.cursos.forEach((c) => {
          if (!existente.cursos.includes(c)) existente.cursos.push(c);
        });
      }
      if (a.status === 'pendente') {
        existente.status = 'pendente';
      }
    }
  }

  return resultado;
}

export function contarAulasUnicas(aulas = []) {
  const chaves = new Set();
  (aulas || []).forEach((a) => {
    chaves.add(a?.grupo_id || a?.id);
  });
  return chaves.size;
}

export function agruparLogsPorGrupo(logs = []) {
  const resultado = [];
  const porChave = new Map();

  for (const log of logs || []) {
    const item = log.aula || log.payload?.item || log.payload?.aula || log.payload || {};
    const grupoId = item?.grupo_id || log.grupo_id || null;
    const titulo = String(item?.assunto || item?.disciplina || item?.titulo || item?.title || '').trim().toLowerCase();
    const ts = log.timestamp ? new Date(log.timestamp) : (log.created_at ? new Date(log.created_at) : null);
    const minuto = ts && !Number.isNaN(ts.getTime()) ? Math.floor(ts.getTime() / 60000) : '';
    const lab = item?.laboratorioSelecionado || item?.laboratorio || log.laboratorio || '';

    const chave = grupoId
      ? `g:${grupoId}`
      : (titulo ? `t:${titulo}:${minuto}` : `id:${log.id}`);

    const existente = porChave.get(chave);
    if (!existente) {
      const novo = {
        ...log,
        aula: item,
        laboratorios: lab ? [lab] : [],
      };
      porChave.set(chave, novo);
      resultado.push(novo);
    } else if (lab && !existente.laboratorios.includes(lab)) {
      existente.laboratorios.push(lab);
    }
  }

  return resultado;
}
