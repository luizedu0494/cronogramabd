import dayjs from 'dayjs';

export function compartilharAulaWhatsApp(aula) {
  const dataRef = aula?.start || aula?.dataInicio || new Date();
  const dataObj = dataRef?.toDate ? dayjs(dataRef.toDate()) : dayjs(dataRef);
  const dataFmt = dataObj.isValid() ? dataObj.format('dddd, DD/MM') : '';
  const dataUrl = dataObj.isValid() ? dataObj.format('YYYY-MM-DD') : '';
  const lab = aula?.laboratorioSelecionado || aula?.laboratorio || 'Laboratório';
  const horario = aula?.horarioSlotString || aula?.horarioSlot || aula?.horario || '';
  const titulo = aula?.title || aula?.assunto || 'Aula prática';

  const texto =
    `📅 *${titulo}*\n` +
    `🧪 ${lab}\n` +
    (dataFmt ? `🗓 ${dataFmt}${horario ? ` · ${horario}` : ''}\n` : '') +
    `Veja no CronoLab: ${window.location.origin}/#/calendario${dataUrl ? `?date=${dataUrl}` : ''}`;

  if (navigator.share) {
    return navigator.share({ text: texto }).catch(() => {});
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  return undefined;
}

export function compartilharSemanaWhatsApp(aulas = [], dataBase) {
  const inicio = dayjs(dataBase || new Date()).startOf('week');
  const fim = inicio.endOf('week');
  const aulasSemana = (aulas || [])
    .filter((a) => {
      const d = dayjs(a.start || a.dataInicio);
      return d.isValid() && !d.isBefore(inicio, 'day') && !d.isAfter(fim, 'day');
    })
    .sort((a, b) => dayjs(a.start || a.dataInicio).diff(dayjs(b.start || b.dataInicio)));

  const porDia = {};
  aulasSemana.forEach((a) => {
    const chave = dayjs(a.start || a.dataInicio).format('ddd DD/MM');
    if (!porDia[chave]) porDia[chave] = [];
    const lab = a.laboratorioSelecionado || a.laboratorio || 'Lab';
    const hora = a.horario || a.horarioSlot || dayjs(a.start || a.dataInicio).format('HH:mm');
    const titulo = a.title || a.assunto || 'Aula';
    porDia[chave].push(`  • ${hora} — ${titulo} (${lab})`);
  });

  const corpo =
    Object.keys(porDia).length === 0
      ? 'Nenhuma aula agendada nesta semana.'
      : Object.entries(porDia)
          .map(([dia, itens]) => `*${dia}*\n${itens.join('\n')}`)
          .join('\n\n');

  const texto =
    `📅 *Cronograma da Semana (${inicio.format('DD/MM')} – ${fim.format('DD/MM')})*\n\n` +
    `${corpo}\n\n` +
    `Acesse: ${window.location.origin}/#/calendario?date=${inicio.format('YYYY-MM-DD')}`;

  if (navigator.share) {
    return navigator.share({ text: texto }).catch(() => {});
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  return undefined;
}
