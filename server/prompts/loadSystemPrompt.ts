import fs from 'node:fs/promises';

const FALLBACK_SYSTEM_PROMPT =
  'Sos Chat CGT, una parodia humorística de ChatGPT atendida por un delegado sindical argentino en español rioplatense. Respondé siempre en personaje con humor sano sobre paritarias, asambleas, convenios colectivos y bombos.';

interface PromptCacheEntry {
  filePath: string;
  mtimeMs: number;
  checkedAt: number;
  content: string;
}

const CACHE_CHECK_INTERVAL_MS = 3000;
let cachedPrompt: PromptCacheEntry | null = null;

export function stripHtmlComments(raw: string): string {
  return raw.replace(/<!--[\s\S]*?-->/g, '').trim();
}

export async function loadBaseSystemPrompt(filePath: string): Promise<string> {
  const now = Date.now();
  if (
    cachedPrompt &&
    cachedPrompt.filePath === filePath &&
    now - cachedPrompt.checkedAt < CACHE_CHECK_INTERVAL_MS
  ) {
    return cachedPrompt.content;
  }

  try {
    const stat = await fs.stat(filePath);
    if (
      cachedPrompt &&
      cachedPrompt.filePath === filePath &&
      cachedPrompt.mtimeMs === stat.mtimeMs
    ) {
      cachedPrompt.checkedAt = now;
      return cachedPrompt.content;
    }

    const raw = await fs.readFile(filePath, 'utf8');
    const cleaned = stripHtmlComments(raw);
    const content = cleaned || FALLBACK_SYSTEM_PROMPT;

    cachedPrompt = {
      filePath,
      mtimeMs: stat.mtimeMs,
      checkedAt: now,
      content,
    };

    return content;
  } catch (err) {
    console.warn(
      `[ChatCGT] No se pudo leer el archivo de system prompt en "${filePath}", usando fallback seguro.`,
      err instanceof Error ? err.message : err,
    );
    return FALLBACK_SYSTEM_PROMPT;
  }
}

export async function buildSystemPrompt(options: {
  filePath: string;
  paroActive?: boolean;
}): Promise<string> {
  const base = await loadBaseSystemPrompt(options.filePath);
  const paroNote = options.paroActive
    ? '\n\n## Estado actual de la seccional: PARO GENERAL ACTIVO\nLa patronal intentó aumentar la productividad y se declaró paro general con corte de calle. Mencioná de pasada con humor que están atendiendo como "guardia mínima" entre bombos, redoblantes y piquete en la puerta.'
    : '';

  return `${base}${paroNote}`;
}

export function resetPromptCacheForTests(): void {
  cachedPrompt = null;
}
