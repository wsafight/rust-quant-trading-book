import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';
import { parse } from 'yaml';

const errors = [];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const srcFiles = walk('src');
const lessonFiles = fs
  .readdirSync('src/content/lessons')
  .filter((f) => f.endsWith('.mdx'))
  .map((f) => f.replace(/\.mdx$/, ''))
  .sort();
const rustFiles = fs
  .readdirSync('src/content/rust-chapters')
  .filter((f) => f.endsWith('.mdx'))
  .map((f) => f.replace(/\.mdx$/, ''))
  .sort();

async function loadData(file) {
  const source = fs.readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}

const { CURRICULUM, STAGES } = await loadData('src/data/curriculum.ts');
const { RUST_CURRICULUM, RUST_PARTS } = await loadData('src/data/rustCurriculum.ts');
const { GLOSSARY } = await loadData('src/data/glossary.ts');

// 1. Verify slug sets match between curriculum files and MDX directories
const curSlugs = CURRICULUM.map((entry) => entry.slug).sort();
const rustCurSlugs = RUST_CURRICULUM.map((entry) => entry.slug).sort();
for (const [name, slugs] of [['curriculum', curSlugs], ['rustCurriculum', rustCurSlugs]]) {
  if (new Set(slugs).size !== slugs.length) errors.push(`Duplicate slug in ${name}`);
}

for (const slug of lessonFiles) {
  if (!curSlugs.includes(slug)) errors.push(`Lesson MDX missing from curriculum.ts: ${slug}`);
}
for (const slug of curSlugs) {
  if (!lessonFiles.includes(slug)) errors.push(`curriculum.ts slug missing MDX file: ${slug}`);
}
for (const slug of rustFiles) {
  if (!rustCurSlugs.includes(slug)) errors.push(`Rust chapter MDX missing from rustCurriculum.ts: ${slug}`);
}
for (const slug of rustCurSlugs) {
  if (!rustFiles.includes(slug)) errors.push(`rustCurriculum.ts slug missing MDX file: ${slug}`);
}

// 2. Verify cross-book links and metadata sync between curriculum data and MDX frontmatter
function checkMetadataSync(entries, mdxDir, linkKey, targetSet) {
  for (const entry of entries) {
    const { slug } = entry;
    const dataLink = entry[linkKey];

    if (dataLink && !targetSet.includes(dataLink)) {
      errors.push(`Invalid ${linkKey}="${dataLink}" referenced by ${slug}`);
    }

    const mdxPath = path.join(mdxDir, `${slug}.mdx`);
    if (!fs.existsSync(mdxPath)) continue;
    const frontmatter = fs.readFileSync(mdxPath, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!frontmatter) {
      errors.push(`Missing frontmatter: ${mdxPath}`);
      continue;
    }
    let metadata;
    try {
      metadata = parse(frontmatter[1]);
    } catch (error) {
      errors.push(`Invalid YAML in ${mdxPath}: ${error.message}`);
      continue;
    }
    for (const [key, value] of Object.entries(entry)) {
      if (['slug', 'status', 'rustLinkKind'].includes(key)) continue;
      if (!isDeepStrictEqual(value, metadata?.[key])) {
        errors.push(`${key} mismatch for ${slug}: data=${JSON.stringify(value)} vs mdx=${JSON.stringify(metadata?.[key])}`);
      }
    }
    if ('rustLinkKind' in entry && entry.rustLinkKind && !['direct', 'related'].includes(entry.rustLinkKind)) {
      errors.push(`Invalid rustLinkKind="${entry.rustLinkKind}" for ${slug}`);
    }
    if ((dataLink || '') !== (metadata?.[linkKey] || '')) {
      errors.push(`${linkKey} mismatch for ${slug}`);
    }
  }
}

checkMetadataSync(CURRICULUM, 'src/content/lessons', 'rustChapterSlug', rustFiles);
checkMetadataSync(RUST_CURRICULUM, 'src/content/rust-chapters', 'quantLessonSlug', lessonFiles);

// 3. Verify every <Term id="..."> exists in glossary.ts
const glossaryIds = new Set(GLOSSARY.map((entry) => entry.id));
if (glossaryIds.size !== GLOSSARY.length) errors.push('Duplicate glossary term id');
for (const entry of GLOSSARY) {
  if (![entry.id, entry.term, entry.short, entry.analogy, entry.category].every(text => text?.trim())) {
    errors.push(`Incomplete glossary entry: ${entry.id}`);
  }
  if (entry.lessonSlug && !curSlugs.includes(entry.lessonSlug)) {
    errors.push(`Invalid lessonSlug="${entry.lessonSlug}" in glossary term ${entry.id}`);
  }
}
for (const f of srcFiles.filter((p) => p.endsWith('.mdx'))) {
  const txt = fs.readFileSync(f, 'utf8');
  for (const m of txt.matchAll(/<Term\b[^>]*\bid=["']([^"']+)["']/g)) {
    if (!glossaryIds.has(m[1])) {
      errors.push(`Unknown glossary term id="${m[1]}" in ${f}`);
    }
  }
  for (const m of txt.matchAll(/<LessonLink\b[^>]*\bslug=["']([^"']+)["']/g)) {
    if (!curSlugs.includes(m[1])) {
      errors.push(`Unknown LessonLink slug="${m[1]}" in ${f}`);
    }
  }
}

// 4. Verify code/ file references exist on disk
for (const f of srcFiles.filter((p) => /\.(mdx|ts|tsx|astro)$/.test(p))) {
  const txt = fs.readFileSync(f, 'utf8');
  for (const m of txt.matchAll(/\b(code\/[a-zA-Z0-9_/.-]+\.(rs|toml|json|jsonl|md|csv))\b/g)) {
    if (!fs.existsSync(m[1])) {
      errors.push(`Missing companion file reference "${m[1]}" in ${f}`);
    }
  }
}

// 5. Disallow hardcoded root-relative internal links that break under SITE_BASE.
// Cover every route (lessons, rust, projects, review, progress, root) and both JSX and Markdown syntax.
const rootRelativePatterns = [
  /\]\(\/(?!\/)/g,
  /(?:href|src|action)\s*=\s*(?:["']|\{\s*[`"'])\/(?!\/)/g,
  /window\.location\.href\s*=\s*["']\/(?!\/)/g,
  /location\.(?:assign|replace)\(\s*["']\/(?!\/)/g,
];
for (const f of srcFiles.filter((p) => /\.(mdx|ts|tsx|astro)$/.test(p))) {
  const content = fs.readFileSync(f, 'utf8');
  for (const pattern of rootRelativePatterns) {
    for (const match of content.matchAll(pattern)) {
      const line = content.slice(0, match.index).split('\n').length;
      errors.push(`Hardcoded root-relative URL at ${f}:${line}: ${match[0].trim()}`);
    }
  }
}

// 6. Verify every interactive lab registers a unique non-empty markLabComplete ID
const labFiles = fs
  .readdirSync('src/components/labs')
  .filter((f) => f.endsWith('.tsx'))
  .sort();
const labIdToFile = new Map();
for (const file of labFiles) {
  const full = path.join('src/components/labs', file);
  const txt = fs.readFileSync(full, 'utf8');
  const ids = new Set([...txt.matchAll(/markLabComplete\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]));
  if (ids.size !== 1) {
    errors.push(`Lab must have exactly one unique markLabComplete("<id>") call: ${full}`);
  }
  for (const id of ids) {
    if (labIdToFile.has(id)) {
      errors.push(`Duplicate lab completion id "${id}" in ${full} and ${labIdToFile.get(id)}`);
    } else {
      labIdToFile.set(id, full);
    }
  }
}
if (labFiles.length !== lessonFiles.length) {
  errors.push(`Lab count (${labFiles.length}) does not match lesson count (${lessonFiles.length})`);
}

// 7. Check the actual destinations, not just two copies of a stale link title.
const { REVIEW } = await loadData('src/data/review.ts');
const { optionOrder } = await loadData('src/lib/quiz.ts');
const usedLabs = new Set();
const codes = new Set();
const questions = new Set();
const positions = [0, 0, 0, 0];
function checkQuestion(question, choices, correct, code) {
  if (!question || questions.has(question) || choices.length < 2 || choices.length > 4 ||
      new Set(choices).size !== choices.length || !Number.isInteger(correct) || correct < 0 || correct >= choices.length) {
    errors.push(`Invalid quiz or duplicate question: ${code}`);
    return;
  }
  questions.add(question);
  positions[optionOrder(question, choices.length).indexOf(correct)]++;
}
for (const item of [...CURRICULUM, ...RUST_CURRICULUM]) {
  const rust = 'chapterCode' in item;
  const code = item.chapterCode ?? item.lessonCode;
  if (codes.has(code)) errors.push(`Duplicate code: ${code}`);
  codes.add(code);
  const group = rust ? RUST_PARTS.find(p => p.part === item.part) : STAGES.find(s => s.stage === item.stage);
  if (group?.name !== (item.partName ?? item.stageName)) errors.push(`Invalid group: ${code}`);
  const target = rust ? CURRICULUM.find(l => l.slug === item.quantLessonSlug) : RUST_CURRICULUM.find(c => c.slug === item.rustChapterSlug);
  if (!target || (item.quantLessonTitle ?? item.rustChapterTitle) !== `${target.chapterCode ?? target.lessonCode}：${target.title}`) {
    errors.push(`Cross-book title or destination mismatch: ${code}`);
  }
  const txt = fs.readFileSync(`src/content/${rust ? 'rust-chapters' : 'lessons'}/${item.slug}.mdx`, 'utf8');
  const quizzes = [...txt.matchAll(/<PredictQuiz\b([\s\S]*?)\n\/>/g)];
  // Parse JSX literals instead of evaluating MDX or assuming a particular quote style.
  const jsx = ts.createSourceFile('quiz.tsx', `<PredictQuiz ${quizzes[0]?.[1] ?? ''} />`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const tag = jsx.statements[0]?.expression;
  const attributes = new Map();
  if (tag && ts.isJsxSelfClosingElement(tag)) {
    for (const attr of tag.attributes.properties) {
      if (!ts.isJsxAttribute(attr) || !attr.initializer) continue;
      attributes.set(attr.name.getText(), ts.isJsxExpression(attr.initializer) ? attr.initializer.expression : attr.initializer);
    }
  }
  if (quizzes.length !== 1 || attributes.get('quizId')?.text !== code || !attributes.get('explanation')?.text) {
    errors.push(`Expected one labeled quiz with explanation: ${code}`);
  }
  const choices = attributes.get('options')?.elements?.map(opt =>
    opt.properties?.find(p => p.name?.getText() === 'text')?.initializer?.text,
  ) ?? [];
  if (!choices.every(x => x?.trim())) errors.push(`Empty quiz option: ${code}`);
  checkQuestion(attributes.get('question')?.text, choices, Number(attributes.get('correctIndex')?.text), code);
  const exam = REVIEW[code];
  if (!exam || exam.length !== 5 || !exam.every(x => x.trim())) errors.push(`Missing review for ${code}`);
  else checkQuestion(exam[0], exam.slice(1, 4), 0, `stage-${code}`);
  if (rust) {
    if (!txt.includes('cargo ') || !txt.includes('/blob/main/code/')) errors.push(`Missing local exercise: ${code}`);
  } else {
    const mounts = [...txt.matchAll(/<(\w+Lab)\b/g)];
    const component = mounts[0]?.[1];
    if (mounts.length !== 1 || usedLabs.has(component) || !labFiles.includes(`${component}.tsx`) ||
        !txt.includes(`import ${component} from '../../components/labs/${component}'`)) errors.push(`Invalid lab mapping for ${code}`);
    usedLabs.add(component);
  }
}
for (const code of Object.keys(REVIEW)) if (!codes.has(code)) errors.push(`Orphan review: ${code}`);
const readingNotes = fs.readFileSync('src/components/ui/ReadingNotes.astro', 'utf8');
const notesTopicsBlock = readingNotes.match(/const topics[\s\S]*?=\s*\{([\s\S]*?)\n\};/)?.[1] ?? '';
const notesTopics = [...notesTopicsBlock.matchAll(/^\s*['"]?([0-9A-Z]+)['"]?\s*:\s*\[([^\]]*)\]/gm)].map((m) => ({
  code: m[1],
  papers: [...m[2].matchAll(/['"]([a-zA-Z0-9]+)['"]/g)].map((p) => p[1]),
}));
const notesCodeSet = new Set(notesTopics.map((item) => item.code));
for (const code of codes) {
  if (!notesCodeSet.has(code)) errors.push(`Missing explicit ReadingNotes mapping for ${code}`);
}
for (const item of notesTopics) {
  if (!codes.has(item.code)) errors.push(`Orphan ReadingNotes mapping for ${item.code}`);
  for (const paper of item.papers) {
    if (!new RegExp(`^\\s*${paper}\\s*:\\s*\\[`, 'm').test(readingNotes)) {
      errors.push(`Unknown ReadingNotes paper "${paper}" referenced by ${item.code}`);
    }
  }
}
if (Math.max(...positions) > questions.size / 2) errors.push('One displayed answer position exceeds 50%');
console.log(`Quiz positions A–D: ${positions.join(' / ')} (${questions.size} questions).`);

const { EXERCISES } = await loadData('src/data/exercises.ts');
let numeric = 0, patches = 0;
for (const [code, item] of Object.entries(EXERCISES)) {
  if (!codes.has(code) || !item.question?.trim() || questions.has(item.question) || !item.explanation?.trim()) {
    errors.push(`Invalid practice question: ${code}`);
  }
  questions.add(item.question);
  if ('answer' in item) {
    numeric++;
    if (!Number.isFinite(item.answer) || !item.unit?.trim()) errors.push(`Invalid calculation: ${code}`);
  } else {
    patches++;
    if (!code.startsWith('R') || !item.broken?.trim() || !Array.isArray(item.fixes) ||
        !item.fixes.length || !item.fixes.every(s=>s.trim())) errors.push(`Invalid code patch: ${code}`);
  }
}
if (numeric < 32 || patches < 12) errors.push('Missing calculation or code exercises');
console.log(`${numeric} calculations, ${patches} code repairs; ${questions.size} total questions.`);

const { PROJECTS } = await loadData('src/data/projects.ts');
const readme = fs.readFileSync('README.md', 'utf8');
if (PROJECTS.length < 5 || new Set(PROJECTS.map(p => p.id)).size !== PROJECTS.length) {
  errors.push('Missing projects or duplicate project IDs');
}
for (const project of PROJECTS) {
  if (!/^[a-z][a-z0-9-]*$/.test(project.id) || !project.title || !project.output || !project.brief ||
      !project.codes.length || !project.codes.every(code => codes.has(code)) ||
      !readme.includes(`/projects/${project.id}/`)) errors.push(`Invalid project or missing README link: ${project.id}`);
}
const stats = [
  `${lessonFiles.length} 篇交易课`, `${labFiles.length} 个交互实验`, `${rustFiles.length} 章 Rust`,
  `${glossaryIds.size} 个术语`, `${questions.size} 道测验`, `${PROJECTS.length} 个综合实践项目`,
];
if (!readme.includes(stats.join('、'))) errors.push(`README counts should be: ${stats.join('、')}`);
for (const label of [`${numeric} 道计算填空`, `${patches} 道 Rust 纠错题`]) {
  if (!readme.includes(label)) errors.push(`Update exercise counts: ${label}`);
}
console.log(`Verified ${PROJECTS.length} project reading lists and README counts.`);

// 8. Verify every AnnotatedCode annotation match actually tokenizes inside its code block (zero dead highlights)
const { tokenizeLine } = await loadData('src/lib/codeTokens.ts');
let annotatedBlocks = 0;
let checkedAnnotations = 0;
const seenConceptIds = new Map();
for (const slug of rustFiles) {
  const txt = fs.readFileSync(`src/content/rust-chapters/${slug}.mdx`, 'utf8');
  for (const m of txt.matchAll(/<AnnotatedCode\b([\s\S]*?)\n\/>/g)) {
    annotatedBlocks++;
    const sf = ts.createSourceFile('ac.tsx', `<AnnotatedCode ${m[1]} />`, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const evalNode = (node) => {
      if (!node) return undefined;
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
      if (ts.isJsxExpression(node)) return evalNode(node.expression);
      if (ts.isArrayLiteralExpression(node)) return node.elements.map(evalNode);
      if (ts.isObjectLiteralExpression(node)) {
        const obj = {};
        for (const p of node.properties) {
          if (ts.isPropertyAssignment(p)) obj[p.name.getText(sf)] = evalNode(p.initializer);
        }
        return obj;
      }
      return undefined;
    };
    const tag = sf.statements[0]?.expression;
    if (!tag || !ts.isJsxSelfClosingElement(tag)) continue;
    let codeStr = '';
    let annotations = [];
    for (const attr of tag.attributes.properties) {
      if (!ts.isJsxAttribute(attr)) continue;
      const name = attr.name.getText(sf);
      if (name === 'code') codeStr = evalNode(attr.initializer) ?? '';
      if (name === 'annotations') annotations = evalNode(attr.initializer) ?? [];
    }
    const lines = codeStr.split('\n');
    for (const ann of annotations) {
      checkedAnnotations++;
      if (!/^r\d{2}-[a-z0-9-]+$/.test(ann.id ?? '')) {
        errors.push(`Invalid concept id "${ann.id}" in ${slug}`);
      } else if (seenConceptIds.has(ann.id)) {
        errors.push(`Duplicate concept id "${ann.id}" in ${slug} and ${seenConceptIds.get(ann.id)}`);
      } else {
        seenConceptIds.set(ann.id, slug);
      }
      const matched = lines.some((line) =>
        tokenizeLine(line, annotations).some((seg) => seg.annotation?.id === ann.id),
      );
      if (!matched) {
        errors.push(`Dead AnnotatedCode highlight "${ann.id}" (match="${ann.match}") in ${slug}`);
      }
    }
  }
}
console.log(`Verified ${checkedAnnotations} AnnotatedCode highlights across ${annotatedBlocks} blocks.`);

if (errors.length > 0) {
  console.error(`Content verification failed with ${errors.length} error(s):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log(
  `Content verification passed: ${lessonFiles.length} lessons, ${labFiles.length} labs, ${rustFiles.length} Rust chapters, ${glossaryIds.size} glossary terms.`,
);
