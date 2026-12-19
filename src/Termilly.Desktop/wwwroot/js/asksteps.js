// @ts-check
// A shell command read out as steps for the permission dialog (js/compactpreview.js): a chain (&&, ||, ;, new lines)
// split into what each part does in plain words, each with its own text exactly as written, a file written from a
// heredoc shown as that file, what runs on another computer over ssh read out as its own steps. Only what it can
// account for whole is read out: a comment, a subshell, && and || in one chain, an option that runs something else
// (ssh -o) or output sent somewhere a step's words don't say gives null, and the dialog shows the command as it is.
// Pure: a command in, steps out.

/** What a part of a step's words is: plain words, a command, path or value, another computer, or a file it writes. */
export const PART = Object.freeze({ text: 'text', code: 'code', host: 'host', file: 'file' });
/** The shells whose commands are read: their quoting and escapes differ. */
export const SHELL = Object.freeze({ bash: 'bash', powershell: 'powershell' });
/** When a step runs, by what joins it to the one before. */
export const STEP_AFTER = Object.freeze({ always: '', worked: 'worked', failed: 'failed' });

/**
 * @typedef {{ kind: string, value: string }} StepPart a PART and its words
 * @typedef {{ says: StepPart[], raw: string, note: string, after: string, body: string | null, nested: Step[] | null, deletes: boolean }} Step
 *   says: what it does; raw: its text exactly as written; note: how (a limit, a filter); after: a STEP_AFTER; body:
 *   the file it writes or the input it gets; nested: the steps it runs on another computer; deletes: it removes files
 */

/** The operators that end a command or join two. */
const JOINS = Object.freeze({ and: '&&', or: '||', pipe: '|', then: ';', background: '&', line: '\n' });
/** A shell's escape character: bash's backslash, PowerShell's backtick (a backslash is a path's there). */
const ESCAPES = Object.freeze({ [SHELL.bash]: '\\', [SHELL.powershell]: '`' });
/** What starts a comment at a word's start, in both shells. */
const COMMENT = '#';
/** Programs read out by what they do. */
const PROGRAM = Object.freeze({ timeout: 'timeout', sudo: 'sudo', ssh: 'ssh', scp: 'scp' });
/** Commands that write their input to a file; tee also takes the file as its word. */
const TEE = 'tee';
const WRITERS = new Set(['cat', TEE]);
/** Commands that change the folder. */
const GOES = new Set(['cd', 'set-location', 'pushd']);
/** Commands that delete files. */
const DELETES = new Set(['rm', 'rmdir', 'del', 'erase', 'rd', 'remove-item', 'ri', 'unlink', 'shred']);
/** Commands that only pass the output on, shown as a note on the step before. */
const FILTERS = new Set(['tail', 'head', 'grep', 'sort', 'uniq', 'wc', 'cut', 'less', 'more', 'cat', 'select-object', 'out-null']);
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
/**
 * Words that start a block of the shell's own (if, for, a function) or end the run early (return, exit): its steps
 * don't simply run one after another.
 */
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'select',
  'function', 'time', 'coproc', '!', '[[', 'foreach', 'switch', 'trap', 'return', 'exit', 'break', 'continue', 'throw', 'exec']);
/** PowerShell's switch that only says what a command would do, or any start of its name, which PowerShell takes too. */
const SIMULATES = /^-w(h(a(t(i(f)?)?)?)?)?(:|$)/i;
/** What the local shell may expand (variables, commands, file names, ~) before ssh sends the text on. */
const EXPANDS = /[$`*?[~{]/;
/** A word in single quotes, as written: nothing in it is expanded. */
const SINGLE_QUOTED = /^'[^']*'$/;
/**
 * The ssh and scp options read out: ones that change nothing about what runs where (quiet, verbose, a port, a key, a
 * user, a tty, compression, recursion) and those of them that take a value. Any other (-o ProxyCommand, -F, -J) can
 * run something else, so the command isn't read out.
 */
const SSH_PLAIN_OPTIONS = new Set(['-q', '-v', '-t', '-T', '-4', '-6', '-C', '-r', '-p', '-P', '-i', '-l']);
const SSH_VALUE_OPTIONS = new Set(['-p', '-P', '-i', '-l']);
/** The home folder, where cd with nothing goes and scp's host: copies to. */
const HOME = '~';
const NOTE_JOIN = '; ';

/**
 * @typedef {{ value: string, raw: string }} Word a word as the shell reads it (quotes taken off) and as written
 * @typedef {{ words: Word[], redirects: { op: string, target: string }[], heredoc: { body: string[] } | null, join: string, start: number, end: number }} Simple
 *   one command; join: the operator after it ('' at the end); start, end: where its text is in the command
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
 * The command's steps, or null when it can't be read out whole.
 * @param {string} command
 * @param {string} [shell] a SHELL
 * @returns {Step[] | null}
 */
export function commandSteps(command, shell = SHELL.bash) {
  const simples = split(command, shell === SHELL.powershell ? ESCAPES[SHELL.powershell] : ESCAPES[SHELL.bash]);
  if (!simples || !simples.length) return null;
  // With both, "only if the step before worked" isn't true of a step after one that was skipped.
  const joins = new Set(simples.map(s => s.join));
  if (joins.has(JOINS.and) && joins.has(JOINS.or)) return null;
  if (simples.some(s => KEYWORDS.has((s.words[0]?.raw ?? '').toLowerCase()))) return null;
  /** @type {Step[]} */
  const steps = [];
  /** @type {string} */
  let after = STEP_AFTER.always;
  for (let i = 0; i < simples.length; i++) {
    const pipeline = [simples[i]];
    while (simples[i].join === JOINS.pipe && i + 1 < simples.length) pipeline.push(simples[++i]);
    const step = pipelineStep(pipeline, command, shell);
    if (!step) return null;
    steps.push({ ...step, after });
    const join = simples[i].join;
    after = join === JOINS.and ? STEP_AFTER.worked : join === JOINS.or ? STEP_AFTER.failed : STEP_AFTER.always;
  }
  return steps;
}

/**
 * A pipeline as one step: what its first command does, and the filters its output goes through as a note; a
 * pipeline into anything else runs as written.
 * @param {Simple[]} pipeline
 * @param {string} command the whole command, which the pipeline's text is part of
 * @param {string} shell
 * @returns {Step | null}
 */
function pipelineStep(pipeline, command, shell) {
  const raw = command.slice(pipeline[0].start, pipeline[pipeline.length - 1].end).trim();
  const first = { ...pipeline[0], raw: command.slice(pipeline[0].start, pipeline[0].end).trim() };
  const step = simpleStep(first, raw, shell);
  if (!step) return null;
  const through = pipeline.slice(1);
  if (!through.length) return step;
  // Its input below wouldn't show.
  if (pipeline.some(s => s.heredoc)) return null;
  const filters = through.every(s => !s.redirects.length && FILTERS.has(s.words[0]?.value.toLowerCase() ?? ''));
  return filters
    ? { ...step, note: notes(step.note, `output through ${command.slice(through[0].start, through[through.length - 1].end).trim()}`) }
    : { ...step, says: say`Runs ${code(raw)}`, nested: null, deletes: false };
}

/**
 * One command's step.
 * @param {Simple & { raw: string }} simple
 * @param {string} raw the pipeline's text, which the step carries
 * @param {string} shell
 * @returns {Step | null}
 */
function simpleStep(simple, raw, shell) {
  const words = simple.words.slice();
  const sets = [];
  while (words.length && ASSIGNMENT.test(words[0].value)) sets.push(/** @type {Word} */ (words.shift()));
  /** @type {Step} */
  const base = { says: [], raw, note: '', after: STEP_AFTER.always, body: simple.heredoc ? simple.heredoc.body.join('\n') : null, nested: null, deletes: false };
  if (words.length) return commandStep(words, simple, base, shell) ?? runs(simple, base);
  if (!sets.length || simple.redirects.length || simple.heredoc) return null;
  return { ...base, says: sets.flatMap((w, i) => (i ? say`and ${code(name(w))} to ${code(value(w))}` : say`Sets ${code(name(w))} to ${code(value(w))}`)) };
}

/**
 * A command read out as running what it says, exactly as written.
 * @param {Simple & { raw: string }} simple
 * @param {Step} base
 * @returns {Step}
 */
function runs(simple, base) {
  return { ...base, says: simple.heredoc ? say`Runs ${code(simple.raw)} with the input below` : say`Runs ${code(simple.raw)}` };
}

/**
 * What a command does, by its program; null for one read out as running what it says.
 * @param {Word[]} words
 * @param {Simple & { raw: string }} simple
 * @param {Step} base
 * @param {string} shell
 * @returns {Step | null}
 */
function commandStep(words, simple, base, shell) {
  const program = words[0].value.toLowerCase();
  const args = words.slice(1);
  if (args.some(a => SIMULATES.test(a.value))) return null;
  if (program === PROGRAM.timeout && args.length > 1) {
    const inner = commandStep(args.slice(1), simple, base, shell);
    return inner && { ...inner, note: notes(`stops after ${args[0].value}${/^\d+$/.test(args[0].value) ? ' s' : ''}`, inner.note) };
  }
  if (program === PROGRAM.sudo && args.length) {
    const inner = commandStep(args, simple, base, shell);
    return inner && { ...inner, note: notes('as root (sudo)', inner.note) };
  }
  if (simple.heredoc) return writesStep(program, args, simple, base);
  // Its output going to a file is something its words wouldn't say.
  if (simple.redirects.length) return null;
  if (GOES.has(program) && args.length <= 1) return { ...base, says: say`Goes to ${code(args[0]?.value ?? HOME)}` };
  if (program === PROGRAM.ssh) return sshStep(args, base, shell);
  if (program === PROGRAM.scp) return scpStep(args, base);
  const targets = operands(args);
  if (DELETES.has(program) && targets.length) return { ...base, deletes: true, says: say`Deletes ${code(targets.join(' '))}` };
  return null;
}

/**
 * cat or tee writing its heredoc to one file, and nothing else; null for anything else.
 * @param {string} program
 * @param {Word[]} args
 * @param {Simple} simple
 * @param {Step} base
 * @returns {Step | null}
 */
function writesStep(program, args, simple, base) {
  if (!WRITERS.has(program)) return null;
  const [out, ...more] = simple.redirects;
  const toFile = out && !more.length && (out.op === TO_FILE.write || out.op === TO_FILE.add) && !args.length;
  const teeOne = !out && program === TEE && args.length === 1 && !args[0].value.startsWith('-');
  if (!toFile && !teeOne) return null;
  const target = file(toFile ? out.target : args[0].value);
  return { ...base, says: out?.op === TO_FILE.add ? say`Adds to the file ${target}` : say`Writes the file ${target}` };
}

/**
 * ssh: on which computer, and what runs there as steps of their own; null with an option it can't account for.
 * @param {Word[]} args
 * @param {Step} base
 * @param {string} shell
 * @returns {Step | null}
 */
function sshStep(args, base, shell) {
  const rest = afterOptions(args);
  if (!rest?.length) return null;
  // ssh joins its words with spaces, and the other computer's shell reads them again: only one word, which this
  // shell didn't expand, is what runs there.
  const [at, word, ...more] = rest;
  if (more.length || (word && EXPANDS.test(word.value) && !SINGLE_QUOTED.test(word.raw))) return null;
  const there = host(at.value);
  const remote = word?.value ?? '';
  if (!remote) return { ...base, says: say`Opens a shell on ${there}` };
  // The other computer's shell is bash-like, whatever this one's is.
  const nested = commandSteps(remote, shell === SHELL.powershell ? SHELL.bash : shell);
  return nested ? { ...base, says: say`On ${there} runs`, nested } : { ...base, says: say`On ${there} runs ${code(remote)}` };
}

/**
 * scp: what it copies, from where to where; null with an option it can't account for.
 * @param {Word[]} args
 * @param {Step} base
 * @returns {Step | null}
 */
function scpStep(args, base) {
  const paths = afterOptions(args)?.map(w => w.value);
  if (!paths || paths.length < 2) return null;
  const to = paths[paths.length - 1];
  const from = paths.slice(0, -1);
  const remoteTo = REMOTE.exec(to);
  if (remoteTo) return { ...base, says: say`Copies ${code(from.join(' '))} to ${host(remoteTo[1])} as ${code(remoteTo[2] || HOME)}` };
  const remoteFrom = REMOTE.exec(from[0]);
  if (remoteFrom) return { ...base, says: say`Copies ${code(remoteFrom[2])} from ${host(remoteFrom[1])} to ${code(to)}` };
  return { ...base, says: say`Copies ${code(from.join(' '))} to ${code(to)}` };
}

/**
 * The words after a command's options (and the values of those that take one); null for an option it doesn't know.
 * @param {Word[]} args
 */
function afterOptions(args) {
  let i = 0;
  while (i < args.length && args[i].value.startsWith('-') && args[i].value !== END_OF_OPTIONS) {
    if (!SSH_PLAIN_OPTIONS.has(args[i].value)) return null;
    i += SSH_VALUE_OPTIONS.has(args[i].value) ? 2 : 1;
  }
  if (args[i]?.value === END_OF_OPTIONS) i++;
  return args.slice(i);
}

/**
 * A command's words that aren't options: all of them after "--".
 * @param {Word[]} args
 */
function operands(args) {
  const end = args.findIndex(w => w.value === END_OF_OPTIONS);
  const before = end < 0 ? args : args.slice(0, end);
  return [...before.filter(w => !w.value.startsWith('-')), ...(end < 0 ? [] : args.slice(end + 1))].map(w => w.value);
}
/** @param {Word} w */
const name = w => w.value.slice(0, w.value.indexOf('='));
/** @param {Word} w */
const value = w => w.value.slice(w.value.indexOf('=') + 1);

/**
 * The command cut into simple commands with what joins them; null when it can't be cut with certainty: an open
 * quote, a comment, a heredoc that never ends, a subshell or group, a nested command it can't follow.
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
    const at = reader.at;
    if (reader.atComment()) return null;
    const op = reader.operator();
    if (op === null) return null;
    if (op) {
      if (!current.words.length && !current.redirects.length) {
        if (op === JOINS.line || op === JOINS.then) continue;
        return null;
      }
      // In the background, it runs alongside the steps after it: not a step before them.
      if (op === JOINS.background) return null;
      simples.push({ ...current, end: at, join: op });
      current = newSimple();
      continue;
    }
    if (current.start < 0) current.start = at;
    if (!readToken(reader, current)) return null;
  }
  // A heredoc whose line never ended, or whose delimiter never came.
  if (reader.pending.length || reader.unclosed) return null;
  if (current.words.length || current.redirects.length) simples.push({ ...current, end: reader.at });
  return simples;
}

/**
 * A redirection or a word, onto the command; false for one that can't be read.
 * @param {Reader} reader
 * @param {Simple} current
 */
function readToken(reader, current) {
  const redirect = reader.redirect();
  if (redirect === null) return false;
  if (redirect) {
    // A second heredoc's body wouldn't show: only one is read out.
    if (redirect.heredoc && (current.heredoc || reader.heredocs++)) return false;
    if (redirect.heredoc) current.heredoc = redirect.heredoc;
    else current.redirects.push({ op: redirect.op, target: redirect.target });
    return true;
  }
  const word = reader.word();
  if (word) current.words.push(word);
  return !!word;
}

/** @returns {Simple} */
const newSimple = () => ({ words: [], redirects: [], heredoc: null, join: '', start: -1, end: -1 });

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
    /** The heredocs read so far. */
    this.heredocs = 0;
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
      const word = this.atComment() ? null : this.word();
      // Only a quoted delimiter keeps the body as written: else the shell expands $ and ` in it.
      if (!word || tabs || word.raw === word.value) return null;
      const target = { body: /** @type {string[]} */ ([]) };
      this.pending.push({ delimiter: word.value, tabs, target });
      return { op: HEREDOC, target: word.value, heredoc: target };
    }
    const op = REDIRECTS.find(r => this.text.startsWith(r, this.at));
    if (!op) return '';
    this.at += op.length;
    if (op === BOTH_OUTPUTS) return { op, target: '' };
    this.skipBlanks();
    const word = this.atComment() ? null : this.word();
    return word ? { op, target: word.value } : null;
  }

  /** A comment starts here: the rest of the line isn't the shell's. */
  atComment() {
    return this.text[this.at] === COMMENT;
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
