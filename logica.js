// Ricerca e somme. Niente schermo né rete: si provano anche da strumenti/prova.js.

function semplifica(t) {
  return String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// Ogni parola deve comparire in codice, descrizione, barcode o fornitore.
function cerca(articoli, testo) {
  const parole = semplifica(testo).split(/\s+/).filter(Boolean);
  if (!parole.length) return [];
  return articoli.filter((a) => {
    const tutto = semplifica([a.codice, a.descrizione, a.barcode, a.fornitore].join(' '));
    return parole.every((p) => tutto.includes(p));
  });
}

// Conteggi già su Google + quelli ancora in attesa sul telefono, meno gli annullati.
function unisci(conteggi, coda, inventario) {
  const annullati = new Set(coda.filter((o) => o.tipo === 'annulla').map((o) => o.annulla));
  const arrivati = new Set(conteggi.map((c) => c.id));
  return conteggi
    .concat(coda.filter((o) => o.tipo === 'conta' && o.inventario === inventario && !arrivati.has(o.id)))
    .filter((c) => !annullati.has(c.id));
}

// I materiali scritti a mano non hanno barcode: si riconoscono dalla descrizione.
function chiave(c) {
  return c.barcode || 'a mano: ' + semplifica(c.descrizione).trim();
}

// Una riga per articolo, con il totale e chi ha contato.
function totali(conteggi) {
  const per = new Map();
  for (const c of conteggi) {
    const k = chiave(c);
    if (!per.has(k)) per.set(k, { chiave: k, barcode: c.barcode, codice: c.codice, descrizione: c.descrizione, quantita: 0, persone: [] });
    const t = per.get(k);
    t.quantita += c.quantita;
    if (!t.persone.includes(c.persona)) t.persone.push(c.persona);
  }
  return [...per.values()].sort((a, b) => a.codice.localeCompare(b.codice) || a.descrizione.localeCompare(b.descrizione));
}

if (typeof module !== 'undefined') module.exports = { cerca, unisci, totali, chiave };
