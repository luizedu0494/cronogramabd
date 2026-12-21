import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.7.1';

function formatIcsDate(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcs(text: string): string {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

// RFC 5545: dobra linhas com mais de 75 octetos UTF-8 sem quebrar caracteres multi-byte
function foldIcsLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > 75) {
      out.push(cur);
      cur = ' ';
      bytes = 1;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n');
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });
  }

  try {
    const url = new URL(req.url);
    const cursoFiltro = url.searchParams.get('curso');
    const turnoFiltro = url.searchParams.get('turno');
    const labFiltro = url.searchParams.get('lab');
    const alarmeRaw = Number(url.searchParams.get('alarme'));
    const alarmeMin = Number.isFinite(alarmeRaw) && alarmeRaw >= 5 ? Math.min(Math.round(alarmeRaw), 1440) : 0;

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey);

    const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // Consulta estritamente pública (LGPD): sem professor_nome nem dados pessoais.
    // Quando ?curso= é informado, filtra via !inner join antes do limit.
    const selectStr = cursoFiltro
      ? 'id, assunto, laboratorio, horario_slot, data_inicio, data_fim, updated_at, grupo_id, aula_cursos!inner(curso)'
      : 'id, assunto, laboratorio, horario_slot, data_inicio, data_fim, updated_at, grupo_id, aula_cursos(curso)';

    let query = supabase
      .from('aulas')
      .select(selectStr)
      .eq('status', 'aprovada')
      .gte('data_inicio', ontem);

    if (cursoFiltro) {
      query = query.eq('aula_cursos.curso', cursoFiltro);
    }
    if (labFiltro) {
      query = query.eq('laboratorio', labFiltro);
    }

    const { data: aulas, error } = await query
      .order('data_inicio', { ascending: true })
      .limit(500);

    if (error) {
      return new Response('Erro ao gerar calendário', { status: 500 });
    }

    const calSuffix = [cursoFiltro, labFiltro, turnoFiltro].filter(Boolean).join(' · ');
    const calName = calSuffix ? `CronoLab — ${calSuffix}` : 'CronoLab CESMAC';

    const linhas = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CronoLab CESMAC//Agenda Publica//PT',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      foldIcsLine(`X-WR-CALNAME:${escapeIcs(calName)}`),
      'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
      'X-PUBLISHED-TTL:PT1H',
    ];

    const aulasAgrupadas: any[] = [];
    const gruposVistos = new Map<string, any>();

    for (const a of aulas || []) {
      const cursos = Array.isArray((a as any).aula_cursos)
        ? (a as any).aula_cursos.map((c: any) => c.curso).filter(Boolean)
        : [];

      if (turnoFiltro && a.data_inicio) {
        const hora = Number(
          new Date(a.data_inicio).toLocaleTimeString('pt-BR', {
            timeZone: 'America/Maceio',
            hourCycle: 'h23',
            hour: '2-digit',
          })
        );
        const turnoItem = hora < 12 ? 'matutino' : hora < 18 ? 'vespertino' : 'noturno';
        if (turnoItem !== turnoFiltro) continue;
      }

      const gId = !labFiltro ? (a as any).grupo_id : null;
      if (gId && gruposVistos.has(gId)) {
        const rep = gruposVistos.get(gId);
        if (a.laboratorio && !rep._labs.includes(a.laboratorio)) rep._labs.push(a.laboratorio);
        cursos.forEach((c: string) => { if (!rep._cursos.includes(c)) rep._cursos.push(c); });
        continue;
      }

      const item = { ...a, _labs: a.laboratorio ? [a.laboratorio] : [], _cursos: cursos };
      if (gId) gruposVistos.set(gId, item);
      aulasAgrupadas.push(item);
    }

    for (const a of aulasAgrupadas) {
      const cursos = a._cursos;
      const labsStr = a._labs.join(', ');

      const dtStart = formatIcsDate(a.data_inicio);
      const dtEnd = a.data_fim
        ? formatIcsDate(a.data_fim)
        : formatIcsDate(new Date(new Date(a.data_inicio).getTime() + 2 * 60 * 60 * 1000).toISOString());
      const dtMod = formatIcsDate(a.updated_at || a.data_inicio);

      linhas.push(
        'BEGIN:VEVENT',
        `UID:cronolab-${a.grupo_id && !labFiltro ? a.grupo_id : a.id}@cesmac.edu.br`,
        `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
        `LAST-MODIFIED:${dtMod}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        'STATUS:CONFIRMED',
        ...(cursos.length > 0 ? [foldIcsLine(`CATEGORIES:${cursos.map(escapeIcs).join(',')}`)] : []),
        foldIcsLine(`SUMMARY:${escapeIcs(`${a.assunto} (${labsStr})`)}`),
        foldIcsLine(`LOCATION:${escapeIcs(labsStr)}`),
        foldIcsLine(`DESCRIPTION:${escapeIcs(`Horário: ${a.horario_slot || ''} | Cursos: ${cursos.join(', ') || 'Geral'}`)}`)
      );

      if (alarmeMin > 0) {
        linhas.push(
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcs(`Lembrete: ${a.assunto} (${a.laboratorio})`)}`,
          `TRIGGER:-PT${alarmeMin}M`,
          'END:VALARM'
        );
      }

      linhas.push('END:VEVENT');
    }

    // Feriados e períodos sem atividade como eventos de dia inteiro
    const { data: periodos } = await supabase
      .from('periodos_sem_atividade')
      .select('id, descricao, tipo, data_inicio, data_fim')
      .gte('data_fim', ontem.slice(0, 10))
      .limit(100);

    for (const p of periodos || []) {
      const iniStr = String(p.data_inicio || '').slice(0, 10).replace(/-/g, '');
      const fimDt = new Date(p.data_fim || p.data_inicio);
      fimDt.setUTCDate(fimDt.getUTCDate() + 1);
      const fimStr = fimDt.toISOString().slice(0, 10).replace(/-/g, '');
      if (!iniStr || !fimStr) continue;

      linhas.push(
        'BEGIN:VEVENT',
        `UID:cronolab-periodo-${p.id}@cesmac.edu.br`,
        `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
        `DTSTART;VALUE=DATE:${iniStr}`,
        `DTEND;VALUE=DATE:${fimStr}`,
        'TRANSP:TRANSPARENT',
        foldIcsLine(`SUMMARY:${escapeIcs(`[${p.tipo || 'Sem Atividade'}] ${p.descricao || 'Período sem atividade'}`)}`),
        'END:VEVENT'
      );
    }

    linhas.push('END:VCALENDAR');

    return new Response(linhas.join('\r\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Cache-Control': 'public, max-age=900',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch {
    return new Response('Erro interno', { status: 500 });
  }
});
