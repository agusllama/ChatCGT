export function formatLogPrefix(requestId?: string): string {
  const ts = new Date().toISOString();
  return requestId ? `[${ts}] [ChatCGT] [${requestId}]` : `[${ts}] [ChatCGT]`;
}

export function logInfo(message: string, requestId?: string): void {
  console.log(`${formatLogPrefix(requestId)} ${message}`);
}

export function logWarn(message: string, requestId?: string): void {
  console.warn(`${formatLogPrefix(requestId)} ${message}`);
}

export function logError(message: string, err?: unknown, requestId?: string): void {
  if (err !== undefined) {
    console.error(`${formatLogPrefix(requestId)} ${message}`, err);
  } else {
    console.error(`${formatLogPrefix(requestId)} ${message}`);
  }
}
