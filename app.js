const $ = (id) => document.getElementById(id);

// Tutto quello che serve resta anche sul telefono, così si conta anche senza rete.
const memoria = {
  leggi(nome, base) { try { return JSON.parse(localStorage.getItem('magazzino.' + nome)) ?? base; } catch { return base; } },
  scrivi(nome, valore) { localStorage.setItem('magazzino.' + nome, JSON.stringify(valore)); },
};
const S = {};
for (const [n, base] of Object.entries({ codice: '', persona: '', inventario: '', versione: '', articoli: [], conteggi: [], coda: [], giacenze: {}, movimenti: [], perPacco: {}, soglie: {}, gestisce: false, mail: null, modo: 'carico' })) S[n] = memoria.leggi(n, base);
function salva(nome, valore) { S[nome] = valore; memoria.scrivi(nome, valore); }

const MODI = {
  carico: { nome: 'Carico', guida: 'Carico: cerca il materiale arrivato', bottone: 'Registra carico', fatto: 'Carico registrato' },
  scarico: { nome: 'Scarico', guida: 'Scarico: cerca il materiale che apri', bottone: 'Registra scarico', fatto: 'Scarico registrato' },
  conta: { nome: 'Inventario', guida: 'Inventario: cerca il materiale da contare', bottone: 'Aggiungi al conteggio', fatto: 'Conteggio aggiunto' },
  minima: { nome: 'Giacenza minima', guida: 'Giacenza minima: cerca il materiale da tenere d\'occhio', bottone: 'Salva giacenza minima', fatto: 'Giacenza minima salvata' },
};
// La prima versione usava "arrivo" e "apertura": quello che è rimasto sul telefono va tradotto.
const TRADUCI = { arrivo: 'carico', apertura: 'scarico' };
S.modo = MODI[S.modo] ? S.modo : TRADUCI[S.modo] || 'carico';
S.coda = S.coda.map((o) => ({ ...o, tipo: TRADUCI[o.tipo] || o.tipo }));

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
      prendiSituazione(r);
      if (r.scartate.length) avvisa('Alcune registrazioni non sono riuscite: ' + [...new Set(r.scartate.map((s) => s.errore))].join(', '));
    } while (S.coda.length);
    senzaRete = false;
  } catch (e) {
    if (e.tipo === 'CODICE') { inCorso = false; esci(e.message); return; }
    senzaRete = true;
  }
  inCorso = false;
  disegna();
}

function prendiSituazione(r) {
  salva('conteggi', r.conteggi);
  salva('giacenze', r.giacenze || {});
  salva('movimenti', r.movimenti || []);
  salva('perPacco', r.perPacco || {});
  salva('soglie', r.soglie || {});
  salva('gestisce', !!r.gestisce);
  salva('mail', r.mail || null);
  prendiLista(r);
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
    prendiSituazione(r);
    $('errore-accesso').textContent = '';
    entra();
  } catch (err) {
    $('errore-accesso').textContent = err.tipo === 'CODICE' ? 'Codice non valido.' : 'Non riesco a collegarmi, riprova.';
  }
});

function entra() {
  $('accesso').hidden = true;
  $('app').hidden = false;
  vista(S.modo);
  sincronizza();
  aggiornaLista();
}

function esci(messaggio) {
  salva('codice', '');
  salva('gestisce', false);
  salva('mail', null);
  $('scheda').close();
  $('app').hidden = true;
  $('accesso').hidden = false;
  $('codice').value = '';
  $('errore-accesso').textContent = messaggio || '';
}

$('esci').addEventListener('click', () => {
  if (S.coda.length) { avvisa('Ci sono registrazioni non ancora inviate: aspetta di avere rete prima di uscire.'); return; }
  esci();
});

// ---------- Schermo ----------

function avvisa(testo) { $('avviso').textContent = testo; $('avviso').hidden = !testo; }

function mostraStato() {
  const n = S.coda.length;
  $('inventario').textContent = 'Magazzino';
  $('stato').textContent = S.persona + ' · ' + (n ? n + ' da inviare' + (senzaRete ? ' (senza rete, restano sul telefono)' : '…')
    : senzaRete ? 'senza rete' : inCorso ? 'aggiorno…' : 'tutto salvato');
  $('stato').classList.toggle('attesa', n > 0 || senzaRete);
}

const VISTE = ['carico', 'scarico', 'conta', 'movimenti', 'contati', 'minima'];
let inVista = '';
function vista(quale) {
  inVista = quale;
  if (MODI[quale]) salva('modo', quale);
  $('vista-cerca').hidden = !MODI[quale];
  $('vista-contati').hidden = quale !== 'contati';
  $('vista-movimenti').hidden = quale !== 'movimenti';
  $('vista-mail').hidden = quale !== 'mail';
  for (const v of VISTE) {
    if (v === quale || (v === 'minima' && quale === 'mail')) $('vai-' + v).setAttribute('aria-current', 'page'); else $('vai-' + v).removeAttribute('aria-current');
  }
  avvisa('');
  disegna();
}
for (const v of VISTE) $('vai-' + v).addEventListener('click', () => vista(v));

function rigaArticolo(a, quantita, modo) {
  const li = document.createElement('li'), b = document.createElement('button');
  const testo = document.createElement('div'), titolo = document.createElement('div'), sotto = document.createElement('div');
  b.type = 'button';
  titolo.textContent = a.descrizione || '(senza descrizione)';
  sotto.className = 'codice';
  sotto.textContent = a.codice + (a.fornitore ? ' · ' + a.fornitore : '');
  testo.append(titolo, sotto);
  b.append(testo);
  if (quantita !== undefined) {
    const n = document.createElement('span');
    n.className = 'numero';
    n.textContent = conUnita(quantita, unitaDi(a));
    b.append(n);
  }
  b.addEventListener('click', () => apri(a, modo));
  li.append(b);
  return li;
}

function disegna() {
  mostraStato();
  $('vai-minima').hidden = !S.gestisce;
  // Il permesso è stato tolto: via da quelle schermate.
  if (!S.gestisce && (S.modo === 'minima' || inVista === 'mail')) { $('scheda').close(); vista('carico'); return; }
  const soglie = soglieCon(S.soglie, S.coda);
  const conteggi = unisci(S.conteggi, S.coda, S.inventario), tot = totali(conteggi);
  const per = new Map(tot.map((t) => [t.chiave, t.quantita]));

  const testo = $('testo').value, trovati = cerca(S.articoli, testo);
  $('risultati').replaceChildren(...trovati.slice(0, 50).map((a) => rigaArticolo(a, S.modo === 'conta' ? per.get(a.barcode) : giacenza(a.barcode, S.giacenze, S.coda), S.modo)));
  disegnaSoglie(soglie, !testo.trim());
  $('guida').textContent = MODI[S.modo].guida + (S.modo === 'conta' ? ' («' + S.inventario + '»)' : '');
  $('a-mano').hidden = S.modo !== 'conta';
  $('quanti').textContent = !testo.trim() ? S.articoli.length + ' articoli in lista'
    : trovati.length > 50 ? trovati.length + ' trovati, vedi i primi 50: aggiungi una parola'
    : trovati.length + (trovati.length === 1 ? ' trovato' : ' trovati');

  $('contati').replaceChildren(...tot.map((t) => rigaArticolo(t, t.quantita, 'conta')));
  $('conferma').hidden = !tot.length;
  $('movimenti').replaceChildren(...unisciMovimenti(S.movimenti, S.coda).map((m) => rigaVoce(m, (m.tipo === 'carico' ? '+' : '−') + conUnita(m.quantita, m.unita) + (m.perPacco ? ' (' + m.quantita / m.perPacco + ' × ' + m.perPacco + ')' : '') + ' · ' + m.descrizione + ' (' + m.codice + ') · ' + m.persona + (m.fdp ? ' · FDP ' + m.fdp : '') + ' · ' + quando(m.ora))));
  $('totale').textContent = tot.length + (tot.length === 1 ? ' articolo contato' : ' articoli contati') + ' in «' + S.inventario + '»';
  $('esporta').disabled = !tot.length;
  if (aperto) { disegnaStoria(conteggi); disegnaGiacenza(); }
}
$('testo').addEventListener('input', disegna);

// ---------- Giacenze minime e mail ----------

// Sotto la ricerca: le soglie impostate, prima quelle superate.
function disegnaSoglie(soglie, senzaRicerca) {
  $('soglie').hidden = S.modo !== 'minima' || !senzaRicerca;
  if ($('soglie').hidden) return;
  $('senza-destinatario').hidden = !S.mail || !!S.mail.a;
  const voci = Object.values(soglie).map((s) => {
    const g = giacenza(s.barcode, S.giacenze, S.coda);
    return { s, g, sotto: g !== undefined && g < s.minima };
  }).sort((a, b) => b.sotto - a.sotto || a.s.codice.localeCompare(b.s.codice));
  $('soglie-titolo').textContent = voci.length ? 'Giacenze minime impostate' : 'Nessuna giacenza minima impostata';
  $('soglie-elenco').replaceChildren(...voci.map(({ s, g, sotto }) => {
    const a = S.articoli.find((x) => x.barcode === s.barcode) || s;
    const li = rigaArticolo(a, undefined, 'minima'), n = document.createElement('span'), stato = document.createElement('div');
    stato.className = 'codice';
    stato.textContent = (g === undefined ? 'giacenza non ancora nota' : 'in magazzino ' + conUnita(g, s.unita)) + (sotto ? ' · SOTTO IL MINIMO' : '');
    n.className = 'numero';
    n.textContent = 'min ' + s.minima;
    li.firstChild.firstChild.append(stato);
    li.firstChild.append(n);
    li.classList.toggle('sotto', sotto);
    return li;
  }));
}

function apriMail() {
  const m = S.mail || { a: '', oggetto: '', testo: '' };
  $('m-a').value = m.a;
  $('m-oggetto').value = m.oggetto;
  $('m-testo').value = m.testo;
  vista('mail');
  window.scrollTo(0, 0);
}
$('apri-mail').addEventListener('click', apriMail);
$('m-indietro').addEventListener('click', () => vista('minima'));

async function salvaMail(prova) {
  const bottoni = $('modulo-mail').querySelectorAll('button');
  bottoni.forEach((b) => { b.disabled = true; });
  avvisa('Salvo…');
  try {
    const r = await chiama({ azione: 'mail', codice: S.codice, a: $('m-a').value, oggetto: $('m-oggetto').value, testo: $('m-testo').value, prova });
    salva('mail', r.mail);
    avvisa(prova ? 'Salvato. Mail di prova mandata a ' + r.mail.a : 'Salvato.');
    sincronizza();
  } catch (e) { avvisa(e.tipo ? e.message : 'Non riesco a collegarmi, riprova.'); }
  bottoni.forEach((b) => { b.disabled = false; });
  window.scrollTo(0, 0);
}
$('modulo-mail').addEventListener('submit', (e) => { e.preventDefault(); salvaMail(false); });
$('m-prova').addEventListener('click', () => salvaMail(true));

// ---------- Scheda: conta e annulla ----------

function apri(a, modo) {
  aperto = { ...a, modo };
  $('s-modo').textContent = MODI[modo].nome;
  $('s-modo').className = 'modo ' + modo;
  $('s-invia').textContent = MODI[modo].bottone;
  $('s-fdp-riga').hidden = modo !== 'scarico';
  $('s-fdp').value = '';
  const libero = !a.barcode && !a.descrizione;
  $('s-descrizione').textContent = libero ? 'Materiale non in lista' : a.descrizione;
  $('s-codice').textContent = libero ? '' : a.codice;
  $('s-libera').hidden = !libero;
  $('s-testo').required = libero;
  $('s-testo').value = libero ? $('testo').value : '';
  // Fogli: al carico pacchi × fogli per pacco; allo scarico e in inventario solo il numero di fogli.
  const fogli = unitaDi(a) === 'fogli', aPacchi = fogli && modo === 'carico', noti = S.perPacco[a.barcode] || a.perPacco || '';
  aperto.fogli = fogli;
  aperto.aPacchi = aPacchi;
  const minima = modo === 'minima', gia = soglieCon(S.soglie, S.coda)[a.barcode];
  $('s-etichetta').textContent = minima ? 'Avvisami quando scendono sotto (' + (fogli ? 'fogli' : 'bobine o confezioni intere') + ')'
    : aPacchi ? 'Pacchi' : !fogli ? 'Bobine o confezioni intere e chiuse'
    : modo === 'scarico' ? 'Fogli (tutti quelli del pacco che apri)' : 'Fogli';
  $('s-quantita').min = minima ? 0 : 1;
  $('s-quantita').value = minima && gia ? gia.minima : fogli && !aPacchi ? (modo === 'scarico' ? noti : '') : 1;
  $('s-nota').hidden = !minima;
  $('s-pacco').hidden = !aPacchi;
  $('s-per-pacco').required = aPacchi;
  $('s-per-pacco').value = aPacchi ? noti : '';
  $('meno').hidden = $('piu').hidden = fogli && !aPacchi;
  $('meno').parentElement.classList.toggle('sola', fogli && !aPacchi);
  $('scheda').showModal();
  disegna();
}
$('a-mano').addEventListener('click', () => apri({ barcode: '', codice: 'NON IN LISTA', descrizione: '' }, 'conta'));
$('chiudi').addEventListener('click', () => $('scheda').close());
$('scheda').addEventListener('close', () => { aperto = null; });

// Quantità nell'unità dell'articolo.
function quantitaScritta() { return Number($('s-quantita').value) * (aperto.aPacchi ? Number($('s-per-pacco').value) : 1); }

function passo(d) { $('s-quantita').value = Math.min(99999, Math.max(Number($('s-quantita').min), (parseInt($('s-quantita').value, 10) || 0) + d)); disegnaGiacenza(); }
$('meno').addEventListener('click', () => passo(-1));
$('piu').addEventListener('click', () => passo(1));

function nuovoId() { return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); }

$('modulo-conta').addEventListener('submit', (e) => {
  e.preventDefault();
  const descrizione = (aperto.descrizione || $('s-testo').value).trim().replace(/^[=+@\s]+/, '');
  if (!descrizione && !aperto.barcode) return;
  const { modo } = aperto, op = {
    tipo: modo === 'minima' ? 'soglia' : modo, id: nuovoId(), ora: Date.now(),
    barcode: aperto.barcode, codice: aperto.codice, descrizione, quantita: quantitaScritta(), persona: S.persona, unita: unitaDi(aperto),
  };
  if (op.quantita > 99999) { avvisaScheda('Quantità troppo grande, controlla i numeri.'); return; }
  if (aperto.aPacchi) {
    op.perPacco = Number($('s-per-pacco').value);
    salva('perPacco', { ...S.perPacco, [op.barcode]: op.perPacco });
  }
  if (modo === 'conta') op.inventario = S.inventario;
  if (modo === 'scarico') op.fdp = $('s-fdp').value.trim().replace(/^[=+@\s]+/, '');
  salva('coda', S.coda.concat(op));
  avvisa((modo === 'minima' && !op.quantita ? 'Giacenza minima tolta' : MODI[modo].fatto) + ': ' + (modo === 'minima' ? (op.quantita ? conUnita(op.quantita, op.unita) + ' per ' : '') : op.unita === 'fogli' ? conUnita(op.quantita, 'fogli') + ' di ' : op.quantita + ' × ') + descrizione);
  $('scheda').close();
  $('testo').value = '';
  disegna();
  sincronizza();
});

function avvisaScheda(testo) { $('s-attenzione').textContent = testo; $('s-attenzione').hidden = !testo; }

function disegnaGiacenza() {
  const u = unitaDi(aperto), q = quantitaScritta();
  $('s-totale').textContent = aperto.aPacchi && q ? 'Totale: ' + conUnita(q, u) : '';
  const g = aperto.modo === 'conta' ? null : giacenza(aperto.barcode, S.giacenze, S.coda);
  $('s-giacenza').textContent = g === null ? '' : g === undefined ? 'Giacenza non ancora nota: manca l\'inventario' : 'In magazzino: ' + conUnita(g, u);
  if (aperto.modo === 'minima') {
    avvisaScheda(g === undefined ? 'La mail potrà partire solo dopo l\'inventario di questo articolo.'
      : q > g ? 'È già sotto questo numero: la mail parte subito.' : '');
    return;
  }
  const manca = aperto.modo === 'scarico' && g !== undefined && q > g;
  avvisaScheda(manca ? (g > 0 ? 'In magazzino ne risultano solo ' + g + '.' : 'In magazzino non ne risultano.') + ' Puoi registrare lo stesso.' : '');
}
$('s-quantita').addEventListener('input', disegnaGiacenza);
$('s-per-pacco').addEventListener('input', disegnaGiacenza);

function quando(ora) {
  if (typeof ora === 'number') return 'da inviare';
  const [g, h] = ora.split(' ');
  return g.split('-').reverse().slice(0, 2).join('/') + ' ' + h.slice(0, 5);
}

function rigaVoce(c, testo) {
  const riga = document.createElement('div'), t = document.createElement('span'), b = document.createElement('button');
  riga.className = 'voce';
  t.textContent = testo;
  b.type = 'button';
  b.textContent = 'Annulla';
  b.addEventListener('click', () => {
    if (!confirm('Annullare questa riga?\n' + testo)) return;
    salva('coda', S.coda.concat({ tipo: 'annulla', id: nuovoId(), ora: Date.now(), annulla: c.id }));
    disegna();
    sincronizza();
  });
  riga.append(t, b);
  return riga;
}

$('conferma').addEventListener('click', async () => {
  if (S.coda.length) { avvisa('Aspetta che tutti i conteggi siano inviati, poi riprova.'); return; }
  if (!confirm('I conteggi di «' + S.inventario + '» diventano le giacenze di partenza di quegli articoli.\nTutti hanno finito di contare?')) return;
  $('conferma').disabled = true;
  try {
    const r = await chiama({ azione: 'conferma', codice: S.codice, inventario: S.inventario });
    avvisa('Giacenze aggiornate per ' + r.articoli + ' articoli.' + (r.nonInLista ? ' Restano fuori ' + r.nonInLista + ' conteggi di materiali non in lista.' : ''));
    sincronizza();
  } catch (e) { avvisa(e.tipo ? e.message : 'Non riesco a collegarmi, riprova.'); }
  $('conferma').disabled = false;
});

function disegnaStoria(conteggi) {
  const k = chiave(aperto);
  const voci = aperto.modo !== 'conta' ? [] : aperto.barcode || aperto.descrizione ? conteggi.filter((c) => chiave(c) === k) : [];
  const nodi = voci.map((c) => rigaVoce(c, conUnita(c.quantita, c.unita) + ' · ' + c.persona));
  if (voci.length) {
    const titolo = document.createElement('p');
    titolo.className = 'tenue';
    titolo.textContent = 'Già contati: ' + conUnita(voci.reduce((s, c) => s + c.quantita, 0), unitaDi(aperto));
    nodi.unshift(titolo);
  }
  $('s-storia').replaceChildren(...nodi);
}

// ---------- Excel ----------

$('esporta').addEventListener('click', async () => {
  const tot = totali(unisci(S.conteggi, S.coda, S.inventario));
  const righe = [['CODICE', 'DESCRIZIONE', 'QUANTITÀ', 'UNITÀ', 'CONTATO DA']]
    .concat(tot.map((t) => [t.codice, t.descrizione, t.quantita, t.unita === 'fogli' ? 'fogli' : 'bobine / confezioni intere', t.persone.join(', ')]));
  const nome = (S.inventario || 'Conteggio').replace(/[\\/:*?"<>|]/g, '-') + '.xlsx';
  const file = new File([creaExcel(righe, [24, 50, 12, 28, 24])], nome, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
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
