// @ts-check
// A shell command read out as steps for the permission dialog (js/compactpreview.js): a chain (&&, ||, ;, new lines)
// split into what each part does in plain words, a file written from a heredoc shown as that file, what runs on another
// computer over ssh read out as its own steps. A command that can't be read with certainty (an open quote, a subshell)
// gives null, and the dialog shows the command as it is. Pure: a command in, steps out.

/** What a part of a step's words is: plain words, a command, path or value, another computer, or a file it writes. */
export const PART = Object.freeze({ text: 'text', code: 'code', host: 'host', file: 'file' });
/** The shells whose commands are read: their quoting and escapes differ. */
export const SHELL = Object.freeze({ bash: 'bash', powershell: 'powershell' });
/** When a step runs, by what joins it to the one before. */
export const STEP_AFTER = Object.freeze({ always: '', worked: 'worked', failed: 'failed' });

/**
 * @typedef {{ kind: string, value: string }} StepPart a PART and its words
 * @typedef {{ says: StepPart[], note: string, after: string, body: string | null, nested: Step[] | null, deletes: boolean }} Step
 *   says: what it does; note: how (a limit, a filter); after: a STEP_AFTER; body: the file it writes or the input it
 *   gets; nested: the steps it runs on another computer; deletes: it removes files
 */

/** The operators that end a command or join two. */
const JOINS = Object.freeze({ and: '&&', or: '||', pipe: '|', then: ';', background: '&', line: '\n' });
/** A shell's escape character: bash's backslash, PowerShell's backtick (a backslash is a path's there). */
const ESCAPES = Object.freeze({ [SHELL.bash]: '\\', [SHELL.powershell]: '`' });
/** Programs read out by what they do. */
const PROGRAM = Object.freeze({ timeout: 'timeout', sudo: 'sudo', ssh: 'ssh', scp: 'scp' });
/** Commands that write their input to a file. */
const WRITERS = new Set(['cat', 'tee']);
/** Commands that change the folder. */
const GOES = new Set(['cd', 'set-location', 'pushd']);
/** Commands that delete files. */
const DELETES = new Set(['rm', 'rmdir', 'del', 'erase', 'rd', 'remove-item', 'ri', 'unlink', 'shred']);
/** Commands that only pass the output on, shown as a note on the step before. */
const FILTERS = new Set(['tail', 'head', 'grep', 'sort', 'uniq', 'wc', 'cut', 'less', 'more', 'cat', 'tee', 'select-object', 'out-null']);
/** A word that sets a variable. */
const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
/** A remote path: host:path, not a Windows drive (C:/...). */
const REMOTE = /^([^/\\:]{2,}):(.*)$/;
/** Redirections: the ones that send the output to a file, both outputs to one place; all of them, longest first. */
const TO_FILE = Object.freeze({ write: '>', add: '>>' });
const BOTH_OUTPUTS = '2>&1';
const ALL_OUTPUT = '&>';
const REDIRECTS = [BOTH_OUTPUTS, ALL_OUTPUT, '2>>', '2>', TO_FILE.add, TO_FILE.write, '<'];
const HEREDOC = '<<';
const HERESTRING = '<<<';
/** The word after which nothing is an option. */
const END_OF_OPTIONS = '--';
/** Options of ssh and scp that take a value. */
const SSH_VALUE_OPTIONS = new Set(['-p', '-P', '-i', '-l', '-o', '-F', '-J', '-c', '-b', '-D', '-L', '-R', '-W', '-S', '-E', '-m', '-Q', '-w', '-B']);
/** The home folder, where cd with nothing goes and scp's host: copies to. */
const HOME = '~';
const NOTE_JOIN = '; ';

/**
 * @typedef {{ value: string, raw: string }} Word a word as the shell reads it (quotes taken off) and as written
 * @typedef {{ words: Word[], redirects: { op: string, target: string }[], heredoc: { body: string[] } | null, join: string }} Simple
 *   one command; join: the operator after it ('' at the end)
 */

/** @param {string} value */
const code = value => ({ kind: PART.code, value });
/** @param {string} value */
const host = value => ({ kind: PART.host, value });
/** @param {string} value */
const file = value => ({ kind: PART.file, value });

/**
 * A step's words, written as a sentence with its parts in it: say`Copies ${code(a)} to ${host(b)}`.
 * @param {TemplateStringsArray} words
 * @param {...StepPart} parts
 * @returns {StepPart[]}
 */
function say(words, ...parts) {
  return words.flatMap((text, i) => [...(text.trim() ? [{ kind: PART.text, value: text.trim() }] : []), ...(i < parts.length ? [parts[i]] : [])]);
}

/**
 * Notes as one.
 * @param {string[]} notes
 */
const notes = (...notes) => notes.filter(Boolean).join(NOTE_JOIN);

/**
 * The command's steps, or null when it can't be read with certainty.
 * @param {string} command
 * @param {string} [shell] a SHELL
 * @returns {Step[] | null}
 */
export function commandSteps(command, shell = SHELL.bash) {
  const simples = split(command, shell === SHELL.powershell ? ESCAPES[SHELL.powershell] : ESCAPES[SHELL.bash]);
  if (!simples || !simples.length) return null;
  /** @type {Step[]} */
  const steps = [];
  /** @type {string} */
  let after = STEP_AFTER.always;
  for (let i = 0; i < simples.length; i++) {
    const pipeline = [simples[i]];
    while (simples[i].join === JOINS.pipe && i + 1 < simples.length) pipeline.push(simples[++i]);
    const step = pipelineStep(pipeline, shell);
    if (!step) return null;
    steps.push({ ...step, after });
    const join = simples[i].join;
    after = join === JOINS.and ? STEP_AFTER.worked : join === JOINS.or ? STEP_AFTER.failed : STEP_AFTER.always;
  }
  return steps;
}

/**
 * A command as written.
 * @param {Simple} simple
 */
const written = simple => simple.words.map(w => w.raw).join(' ');

/**
 * A pipeline as one step: what its first command does, and the commands its output goes through as a note.
 * @param {Simple[]} pipeline
 * @param {string} shell
 * @returns {Step | null}
 */
function pipelineStep(pipeline, shell) {
  const step = simpleStep(pipeline[0], shell);
  if (!step) return null;
  const through = pipeline.slice(1);
  if (!through.length) return step;
  return through.every(s => FILTERS.has(s.words[0]?.value.toLowerCase() ?? ''))
    ? { ...step, note: notes(step.note, `output through ${through.map(written).join(` ${JOINS.pipe} `)}`) }
    : { ...step, says: say`Runs ${code(pipeline.map(written).join(` ${JOINS.pipe} `))}` };
}

/**
 * One command's step.
 * @param {Simple} simple
 * @param {string} shell
 * @returns {Step | null}
 */
function simpleStep(simple, shell) {
  const words = simple.words.slice();
  const sets = [];
  while (words.length && ASSIGNMENT.test(words[0].value)) sets.push(/** @type {Word} */ (words.shift()));
  /** @type {Step} */
  const base = { says: [], note: '', after: STEP_AFTER.always, body: simple.heredoc ? simple.heredoc.body.join('\n') : null, nested: null, deletes: false };
  if (words.length) return commandStep(words, simple, base, shell);
  if (!sets.length) return null;
  return { ...base, says: sets.flatMap((w, i) => (i ? say`and ${code(name(w))} to ${code(value(w))}` : say`Sets ${code(name(w))} to ${code(value(w))}`)) };
}

/**
 * What a command does, by its program.
 * @param {Word[]} words
 * @param {Simple} simple
 * @param {Step} base
 * @param {string} shell
 * @returns {Step | null}
 */
function commandStep(words, simple, base, shell) {
  const program = words[0].value.toLowerCase();
  const args = words.slice(1);
  const out = simple.redirects.find(r => r.op === TO_FILE.write || r.op === TO_FILE.add);
  if (program === PROGRAM.timeout && args.length > 1) {
    const inner = commandStep(args.slice(1), simple, base, shell);
    return inner && { ...inner, note: notes(`stops after ${args[0].value}${/^\d+$/.test(args[0].value) ? ' s' : ''}`, inner.note) };
  }
  if (program === PROGRAM.sudo && args.length) {
    const inner = commandStep(args, simple, base, shell);
    return inner && { ...inner, note: notes('as root (sudo)', inner.note) };
  }
  if (simple.heredoc && WRITERS.has(program) && (out || args.length)) {
    const target = file(out?.target ?? args[args.length - 1].value);
    return { ...base, says: out?.op === TO_FILE.add ? say`Adds to the file ${target}` : say`Writes the file ${target}` };
  }
  if (GOES.has(program)) return { ...base, says: say`Goes to ${code(args.map(w => w.value).join(' ') || HOME)}` };
  if (program === PROGRAM.ssh) return sshStep(args, base, shell);
  if (program === PROGRAM.scp) return scpStep(args, base);
  if (DELETES.has(program)) return { ...base, deletes: true, says: say`Deletes ${code(operands(args).join(' '))}` };
  const redirects = simple.redirects.map(r => (r.target ? `${r.op} ${r.target}` : r.op));
  // Variables set for it show with it; timeout and sudo are notes, so they don't.
  const own = words[0] === simple.words.find(w => !ASSIGNMENT.test(w.value));
  const shown = code([...(own ? simple.words : words).map(w => w.raw), ...redirects].join(' '));
  return { ...base, note: out ? `output to ${out.target}` : '', says: simple.heredoc ? say`Runs ${shown} with the input below` : say`Runs ${shown}` };
}

/**
 * ssh: on which computer, and what runs there as steps of their own.
 * @param {Word[]} args
 * @param {Step} base
 * @param {string} shell
 * @returns {Step | null}
 */
function sshStep(args, base, shell) {
  const rest = afterOptions(args);
  if (!rest.length) return null;
  const there = host(rest[0].value);
  const remote = rest.slice(1).map(w => (rest.length === 2 ? w.value : w.raw)).join(' ');
  if (!remote) return { ...base, says: say`Opens a shell on ${there}` };
  // The other computer's shell is bash-like, whatever this one's is.
  const nested = commandSteps(remote, shell === SHELL.powershell ? SHELL.bash : shell);
  return nested ? { ...base, says: say`On ${there} runs`, nested } : { ...base, says: say`On ${there} runs ${code(remote)}` };
}

/**
 * scp: what it copies, from where to where.
 * @param {Word[]} args
 * @param {Step} base
 * @returns {Step | null}
 */
function scpStep(args, base) {
  const paths = afterOptions(args).map(w => w.value);
  if (paths.length < 2) return null;
  const to = paths[paths.length - 1];
  const from = paths.slice(0, -1);
  const remoteTo = REMOTE.exec(to);
  if (remoteTo) return { ...base, says: say`Copies ${code(from.join(' '))} to ${host(remoteTo[1])} as ${code(remoteTo[2] || HOME)}` };
  const remoteFrom = REMOTE.exec(from[0]);
  if (remoteFrom) return { ...base, says: say`Copies ${code(remoteFrom[2])} from ${host(remoteFrom[1])} to ${code(to)}` };
  return { ...base, says: say`Copies ${code(from.join(' '))} to ${code(to)}` };
}

/**
 * The words after a command's options (and the values of those that take one).
 * @param {Word[]} args
 */
function afterOptions(args) {
  let i = 0;
  while (i < args.length && args[i].value.startsWith('-') && args[i].value !== END_OF_OPTIONS) i += SSH_VALUE_OPTIONS.has(args[i].value) ? 2 : 1;
  if (args[i]?.value === END_OF_OPTIONS) i++;
  return args.slice(i);
}

/**
 * A command's words that aren't options.
 * @param {Word[]} args
 */
const operands = args => args.filter(w => !w.value.startsWith('-')).map(w => w.value);
/** @param {Word} w */
const name = w => w.value.slice(0, w.value.indexOf('='));
/** @param {Word} w */
const value = w => w.value.slice(w.value.indexOf('=') + 1);

/**
 * The command cut into simple commands with what joins them; null when it can't be cut with certainty: an open
 * quote, a heredoc that never ends, a subshell or group, a nested command it can't follow.
 * @param {string} text
 * @param {string} escape the shell's escape character
 * @returns {Simple[] | null}
 */
function split(text, escape) {
  const reader = new Reader(text, escape);
  /** @type {Simple[]} */
  const simples = [];
  let current = newSimple();
  while (!reader.done()) {
    reader.skipBlanks();
    if (reader.done()) break;
    const op = reader.operator();
    if (op === null) return null;
    if (op) {
      if (!current.words.length && !current.redirects.length) {
        if (op === JOINS.line || op === JOINS.then) continue;
        return null;
      }
      current.join = op === JOINS.background ? JOINS.then : op;
      simples.push(current);
      current = newSimple();
      continue;
    }
    const redirect = reader.redirect();
    if (redirect === null) return null;
    if (redirect) {
      if (redirect.heredoc) current.heredoc = redirect.heredoc;
      else current.redirects.push({ op: redirect.op, target: redirect.target });
      continue;
    }
    const word = reader.word();
    if (!word) return null;
    current.words.push(word);
  }
  // A heredoc whose line never ended, or whose delimiter never came.
  if (reader.pending.length || reader.unclosed) return null;
  if (current.words.length || current.redirects.length) simples.push(current);
  return simples;
}

/** @returns {Simple} */
const newSimple = () => ({ words: [], redirects: [], heredoc: null, join: '' });

/** Reads a command's text a token at a time. */
class Reader {
  /**
   * @param {string} text
   * @param {string} escape
   */
  constructor(text, escape) {
    this.text = text;
    this.escape = escape;
    this.at = 0;
    /** The heredoc delimiters waiting for the next line. @type {{ delimiter: string, tabs: boolean, target: { body: string[] } }[]} */
    this.pending = [];
    /** A heredoc ran to the end of the text without its delimiter. */
    this.unclosed = false;
  }

  done() {
    return this.at >= this.text.length;
  }

  skipBlanks() {
    while (!this.done() && (this.text[this.at] === ' ' || this.text[this.at] === '\t')) this.at++;
    if (this.text.startsWith(`${this.escape}\n`, this.at)) {
      this.at += 2;
      this.skipBlanks();
    }
  }

  /** The operator here: '' for none, null for one that can't be followed (a subshell, a group). */
  operator() {
    const ch = this.text[this.at];
    if (ch === '(' || ch === '{' || ch === ')' || ch === '}') return null;
    for (const op of [JOINS.and, JOINS.or, JOINS.pipe, JOINS.then, JOINS.line]) {
      if (this.text.startsWith(op, this.at)) {
        this.at += op.length;
        if (op === JOINS.line) this.readPending();
        return op;
      }
    }
    if (ch === JOINS.background && !this.text.startsWith(ALL_OUTPUT, this.at)) {
      this.at++;
      return JOINS.background;
    }
    return '';
  }

  /**
   * A redirection here, '' for none, null for one with no target.
   * @returns {{ op: string, target: string, heredoc?: { body: string[] } } | '' | null}
   */
  redirect() {
    if (this.text.startsWith(HERESTRING, this.at)) return '';
    if (this.text.startsWith(HEREDOC, this.at)) {
      this.at += HEREDOC.length;
      const tabs = this.text[this.at] === '-';
      if (tabs) this.at++;
      this.skipBlanks();
      const word = this.word();
      if (!word) return null;
      const target = { body: /** @type {string[]} */ ([]) };
      this.pending.push({ delimiter: word.value, tabs, target });
      return { op: HEREDOC, target: word.value, heredoc: target };
    }
    const op = REDIRECTS.find(r => this.text.startsWith(r, this.at));
    if (!op) return '';
    this.at += op.length;
    if (op === BOTH_OUTPUTS) return { op, target: '' };
    this.skipBlanks();
    const word = this.word();
    return word ? { op, target: word.value } : null;
  }

  /** At a line's end with heredocs waiting: their bodies, up to each one's delimiter. */
  readPending() {
    for (const doc of this.pending) {
      for (;;) {
        if (this.done()) {
          this.unclosed = true;
          break;
        }
        const end = this.text.indexOf('\n', this.at);
        const line = this.text.slice(this.at, end < 0 ? undefined : end);
        this.at = end < 0 ? this.text.length : end + 1;
        if ((doc.tabs ? line.replace(/^\t+/, '') : line) === doc.delimiter) break;
        doc.target.body.push(line);
      }
    }
    this.pending = [];
  }

  /** A word, its quotes taken off; null for an open quote or a nested command it can't follow. @returns {Word | null} */
  word() {
    const start = this.at;
    let value = '';
    while (!this.done()) {
      const ch = this.text[this.at];
      if (' \t\n;&|<>'.includes(ch) || ((ch === '(' || ch === ')') && !value)) break;
      if (ch === this.escape && this.at + 1 < this.text.length) {
        value += this.text[this.at + 1];
        this.at += 2;
      } else if (ch === '\'' || ch === '"') {
        const end = this.closing(ch);
        if (end < 0) return null;
        value += this.text.slice(this.at + 1, end);
        this.at = end + 1;
      } else if (ch === '$' && this.text[this.at + 1] === '(') {
        const end = this.closingParen(this.at + 1);
        if (end < 0) return null;
        value += this.text.slice(this.at, end + 1);
        this.at = end + 1;
      } else if (ch === '`' && this.escape !== '`') {
        const end = this.text.indexOf('`', this.at + 1);
        if (end < 0) return null;
        value += this.text.slice(this.at, end + 1);
        this.at = end + 1;
      } else {
        value += ch;
        this.at++;
      }
    }
    return this.at > start ? { value, raw: this.text.slice(start, this.at) } : null;
  }

  /**
   * Where a quote opened here closes; -1 for never. In double quotes the escape character skips the next one.
   * @param {string} quote
   */
  closing(quote) {
    for (let i = this.at + 1; i < this.text.length; i++) {
      if (quote === '"' && this.text[i] === this.escape) i++;
      else if (this.text[i] === quote) return i;
    }
    return -1;
  }

  /**
   * Where the parenthesis opened at `from` closes, quotes inside counted; -1 for never.
   * @param {number} from
   */
  closingParen(from) {
    let depth = 0;
    /** @type {string | null} */
    let quote = null;
    for (let i = from; i < this.text.length; i++) {
      const ch = this.text[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '\'' || ch === '"') quote = ch;
      else if (ch === '(') depth++;
      else if (ch === ')' && --depth === 0) return i;
    }
    return -1;
  }
}
