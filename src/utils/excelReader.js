import ExcelJS from 'exceljs';
import Papa from 'papaparse';

function formatarCelula(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toLocaleDateString('pt-BR');
  if (typeof val === 'object') {
    if (val.result !== undefined) return formatarCelula(val.result);
    if (val.text !== undefined) return String(val.text).trim();
    if (Array.isArray(val.richText)) {
      return val.richText.map((part) => part?.text ?? '').join('').trim();
    }
  }
  return String(val).trim();
}

/**
 * Lê arquivos .xlsx (via ExcelJS) ou .csv (via PapaParse) como matrizes de texto por aba.
 */
export async function lerPlanilhaComoMatrizes(file) {
  const nome = (file?.name || '').toLowerCase();

  if (nome.endsWith('.csv')) {
    const texto = await file.text();
    const parsed = Papa.parse(texto, { skipEmptyLines: true });
    const rows = (parsed.data || []).map((row) => row.map(formatarCelula));
    return [{ sheetName: 'CSV', rows }];
  }

  if (nome.endsWith('.xls') && !nome.endsWith('.xlsx')) {
    throw new Error('Formato .xls antigo não é suportado. Salve a planilha como .xlsx ou .csv.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  return workbook.worksheets.map((ws) => {
    const rows = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const valores = Array.isArray(row.values) ? row.values.slice(1).map(formatarCelula) : [];
      if (valores.some(Boolean)) {
        rows.push(valores);
      }
    });
    return { sheetName: ws.name || 'Planilha', rows };
  });
}

/**
 * Lê arquivos .xlsx ou .csv como lista de objetos indexados pelo cabeçalho da 1ª linha de cada aba.
 */
export async function lerPlanilhaComoObjetos(file) {
  const abas = await lerPlanilhaComoMatrizes(file);
  return abas.map(({ sheetName, rows }) => {
    if (rows.length < 2) return { sheetName, rows: [] };
    const headers = rows[0].map((h, idx) => h || `Coluna_${idx + 1}`);
    const objetos = rows.slice(1).map((linha) => {
      const obj = {};
      headers.forEach((header, idx) => {
        obj[header] = linha[idx] ?? '';
      });
      return obj;
    });
    return { sheetName, rows: objetos };
  });
}
