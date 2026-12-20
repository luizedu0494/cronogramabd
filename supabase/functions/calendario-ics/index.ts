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

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } });
  }

  try {
    const url = new URL(req.url);
    const cursoFiltro = url.searchParams.get('curso');
    const turnoFiltro = url.searchParams.get('turno');

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey);

    const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // Consulta estritamente pública (LGPD): sem professor_nome nem dados pessoais
    const { data: aulas, error } = await supabase
      .from('aulas')
      .select('id, assunto, laboratorio, horario_slot, data_inicio, data_fim, aula_cursos(curso)')
      .eq('status', 'aprovada')
      .gte('data_inicio', ontem)
      .order('data_inicio', { ascending: true })
      .limit(500);

    if (error) {
      return new Response('Erro ao gerar calendário', { status: 500 });
    }

    const linhas = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CronoLab CESMAC//Agenda Publica//PT',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:CronoLab CESMAC',
    ];

    for (const a of aulas || []) {
      const cursos = Array.isArray((a as any).aula_cursos)
        ? (a as any).aula_cursos.map((c: any) => c.curso).filter(Boolean)
        : [];
      if (cursoFiltro && !cursos.includes(cursoFiltro)) continue;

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

      const dtStart = formatIcsDate(a.data_inicio);
      const dtEnd = a.data_fim
        ? formatIcsDate(a.data_fim)
        : formatIcsDate(new Date(new Date(a.data_inicio).getTime() + 2 * 60 * 60 * 1000).toISOString());

      linhas.push(
        'BEGIN:VEVENT',
        `UID:cronolab-${a.id}@cesmac.edu.br`,
        `DTSTAMP:${formatIcsDate(new Date().toISOString())}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${escapeIcs(`${a.assunto} (${a.laboratorio})`)}`,
        `LOCATION:${escapeIcs(a.laboratorio)}`,
        `DESCRIPTION:${escapeIcs(`Horário: ${a.horario_slot || ''} | Cursos: ${cursos.join(', ') || 'Geral'}`)}`,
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
