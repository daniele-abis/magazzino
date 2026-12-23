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
    if (!per.has(k)) per.set(k, { chiave: k, barcode: c.barcode, codice: c.codice, descrizione: c.descrizione, unita: c.unita || 'confezioni', quantita: 0, persone: [] });
    const t = per.get(k);
    t.quantita += c.quantita;
    if (!t.persone.includes(c.persona)) t.persone.push(c.persona);
  }
  return [...per.values()].sort((a, b) => a.codice.localeCompare(b.codice) || a.descrizione.localeCompare(b.descrizione));
}

// Movimenti già su Google + quelli in attesa sul telefono, meno gli annullati. Il più recente per primo.
function unisciMovimenti(movimenti, coda) {
  const annullati = new Set(coda.filter((o) => o.tipo === 'annulla').map((o) => o.annulla));
  const arrivati = new Set(movimenti.map((m) => m.id));
  return movimenti
    .concat(coda.filter((o) => (o.tipo === 'carico' || o.tipo === 'scarico') && !arrivati.has(o.id)))
    .filter((m) => !annullati.has(m.id)).reverse();
}

// Giacenza con dentro anche ciò che è ancora in attesa. undefined = articolo mai inventariato.
function giacenza(barcode, giacenze, coda) {
  if (!(barcode in giacenze)) return undefined;
  const annullati = new Set(coda.filter((o) => o.tipo === 'annulla').map((o) => o.annulla));
  return coda.filter((o) => o.barcode === barcode && !annullati.has(o.id))
    .reduce((n, o) => n + (o.tipo === 'carico' ? o.quantita : o.tipo === 'scarico' ? -o.quantita : 0), giacenze[barcode]);
}

// Gli articoli FG si gestiscono in fogli, gli altri in confezioni intere (o bobine).
function unitaDi(a) {
  return a.unita || (a.um === 'FG' ? 'fogli' : 'confezioni');
}

// Giacenze minime già su Google + quelle impostate e ancora in attesa sul telefono. 0 = tolta.
function soglieCon(soglie, coda) {
  const tutte = { ...soglie };
  for (const o of coda) {
    if (o.tipo !== 'soglia') continue;
    if (o.quantita > 0) tutte[o.barcode] = { barcode: o.barcode, codice: o.codice, descrizione: o.descrizione, unita: o.unita, minima: o.quantita };
    else delete tutte[o.barcode];
  }
  return tutte;
}

// "340 fogli", ma solo "3" per le confezioni.
function conUnita(n, unita) {
  return unita === 'fogli' ? n + (Math.abs(n) === 1 ? ' foglio' : ' fogli') : String(n);
}

if (typeof module !== 'undefined') module.exports = { cerca, unisci, totali, chiave, unisciMovimenti, giacenza, soglieCon, unitaDi, conUnita };
