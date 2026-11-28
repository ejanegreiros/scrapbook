/**
 * Preenche o campo `personName` das fotos a partir do começo da descrição.
 *
 * Passo 1:  node scripts/fill-names.js
 *           Não altera o banco. Gera nomes.json com a sugestão de cada foto sem nome.
 * Passo 2:  abra nomes.json, corrija o campo "nome" onde precisar ("" = não preencher).
 * Passo 3:  node scripts/fill-names.js --apply
 *           Grava no MongoDB os nomes do arquivo.
 *
 * Fotos que já têm nome (preenchido pela tela "Editar") nunca são sobrescritas.
 * Para gerar as sugestões de novo, apague o nomes.json (ou use --force no passo 1).
 */
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'nomes.json');

const WORD = "\\p{Lu}[\\p{Ll}\\p{M}'’-]+(?:\\p{Lu}[\\p{Ll}\\p{M}]+)*";
const NAME = `${WORD}(?:\\s+(?:(?:de|da|do|dos|das|del|van|von)\\s+)?${WORD}){0,3}`;
// o nome (ou "Fulano e Beltrana") precisa ser seguido de pontuação ou de uma continuação típica
const NEXT = '(?=\\s*[,:;!(–—”"»]|\\s+-\\s|\\s+(?:é|são|foi|foram|era|tem|têm|está|faz|fez|trouxe|traz|com|sempre|nos|se|representa|transmite|demonstra|encanta|conquistou|merece|esbanja|possui|mostra|, )(?![\\p{L}]))';
const PATTERN = new RegExp(`^(${NAME}(?:\\s+e\\s+${NAME})?)${NEXT}`, 'u');

// palavras que iniciam frases mas não são nomes
const NOT_NAMES = new Set(('a o as os um uma uns umas com sem em na no nas nos de da do por para que quem quando onde como se ' +
  'ele ela eles elas esse essa este esta aquele aquela nosso nossa nossos nossas meu minha seu sua seus suas ' +
  'é foi são muito muita sempre todos todas toda todo cada desde durante entre sobre mais não sim já só também ' +
  'pessoa equipe time obrigado obrigada parabéns gratidão grande excelente incrível simpático simpática atencioso atenciosa ' +
  'profissional sorriso alegria carinho dedicação simplesmente extremamente verdadeiro verdadeira querido querida ' +
  'conhecer falar poder ter ser estar').split(' '));

function suggestName(summary) {
  const text = String(summary || '')
    .normalize('NFC')
    .replace(/^[^\p{L}]+/u, '')                                      // emojis, aspas etc. no início
    .replace(/^(?:A|O|As|Os)\s+(?=\p{Lu})/u, '')                      // "A Laura é..."
    .replace(/^(?:Sr|Sra|Srta|Dr|Dra)\.?\s+(?=\p{Lu})/u, '');
  const match = text.match(PATTERN);
  if (!match) return '';
  const name = match[1].trim();
  if (NOT_NAMES.has(name.split(/\s+/)[0].toLowerCase())) return '';
  return name.slice(0, 80);
}

async function main() {
  require('dotenv').config();
  const { MongoClient } = require('mongodb');
  const apply = process.argv.includes('--apply');
  const force = process.argv.includes('--force');

  if (!process.env.MONGO_URI) throw new Error('MONGO_URI não definido');
  if (apply && !fs.existsSync(FILE)) throw new Error('nomes.json não encontrado: rode primeiro sem --apply e revise o arquivo.');
  if (!apply && !force && fs.existsSync(FILE)) {
    throw new Error('nomes.json já existe (pode conter suas correções). Apague-o ou use --force para gerar de novo.');
  }

  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  try {
    const images = client.db(process.env.MONGO_DB || 'r2_gallery').collection(process.env.MONGO_COLLECTION || 'images');
    const withoutName = { $or: [{ personName: { $exists: false } }, { personName: '' }, { personName: null }] };

    if (!apply) {
      const docs = await images.find(withoutName).sort({ location: 1, uploadDate: 1 }).toArray();
      const rows = docs.map(d => ({
        key: d.key,
        nome: suggestName(d.summary),
        local: d.location || '',
        descricao: String(d.summary || '').slice(0, 120),
      }));
      // as sem sugestão vêm primeiro, para facilitar o preenchimento manual
      rows.sort((a, b) => Number(!!a.nome) - Number(!!b.nome));
      fs.writeFileSync(FILE, JSON.stringify(rows, null, 2) + '\n');

      rows.forEach(r => console.log(`${r.nome ? '✓' : '?'} ${(r.nome || '(sem sugestão)').padEnd(28)} ${r.local.padEnd(18)} ${r.descricao.slice(0, 60).replace(/\s+/g, ' ')}`));
      const found = rows.filter(r => r.nome).length;
      console.log(`\n${rows.length} foto(s) sem nome: ${found} com sugestão, ${rows.length - found} sem sugestão.`);
      console.log(`Revise ${FILE} e depois rode: npm run names -- --apply`);
      return;
    }

    const rows = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    let updated = 0, skipped = 0;
    for (const row of rows) {
      const name = String(row.nome || '').trim().slice(0, 80);
      if (!name) { skipped++; continue; }
      const result = await images.updateOne({ key: row.key, ...withoutName }, { $set: { personName: name } });
      if (result.modifiedCount) { updated++; console.log(`✓ ${name}  (${row.key})`); }
      else skipped++;
    }
    console.log(`\nConcluído: ${updated} nome(s) gravado(s), ${skipped} ignorado(s) (vazio, já tinha nome ou foto removida).`);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch(e => { console.error(e.message || e); process.exit(1); });
}

module.exports = { suggestName };
