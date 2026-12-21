import dayjs from 'dayjs';
import { toast } from 'sonner';

const MAX_WA_URL_TEXT = 1500;

function enviarTextoWhatsApp(texto) {
  if (navigator.share) {
    return navigator.share({ text: texto }).catch(() => {});
  }
  if (texto.length > MAX_WA_URL_TEXT) {
    navigator.clipboard?.writeText(texto).catch(() => {});
    toast.info('Texto longo copiado! Cole diretamente no WhatsApp.');
    window.open('https://wa.me/', '_blank', 'noopener,noreferrer');
    return undefined;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  return undefined;
}

export function compartilharAulaWhatsApp(aula) {
  const dataRef = aula?.start || aula?.dataInicio || new Date();
  const dataObj = dataRef?.toDate ? dayjs(dataRef.toDate()) : dayjs(dataRef);
  const dataFmt = dataObj.isValid() ? dataObj.format('dddd, DD/MM') : '';
  const dataUrl = dataObj.isValid() ? dataObj.format('YYYY-MM-DD') : '';
  const lab = aula?.laboratorioSelecionado || aula?.laboratorio || 'Laboratório';
  const horario = aula?.horarioSlotString || aula?.horarioSlot || aula?.horario || '';
  const titulo = aula?.title || aula?.assunto || 'Aula prática';

  const aulaParam = aula?.id ? `${dataUrl ? '&' : '?'}aula=${encodeURIComponent(aula.id)}` : '';

  const texto =
    `📅 *${titulo}*\n` +
    `🧪 ${lab}\n` +
    (dataFmt ? `🗓 ${dataFmt}${horario ? ` · ${horario}` : ''}\n` : '') +
    `Veja no CronoLab: ${window.location.origin}/#/calendario${dataUrl ? `?date=${dataUrl}` : ''}${aulaParam}`;

  return enviarTextoWhatsApp(texto);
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

  return enviarTextoWhatsApp(texto);
}

export function compartilharEventoWhatsApp(evento) {
  const dataIni = evento?.start || evento?.data_inicio || new Date();
  const dataFim = evento?.end || evento?.data_fim;
  const dIni = dataIni?.toDate ? dayjs(dataIni.toDate()) : dayjs(dataIni);
  const dFim = dataFim ? (dataFim?.toDate ? dayjs(dataFim.toDate()) : dayjs(dataFim)) : null;

  const dataFmt = dIni.isValid() ? dIni.format('dddd, DD/MM') : '';
  const dataUrl = dIni.isValid() ? dIni.format('YYYY-MM-DD') : '';
  const horaIni = dIni.isValid() ? dIni.format('HH:mm') : '';
  const horaFim = dFim && dFim.isValid() ? dFim.format('HH:mm') : '';
  const horario = horaIni && horaFim ? `${horaIni} – ${horaFim}` : horaIni;
  const lab = evento?.laboratorio || 'Todos os laboratórios';
  const tipo = evento?.tipo || 'Evento';
  const titulo = evento?.titulo || evento?.title || 'Evento';

  const texto =
    `🛠️ *${titulo}* (${tipo})\n` +
    `🧪 ${lab}\n` +
    (dataFmt ? `🗓 ${dataFmt}${horario ? ` · ${horario}` : ''}\n` : '') +
    `Veja no CronoLab: ${window.location.origin}/#/calendario${dataUrl ? `?date=${dataUrl}` : ''}`;

  return enviarTextoWhatsApp(texto);
}

export function compartilharSelecionadosWhatsApp(aulasSelecionadas = [], eventosSelecionados = []) {
  const itens = [
    ...aulasSelecionadas.map((a) => {
      const d = dayjs(a.start || a.dataInicio || a.data_inicio);
      const lab = a.laboratorioSelecionado || a.laboratorio || 'Lab';
      const hora = a.horario || a.horarioSlot || (d.isValid() ? d.format('HH:mm') : '');
      const titulo = a.title || a.assunto || 'Aula';
      return {
        ts: d.isValid() ? d.valueOf() : 0,
        linha: `📅 ${d.isValid() ? d.format('DD/MM') : ''} · ${hora} — *${titulo}* (${lab})`,
      };
    }),
    ...eventosSelecionados.map((ev) => {
      const d = dayjs(ev.start || ev.data_inicio);
      const lab = ev.laboratorio || 'Todos os labs';
      const hora = d.isValid() ? d.format('HH:mm') : '';
      const titulo = ev.titulo || ev.title || 'Evento';
      return {
        ts: d.isValid() ? d.valueOf() : 0,
        linha: `🛠️ ${d.isValid() ? d.format('DD/MM') : ''} · ${hora} — *${titulo}* (${ev.tipo || 'Evento'} · ${lab})`,
      };
    }),
  ].sort((a, b) => a.ts - b.ts);

  const texto =
    `📋 *CronoLab — Itens Selecionados (${itens.length})*\n\n` +
    itens.map((i) => i.linha).join('\n') +
    `\n\nAcesse: ${window.location.origin}/#/calendario`;

  return enviarTextoWhatsApp(texto);
}
