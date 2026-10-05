// Hook PreToolUse per a la tasca programada "economia-revisio-mensual".
// La tasca s'executa sense ningú davant: si demana un permís, es queda encallada hores.
// Aquest hook decideix a l'instant: PERMET el que la tasca necessita i DENEGA la resta (la tasca rep
// l'error amb una explicació i continua). Només s'aplica a les sessions iniciades per la tasca;
// les converses normals de la carpeta no es veuen afectades (surt sense dir res).
// Es registra a .claude/settings.local.json. Idea de la sessió de Noticies (scripts/hook-tasca.mjs).
import { openSync, readSync, closeSync } from 'node:fs';

const TASCA = '<scheduled-task name="economia-revisio-mensual"';
const ARREL = 'c:/users/carles/documents/programacio/economia';
const TRANSVIDEO = 'c:/users/carles/documents/programacio/transvideo/dades';
const FITXERS_EDITABLES = ['index.html', 'sw.js', 'claude.md'];

const SINTAXI = `node -e "const s=require('fs').readFileSync('index.html','utf8');new Function(s.slice(s.indexOf('<script>')+8,s.lastIndexOf('</script>')));console.log('ok')"`;
const MSG = '(?:"[^"\\n`$]*")';                                    // missatge entre cometes dobles, d'una sola línia
const ORDRES = [
  /^git pull( --ff-only)?$/,
  /^git (status|diff|log|rev-parse)( (--short|--stat|--oneline|--show-toplevel|-n ?\d+|-\d+|index\.html|sw\.js|dades\.json|HEAD|origin\/main))*$/,
  /^git add( (index\.html|sw\.js|CLAUDE\.md))+$/,
  new RegExp(`^git commit( -q)?( -m ${MSG})+$`),
  /^git push( origin main)?$/,
];

let entrada = '';
for await (const tros of process.stdin) entrada += tros;
let dades;
try { dades = JSON.parse(entrada); } catch { process.exit(0); }

function esLaTasca(transcript) {
  if (!transcript) return false;
  try {
    const fd = openSync(transcript, 'r');
    const buf = Buffer.alloc(65536);
    const n = readSync(fd, buf, 0, buf.length, 0);
    closeSync(fd);
    for (const linia of buf.subarray(0, n).toString('utf8').split('\n')) {
      let e; try { e = JSON.parse(linia); } catch { continue; }
      if (e.type !== 'user') continue;
      const c = e.message?.content;
      const text = typeof c === 'string' ? c : Array.isArray(c) ? (c.find(b => b.type === 'text')?.text || '') : '';
      return text.trimStart().startsWith(TASCA);
    }
  } catch { /* sense transcripció llegible: no hi intervenim */ }
  return false;
}
if (!esLaTasca(dades.transcript_path)) process.exit(0);

const respon = (decisio, motiu) => {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decisio, ...(motiu ? { permissionDecisionReason: motiu } : {}) },
  }));
  process.exit(0);
};
const norm = p => String(p || '').replace(/\\/g, '/').toLowerCase();
const input = dades.tool_input || {};
const eina = dades.tool_name;

if (eina === 'Bash' || eina === 'PowerShell') {
  const ordre = String(input.command || '').trim();
  if (ordre === SINTAXI || ORDRES.some(r => r.test(ordre))) respon('allow');
  respon('deny',
    'A la tasca programada només es poden fer servir aquestes ordres, escrites exactament així i una per una (sense &&, ; ni |): ' +
    '"git pull", "git status", "git diff", "git log --oneline -n 5", "git rev-parse --show-toplevel", "git add index.html sw.js CLAUDE.md", ' +
    '`git commit -m "missatge d\'una línia"` (pots repetir -m; sense $ ni cometes inverses), "git push", i la comprovació de sintaxi del CLAUDE.md. ' +
    'Per llegir fitxers fes servir Read/Grep i per canviar-los Edit. Continua amb el procediment.');
}
if (eina === 'Edit' || eina === 'Write') {
  const f = norm(input.file_path);
  if (f.startsWith(ARREL + '/') && FITXERS_EDITABLES.includes(f.slice(ARREL.length + 1))) respon('allow');
  respon('deny', 'A la tasca programada només es poden editar index.html, sw.js i CLAUDE.md d\'Economia. dades.json el genera l\'acció de GitHub. Continua amb el procediment.');
}
if (eina === 'Read' || eina === 'Grep' || eina === 'Glob') {
  const f = norm(input.file_path || input.path);
  if (!f || f.startsWith(ARREL) || f.startsWith(TRANSVIDEO)) respon('allow');
  respon('deny', 'A la tasca programada només es poden llegir fitxers d\'Economia i TransVideo\\dades (resums.json). No llegeixis transcripcions de YouTube. Continua amb el procediment.');
}
if (['WebFetch', 'WebSearch', 'ToolSearch', 'TodoWrite'].includes(eina)) respon('allow');
respon('deny', `L'eina ${eina} no es pot fer servir a la tasca programada d'Economia. Continua amb el procediment amb Read, Grep, Edit, WebSearch, WebFetch i les ordres de git permeses.`);
