// Turns a CSV or JSON question file into the server's custom quiz spec.
// CSV header (any order, case-insensitive): question, correct, wrong1..wrong5 (or wrong),
// category, difficulty, image. One question per row.

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  // One separator per file, taken from the header; the other character is ordinary text.
  const sep = /^[^,\r\n]*;/.test(src.trimStart()) ? ';' : ',';
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(f => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(f => f.trim() !== '')) rows.push(row);
  return rows;
}

export function questionsFromCsv(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new Error('the CSV file is empty');
  const cols = header.map(h => h.trim().toLowerCase());
  const at = name => cols.indexOf(name);
  if (at('question') < 0 || (at('correct') < 0 && at('answer') < 0)) {
    throw new Error('the CSV needs a header with at least: question, correct, wrong1');
  }
  const wrongCols = cols.map((c, i) => (/^(wrong|incorrect)\d*$/.test(c) ? i : -1)).filter(i => i >= 0);
  if (!wrongCols.length) throw new Error('the CSV needs at least one wrong-answer column (wrong1, wrong2, ...)');
  return rows.map((r, n) => {
    const get = name => (at(name) >= 0 ? (r[at(name)] || '').trim() : '');
    const q = {
      question: get('question'),
      correctAnswer: get('correct') || get('answer'),
      incorrectAnswers: wrongCols.map(i => (r[i] || '').trim()).filter(Boolean),
    };
    if (!q.question || !q.correctAnswer || !q.incorrectAnswers.length) {
      throw new Error(`row ${n + 2}: needs a question, a correct answer and at least one wrong answer`);
    }
    if (get('category')) q.category = get('category');
    if (get('difficulty')) q.difficulty = get('difficulty').toLowerCase();
    if (get('image')) q.imageUrl = get('image');
    return q;
  });
}

export function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}

/** Build the POST /api/v1/games body from a file's text. */
export function quizSpec(text, fileName, { id, label } = {}) {
  let spec;
  if (/\.json$/i.test(fileName)) {
    const data = JSON.parse(text);
    spec = Array.isArray(data) ? { questions: data } : data;
  } else {
    spec = { questions: questionsFromCsv(text) };
  }
  const base = fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '');
  spec.label = label || spec.label || base.replace(/[-_]+/g, ' ').slice(0, 40);
  spec.id = id || spec.id || `quiz-${slugify(spec.label)}`.slice(0, 40).replace(/-+$/, '');
  spec.kind = 'quiz';
  return spec;
}
