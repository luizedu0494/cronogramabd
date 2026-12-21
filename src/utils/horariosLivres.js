import dayjs from 'dayjs';
import { BLOCOS_HORARIO } from '../constants/horarios';

export function isBlocoOcupado(dia, labName, bloco, aulas = [], eventos = []) {
  if (!dia || !labName || !bloco?.value) return false;
  const d = dayjs(dia).startOf('day');
  const [iniStr, fimStr] = bloco.value.split('-');
  const [hI, mI] = (iniStr || '07:00').split(':').map(Number);
  const [hF, mF] = (fimStr || '09:10').split(':').map(Number);
  const blocoIni = d.hour(hI).minute(mI).second(0);
  const blocoFim = d.hour(hF).minute(mF).second(0);

  const temAula = (aulas || []).some((a) => {
    if (a.laboratorio !== labName) return false;
    const aIni = dayjs(a.start || a.data_inicio);
    if (!aIni.isSame(d, 'day')) return false;
    if (a.horario_slot === bloco.value) return true;
    const aFim = a.end || a.data_fim ? dayjs(a.end || a.data_fim) : aIni.add(2, 'hour');
    return aIni.isBefore(blocoFim) && aFim.isAfter(blocoIni);
  });
  if (temAula) return true;

  const temEvento = (eventos || []).some((ev) => {
    if (ev.laboratorio && ev.laboratorio !== 'Todos' && ev.laboratorio !== labName) return false;
    const evIni = dayjs(ev.start || ev.data_inicio);
    const evFim = dayjs(ev.end || ev.data_fim || ev.start || ev.data_inicio);
    return evIni.isBefore(blocoFim) && evFim.isAfter(blocoIni);
  });
  return temEvento;
}

export function getBlocosLivresLab(dia, labName, aulas = [], eventos = []) {
  return BLOCOS_HORARIO.filter((b) => !isBlocoOcupado(dia, labName, b, aulas, eventos));
}
