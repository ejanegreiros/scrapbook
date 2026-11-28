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
const { suggestName } = require('../lib/suggest-name');

const FILE = path.join(__dirname, '..', 'nomes.json');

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

main().catch(e => { console.error(e.message || e); process.exit(1); });
