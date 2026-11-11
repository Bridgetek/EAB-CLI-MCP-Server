import type { CatalogEntry, CatalogSearchHit, IntentAnalysis } from './types.js';
import {
  buildExampleInvocation,
  describeEntry,
  findCatalogEntry,
  getRequiredFlags,
  isPositionalArgument,
} from './catalog.js';

/** Message catalog (from the spec) used for all user-facing output strings. */
type Messages = Record<string, string>;

function fmt(messages: Messages, key: string, vars?: Record<string, unknown>): string {
  const template = messages[key];
  if (template === undefined) {
    return key;
  }
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars && name in vars ? String(vars[name]) : match,
  );
}

/** Words that carry little ranking signal and would pollute the scoring. */
const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it',
  'my', 'of', 'on', 'please', 'that', 'the', 'this', 'to', 'use', 'using', 'want', 'we', 'what', 'which', 'with',
  'you', 'your', 'file', 'files', 'make', 'need', 'help', 'can', 'could', 'would', 'should', 'me', 'i', 'get', 'do', 'my',
]);

/** Common abbreviations / synonyms so "img" matches "image", "cvt" matches "convert", etc. */
const TOKEN_ALIASES: Record<string, string> = {
  img: 'image',
  cvt: 'convert',
  jpg: 'jpeg',
  prog: 'program',
  gen: 'generate',
  ttf: 'font',
  otf: 'font',
  gif: 'animation',
  mp4: 'video',
  wav: 'audio',
  png: 'image',
  bmp: 'image',
};

function normalizeToken(token: string): string {
  return TOKEN_ALIASES[token] ?? token;
}

/** Split free text into lowercase alpha-numeric, alias-normalized tokens. */
function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token))
    .map(normalizeToken);
}

/** Prefix / substring aware match: "img" matches "image", "flash" matches "flash_prog", etc. */
function wordMatches(words: string[], token: string): boolean {
  return words.some(
    (word) => word.startsWith(token) || token.startsWith(word) || word.includes(token) || token.includes(word),
  );
}

/**
 * Classify the intent of a natural-language EAB request using lightweight
 * keyword analysis (mirrors BT820's analyzeQuery approach — no LLM required).
 */
export function analyzeIntent(query: string): IntentAnalysis {
  const q = query.toLowerCase();
  const hasAny = (...words: string[]) => words.some((word) => q.includes(word));

  return {
    isImage: /\b(imag|img|picture|photo|bitmap|png|jpg|jpeg|bmp|raw)\b/.test(q) || hasAny('image', 'convert image'),
    isFont: /\b(font|ttf|otf|glyph|character|text)\b/.test(q) || hasAny('font'),
    isAudio: /\b(audio|sound|wav|mp3|voice)\b/.test(q) || hasAny('audio'),
    isVideo: /\b(video|movie|mp4|mjpeg)\b/.test(q) || hasAny('video'),
    isAnimation: /\b(anim|gif|sprite)\b/.test(q) || hasAny('animation', 'gif'),
    isFlash: /\b(flash|spi|nand)\b/.test(q) || hasAny('program flash', 'flash prog', 'flash_prog'),
    isCompress: /\b(compress|zlib|zopfli|decompress|pack)\b/.test(q) || hasAny('compress'),
    isConvert: /\b(c array|bin2c|to c|convert binary)\b/.test(q) || hasAny('convert binary', 'bin2c'),
    isDisassemble: /\b(disassem|display list)\b/.test(q) || hasAny('disassemble'),
    isHelp: /\b(help|how do i|how to|what is|which tool|guide)\b/.test(q) || hasAny('help', 'explain'),
  };
}

/** Score every catalog entry against a query (substring + token matching). */
export function searchCatalog(entries: CatalogEntry[], query: string): CatalogSearchHit[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) {
    return [];
  }

  const hits: CatalogSearchHit[] = [];

  for (const entry of entries) {
    const commandWords = tokenize(entry.commandName);
    const toolWords = tokenize(entry.toolName);
    const descriptionWords = tokenize(entry.descriptionShort);
    const chipWords = tokenize(entry.targetChip);
    const argumentWords = tokenize(
      entry.arguments.flatMap((argument) => [argument.longFlag, argument.shortFlag.replace(/^-+/, ''), argument.description]).join(' '),
    );

    let score = 0;
    const matchedOn = new Set<string>();

    for (const token of tokens) {
      if (wordMatches(commandWords, token)) {
        score += 3;
        matchedOn.add('commandName');
      }
      if (wordMatches(toolWords, token)) {
        score += 2;
        matchedOn.add('toolName');
      }
      if (wordMatches(descriptionWords, token)) {
        score += 2;
        matchedOn.add('description');
      }
      if (wordMatches(chipWords, token)) {
        score += 1;
        matchedOn.add('targetChip');
      }
      if (wordMatches(argumentWords, token)) {
        score += 1;
        matchedOn.add('arguments');
      }
    }

    if (score > 0) {
      hits.push({ entry, score, matchedOn: Array.from(matchedOn) });
    }
  }

  return hits.sort((left, right) => right.score - left.score).slice(0, 5);
}

interface CommandReference {
  command: string;
  targetChip: string;
  description: string;
  score: number;
  matchedOn: string[];
  requiredFlags: string[];
  example: string;
}

function commandReference(entry: CatalogEntry, score: number, matchedOn: string[]): CommandReference {
  return {
    command: entry.commandName,
    targetChip: entry.targetChip,
    description: entry.descriptionShort || entry.toolName,
    score,
    matchedOn,
    requiredFlags: getRequiredFlags(entry),
    example: buildExampleInvocation(entry),
  };
}

/**
 * Primary natural-language entry point: retrieveAnswer over the EAB catalog.
 * Returns matched commands, intent, confidence and a suggestion for the next step.
 */
export function retrieveAnswer(entries: CatalogEntry[], query: string, messages: Messages = {}): Record<string, unknown> {
  const hits = searchCatalog(entries, query);
  const intent = analyzeIntent(query);
  const intentList = Object.entries(intent)
    .filter(([, value]) => value)
    .map(([key]) => key.replace(/^is/, '').toLowerCase());

  if (hits.length === 0) {
    return {
      answer: {
        message: fmt(messages, 'no_match_catalog_message', { query }),
        tip: fmt(messages, 'no_match_catalog_tip'),
      },
      confidence: 0,
      source: 'catalog',
      intent: intentList,
      references: [],
    };
  }

  const matched = hits.map((hit) => commandReference(hit.entry, hit.score, hit.matchedOn));
  const best = matched[0];

  return {
    answer: {
      message: fmt(messages, 'ask_found', { count: hits.length, query }),
      best_command: best.command,
      commands: matched,
      suggestion: fmt(messages, 'ask_suggestion', {
        tool: `eab_${best.command}`,
        command: best.command,
        chip: hits[0].entry.targetChip,
      }),
    },
    confidence: best.score > 0 ? Math.min(0.5 + best.score / 20, 0.95) : 0.2,
    source: 'catalog',
    intent: intentList,
    references: matched.map((item) => `${item.command} (${item.targetChip})`),
  };
}

/** Full reference/help for a single command (mirrors explain_eve_symbol). */
export function explainEabCommand(
  entries: CatalogEntry[],
  commandName: string,
  targetChip?: string,
  messages: Messages = {},
  chipTokens?: Record<string, string[]>,
): Record<string, unknown> {
  const entry = findCatalogEntry(entries, commandName, targetChip, chipTokens);
  if (!entry) {
    const available = Array.from(new Set(entries.map((item) => `${item.commandName} (${item.targetChip})`))).sort();
    return {
      status: 'unknown_command',
      message: fmt(messages, 'unknown_command_explain', { command: commandName }),
      availableCommands: available,
    };
  }

  // Keep the caller's chip token when it selects this entry's family (e.g. ft80x
  // for the bt81x family), so the example invocation matches what will run.
  const requested = targetChip?.trim().toLowerCase();
  const chipToken =
    requested && (entry.chipGen?.toLowerCase() === requested ||
      chipTokens?.[entry.chipGen ?? '']?.some((token) => token.toLowerCase() === requested))
      ? requested
      : entry.chipGen;

  return {
    status: 'ok',
    command: entry.commandName,
    targetChip: entry.targetChip,
    chipGen: chipToken ?? null,
    toolName: entry.toolName,
    description: entry.descriptionShort || '(no short description)',
    invocation: buildExampleInvocation(entry, chipToken),
    arguments: entry.arguments.map((argument) => ({
      shortFlag: argument.shortFlag,
      longFlag: argument.longFlag,
      type: argument.type,
      defaultValue: argument.defaultValue,
      required: argument.required,
      positional: isPositionalArgument(argument),
      description: argument.description,
    })),
  };
}

/** Recommend the best command for a natural-language task (mirrors find_relevant_sample). */
export function findRelevantEabTool(entries: CatalogEntry[], task: string, messages: Messages = {}): Record<string, unknown> {
  const hits = searchCatalog(entries, task);
  const intent = analyzeIntent(task);

  if (hits.length === 0) {
    return {
      status: 'no_match',
      message: fmt(messages, 'no_match_task_message', { task }),
      intent,
      tip: fmt(messages, 'no_match_task_tip'),
    };
  }

  return {
    status: 'ok',
    task,
    intent,
    recommended: hits.map((hit) => ({
      command: hit.entry.commandName,
      targetChip: hit.entry.targetChip,
      reason: describeEntry(hit.entry),
      score: hit.score,
      example: buildExampleInvocation(hit.entry),
      mcpTool: `eab_${hit.entry.commandName}`,
    })),
  };
}
