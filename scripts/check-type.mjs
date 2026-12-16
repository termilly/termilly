// Keeps the page's text on one type system (css/base.css): sizes from --title-size, --body-size and --detail-size, the
// two weights (regular and semibold) and the theme's text colours. Each stylesheet's raw sizes, other weights and
// written-out text colours are counted; scripts/baselines/type.json holds the counts when the check began. The check
// fails when a count grows (new text off the system) and when one shrinks, until the baseline is updated
// (`node scripts/check-type.mjs --update`), so the baseline only ever comes down. `--report` lists every one found.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baselineFile = path.join(repo, 'scripts/baselines/type.json');
const stylesheets = path.join(repo, 'src/Termilly.Desktop/wwwroot/css');
const UPDATE = '--update';
const REPORT = '--report';

/** What's counted, by name: each pattern finds one declaration off the system. */
const RULES = Object.freeze({
  size: /(?:^|[;{\s])font-size:\s*[\d.]+(?:px|pt|rem)\b/g,
  shorthand: /(?:^|[;{\s])font:[^;}]*?[\d.]+(?:px|pt|rem)\b/g,
  weight: /(?:^|[;{\s])(?:font-weight:\s*(?:500|[7-9]00|[1-3]00|bold|bolder|lighter)\b|font:\s*(?:500|[7-9]00|[1-3]00|bold)\s)/g,
  colour: /(?:^|[;{\s])color:\s*(?:#[\da-f]{3,8}\b|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\()/gi,
});

/** The stylesheet with its comments blanked out, line breaks kept, so a line number found still holds. */
const withoutComments = text => text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));

/** @param {string} text @returns {Record<string, { line: number, text: string }[]>} */
function findings(text) {
  const css = withoutComments(text);
  const lineOf = index => css.slice(0, index).split('\n').length;
  return Object.fromEntries(Object.entries(RULES).map(([name, pattern]) =>
    [name, [...css.matchAll(pattern)].map(m => ({ line: lineOf(m.index), text: m[0].trim().replace(/^[;{]\s*/, '') }))]));
}

function measure() {
  /** @type {Record<string, Record<string, { line: number, text: string }[]>>} */
  const result = {};
  for (const name of fs.readdirSync(stylesheets).filter(n => n.endsWith('.css')).sort()) {
    const found = findings(fs.readFileSync(path.join(stylesheets, name), 'utf8'));
    const kept = Object.fromEntries(Object.entries(found).filter(([, list]) => list.length));
    if (Object.keys(kept).length) result[`css/${name}`] = kept;
  }
  return result;
}

/** @param {ReturnType<typeof measure>} measured */
const countsOf = measured => Object.fromEntries(Object.entries(measured).map(([file, rules]) =>
  [file, Object.fromEntries(Object.entries(rules).map(([rule, list]) => [rule, list.length]))]));

/** @param {Record<string, Record<string, number>>} counts @param {Record<string, Record<string, number>>} baseline */
function differences(counts, baseline) {
  const problems = [];
  for (const file of new Set([...Object.keys(counts), ...Object.keys(baseline)])) {
    for (const rule of Object.keys(RULES)) {
      const now = counts[file]?.[rule] ?? 0, before = baseline[file]?.[rule] ?? 0;
      if (now > before) problems.push(`${file}: ${now - before} new ${rule} off the type system (see css/base.css)`);
      else if (now < before) problems.push(`${file}: ${before - now} fewer ${rule}: run node scripts/check-type.mjs ${UPDATE}`);
    }
  }
  return problems;
}

const measured = measure();
if (process.argv.includes(REPORT)) {
  for (const [file, rules] of Object.entries(measured))
    for (const list of Object.values(rules)) for (const f of list) console.log(`${file}:${f.line}  ${f.text}`);
  process.exit(0);
}
if (process.argv.includes(UPDATE)) {
  fs.mkdirSync(path.dirname(baselineFile), { recursive: true });
  fs.writeFileSync(baselineFile, JSON.stringify(countsOf(measured), null, 2) + '\n');
  console.log(`Updated ${path.relative(repo, baselineFile)}.`);
  process.exit(0);
}
const baseline = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, 'utf8')) : {};
const problems = differences(countsOf(measured), baseline);
for (const problem of problems) console.error(problem);
process.exit(problems.length ? 1 : 0);
