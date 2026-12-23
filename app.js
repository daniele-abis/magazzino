const $ = (id) => document.getElementById(id);

// Tutto quello che serve resta anche sul telefono, così si conta anche senza rete.
const memoria = {
  leggi(nome, base) { try { return JSON.parse(localStorage.getItem('magazzino.' + nome)) ?? base; } catch { return base; } },
  scrivi(nome, valore) { localStorage.setItem('magazzino.' + nome, JSON.stringify(valore)); },
};
const S = {};
for (const [n, base] of Object.entries({ codice: '', persona: '', inventario: '', versione: '', articoli: [], conteggi: [], coda: [] })) S[n] = memoria.leggi(n, base);
function salva(nome, valore) { S[nome] = valore; memoria.scrivi(nome, valore); }

let aperto = null;      // articolo nella scheda
let inCorso = false;    // invio in corso
let senzaRete = false;

// ---------- Rete ----------

async function chiama(dati) {
  const attesa = new AbortController();
  const timer = setTimeout(() => attesa.abort(), 60000);
  try {
    const r = await fetch(window.CONFIG.API_URL, { method: 'POST', body: JSON.stringify(dati), signal: attesa.signal });
    const j = await r.json();
    if (!j.ok) throw Object.assign(new Error(j.errore), { tipo: j.tipo || 'SERVIZIO' });
    return j;
  } finally { clearTimeout(timer); }
}

async function sincronizza() {
  if (inCorso || !S.codice) return;
  inCorso = true;
  mostraStato();
  try {
    do {
      const mandate = S.coda.slice(0, 50);
      const r = await chiama({ azione: 'sincronizza', codice: S.codice, versioneLista: S.versione, operazioni: mandate });
      const ids = new Set(mandate.map((o) => o.id));
      salva('coda', S.coda.filter((o) => !ids.has(o.id)));
      salva('persona', r.persona);
      salva('inventario', r.inventario);
      salva('conteggi', r.conteggi);
      prendiLista(r);
      if (r.scartate.length) avvisa('Alcuni conteggi non sono stati registrati: ' + [...new Set(r.scartate.map((s) => s.errore))].join(', '));
    } while (S.coda.length);
    senzaRete = false;
  } catch (e) {
    if (e.tipo === 'CODICE') { inCorso = false; esci(e.message); return; }
    senzaRete = true;
  }
  inCorso = false;
  disegna();
}

function prendiLista(r) {
  if (!r.lista) return;
  salva('articoli', r.lista);
  salva('versione', r.versioneLista);
}

async function aggiornaLista() {
  try {
    const r = await chiama({ azione: 'aggiorna', codice: S.codice, versioneLista: S.versione });
    prendiLista(r);
    const righe = r.avvisi.slice();
    if (r.erroreLista) righe.unshift('Non riesco ad aggiornare la lista articoli: uso l\'ultima copia buona.');
    if (righe.length) avvisa(righe.join('\n'));
    disegna();
  } catch { /* senza rete resta la lista già sul telefono */ }
}

// ---------- Accesso ----------

$('modulo-accesso').addEventListener('submit', async (e) => {
  e.preventDefault();
  const codice = $('codice').value.trim().toUpperCase();
  $('errore-accesso').textContent = 'Controllo…';
  try {
    const r = await chiama({ azione: 'sincronizza', codice, versioneLista: S.versione, operazioni: [] });
    salva('codice', codice);
    salva('persona', r.persona);
    salva('inventario', r.inventario);
    salva('conteggi', r.conteggi);
    prendiLista(r);
    $('errore-accesso').textContent = '';
    entra();
  } catch (err) {
    $('errore-accesso').textContent = err.tipo === 'CODICE' ? 'Codice non valido.' : 'Non riesco a collegarmi, riprova.';
  }
});

function entra() {
  $('accesso').hidden = true;
  $('app').hidden = false;
  vista('cerca');
  sincronizza();
  aggiornaLista();
}

function esci(messaggio) {
  salva('codice', '');
  $('scheda').close();
  $('app').hidden = true;
  $('accesso').hidden = false;
  $('codice').value = '';
  $('errore-accesso').textContent = messaggio || '';
}

$('esci').addEventListener('click', () => {
  if (S.coda.length) { avvisa('Ci sono conteggi non ancora inviati: aspetta di avere rete prima di uscire.'); return; }
  esci();
});

// ---------- Schermo ----------

function avvisa(testo) { $('avviso').textContent = testo; $('avviso').hidden = !testo; }

function mostraStato() {
  const n = S.coda.length;
  $('inventario').textContent = S.inventario || 'Magazzino';
  $('stato').textContent = S.persona + ' · ' + (n ? n + ' da inviare' + (senzaRete ? ' (senza rete, restano sul telefono)' : '…')
    : senzaRete ? 'senza rete' : inCorso ? 'aggiorno…' : 'tutto salvato');
  $('stato').classList.toggle('attesa', n > 0 || senzaRete);
}

function vista(quale) {
  for (const v of ['cerca', 'contati']) {
    $('vista-' + v).hidden = v !== quale;
    if (v === quale) $('vai-' + v).setAttribute('aria-current', 'page'); else $('vai-' + v).removeAttribute('aria-current');
  }
  disegna();
}
$('vai-cerca').addEventListener('click', () => vista('cerca'));
$('vai-contati').addEventListener('click', () => vista('contati'));

function rigaArticolo(a, quantita) {
  const li = document.createElement('li'), b = document.createElement('button');
  const testo = document.createElement('div'), titolo = document.createElement('div'), sotto = document.createElement('div');
  b.type = 'button';
  titolo.textContent = a.descrizione || '(senza descrizione)';
  sotto.className = 'codice';
  sotto.textContent = a.codice + (a.fornitore ? ' · ' + a.fornitore : '');
  testo.append(titolo, sotto);
  b.append(testo);
  if (quantita) {
    const n = document.createElement('span');
    n.className = 'numero';
    n.textContent = quantita;
    b.append(n);
  }
  b.addEventListener('click', () => apri(a));
  li.append(b);
  return li;
}

function disegna() {
  mostraStato();
  const conteggi = unisci(S.conteggi, S.coda, S.inventario), tot = totali(conteggi);
  const per = new Map(tot.map((t) => [t.chiave, t.quantita]));

  const testo = $('testo').value, trovati = cerca(S.articoli, testo);
  $('risultati').replaceChildren(...trovati.slice(0, 50).map((a) => rigaArticolo(a, per.get(a.barcode))));
  $('quanti').textContent = !testo.trim() ? S.articoli.length + ' articoli in lista'
    : trovati.length > 50 ? trovati.length + ' trovati, vedi i primi 50: aggiungi una parola'
    : trovati.length + (trovati.length === 1 ? ' trovato' : ' trovati');

  $('contati').replaceChildren(...tot.map((t) => rigaArticolo(t, t.quantita)));
  $('totale').textContent = tot.length + (tot.length === 1 ? ' articolo contato' : ' articoli contati');
  $('esporta').disabled = !tot.length;
  if (aperto) disegnaStoria(conteggi);
}
$('testo').addEventListener('input', disegna);

// ---------- Scheda: conta e annulla ----------

function apri(a) {
  aperto = a;
  const libero = !a.barcode && !a.descrizione;
  $('s-descrizione').textContent = libero ? 'Materiale non in lista' : a.descrizione;
  $('s-codice').textContent = libero ? '' : a.codice;
  $('s-libera').hidden = !libero;
  $('s-testo').required = libero;
  $('s-testo').value = libero ? $('testo').value : '';
  $('s-quantita').value = 1;
  $('scheda').showModal();
  disegna();
}
$('a-mano').addEventListener('click', () => apri({ barcode: '', codice: 'NON IN LISTA', descrizione: '' }));
$('chiudi').addEventListener('click', () => $('scheda').close());
$('scheda').addEventListener('close', () => { aperto = null; });

function passo(d) { $('s-quantita').value = Math.min(9999, Math.max(1, (parseInt($('s-quantita').value, 10) || 0) + d)); }
$('meno').addEventListener('click', () => passo(-1));
$('piu').addEventListener('click', () => passo(1));

function nuovoId() { return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); }

$('modulo-conta').addEventListener('submit', (e) => {
  e.preventDefault();
  const descrizione = (aperto.descrizione || $('s-testo').value).trim().replace(/^[=+@\s]+/, '');
  if (!descrizione && !aperto.barcode) return;
  salva('coda', S.coda.concat({
    tipo: 'conta', id: nuovoId(), ora: Date.now(), inventario: S.inventario,
    barcode: aperto.barcode, codice: aperto.codice, descrizione, quantita: Number($('s-quantita').value), persona: S.persona,
  }));
  $('scheda').close();
  $('testo').value = '';
  disegna();
  sincronizza();
});

function disegnaStoria(conteggi) {
  const k = chiave(aperto);
  const voci = aperto.barcode || aperto.descrizione ? conteggi.filter((c) => chiave(c) === k) : [];
  const nodi = voci.map((c) => {
    const riga = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button');
    riga.className = 'voce';
    t.textContent = c.quantita + ' · ' + c.persona;
    b.type = 'button';
    b.textContent = 'Annulla';
    b.addEventListener('click', () => {
      salva('coda', S.coda.concat({ tipo: 'annulla', id: nuovoId(), ora: Date.now(), annulla: c.id }));
      disegna();
      sincronizza();
    });
    riga.append(t, b);
    return riga;
  });
  if (voci.length) {
    const titolo = document.createElement('p');
    titolo.className = 'tenue';
    titolo.textContent = 'Già contate: ' + voci.reduce((s, c) => s + c.quantita, 0);
    nodi.unshift(titolo);
  }
  $('s-storia').replaceChildren(...nodi);
}

// ---------- Excel ----------

$('esporta').addEventListener('click', async () => {
  const tot = totali(unisci(S.conteggi, S.coda, S.inventario));
  const righe = [['CODICE', 'DESCRIZIONE', 'BOBINE / CONFEZIONI INTERE', 'CONTATO DA']]
    .concat(tot.map((t) => [t.codice, t.descrizione, t.quantita, t.persone.join(', ')]));
  const nome = (S.inventario || 'Conteggio').replace(/[\\/:*?"<>|]/g, '-') + '.xlsx';
  const file = new File([creaExcel(righe, [24, 50, 28, 24])], nome, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  // Sul telefono si apre "Condividi", sul computer si scarica.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});

// ---------- Avvio ----------

window.addEventListener('online', sincronizza);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizza(); });
setInterval(() => { if (S.coda.length) sincronizza(); }, 20000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (S.codice) entra(); else esci();
