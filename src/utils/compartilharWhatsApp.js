import dayjs from 'dayjs';

export function compartilharAulaWhatsApp(aula) {
  const dataRef = aula?.start || aula?.dataInicio || new Date();
  const dataObj = dataRef?.toDate ? dayjs(dataRef.toDate()) : dayjs(dataRef);
  const dataFmt = dataObj.isValid() ? dataObj.format('dddd, DD/MM') : '';
  const dataUrl = dataObj.isValid() ? dataObj.format('YYYY-MM-DD') : '';
  const lab = aula?.laboratorioSelecionado || aula?.laboratorio || 'Laboratório';
  const horario = aula?.horarioSlotString || aula?.horarioSlot || '';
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
