// Sugere o nome do personagem a partir do começo da descrição da foto.
// Usado pelo botão "Sugerir nomes" (server.js) e por scripts/fill-names.js.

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

module.exports = { suggestName };
