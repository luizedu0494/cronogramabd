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
