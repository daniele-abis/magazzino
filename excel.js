// Crea un file Excel (.xlsx) con un solo foglio, senza librerie esterne.
// Un .xlsx è uno zip di file XML; qui lo zip è "senza compressione".

function creaExcel(righe, larghezze) {
  const xml = (t) => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const testa = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const cella = (v, c, r) => {
    const ref = String.fromCharCode(65 + c) + (r + 1), stile = r === 0 ? ' s="1"' : '';
    return typeof v === 'number' ? `<c r="${ref}"${stile}><v>${v}</v></c>`
      : `<c r="${ref}"${stile} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  };
  const file = {
    '[Content_Types].xml': testa + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': testa + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': testa + `<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets><sheet name="Conteggio" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': testa + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': testa + `<styleSheet xmlns="${ns}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': testa + `<worksheet xmlns="${ns}"><cols>${larghezze.map((l, i) => `<col min="${i + 1}" max="${i + 1}" width="${l}" customWidth="1"/>`).join('')}</cols><sheetData>${righe.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cella(v, c, i)).join('')}</row>`).join('')}</sheetData></worksheet>`,
  };
  return zip(file);
}

function zip(file) {
  const enc = new TextEncoder(), pezzi = [], indice = [];
  let pos = 0;
  const num = (v, n) => Uint8Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255);
  const metti = (dove, ...p) => { for (const x of p) dove.push(x); };
  for (const [nome, testo] of Object.entries(file)) {
    const n = enc.encode(nome), d = enc.encode(testo);
    // versione, opzioni, metodo (0 = nessuna compressione), ora, data (1/1/2026), controllo, dimensioni, lunghezza nome, extra
    const comune = [num(20, 2), num(0x800, 2), num(0, 2), num(0, 2), num(0x5c21, 2), num(crc32(d), 4), num(d.length, 4), num(d.length, 4), num(n.length, 2), num(0, 2)];
    metti(pezzi, num(0x04034b50, 4), ...comune, n, d);
    metti(indice, num(0x02014b50, 4), num(20, 2), ...comune, num(0, 2), num(0, 2), num(0, 2), num(0, 4), num(pos, 4), n);
    pos += 30 + n.length + d.length;
  }
  const lung = indice.reduce((s, x) => s + x.length, 0), quanti = Object.keys(file).length;
  return new Blob([...pezzi, ...indice, num(0x06054b50, 4), num(0, 4), num(quanti, 2), num(quanti, 2), num(lung, 4), num(pos, 4), num(0, 2)],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function crc32(d) {
  let c = -1;
  for (const b of d) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); }
  return (c ^ -1) >>> 0;
}

if (typeof module !== 'undefined') module.exports = { creaExcel };
