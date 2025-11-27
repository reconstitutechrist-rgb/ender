/**
 * Generate a unique event ID
 */
export function createEventId(): string {
  const timestamp = Date.now().toString(36);
  const randomPart = Math.random().toString(36).substring(2, 10);
  return `evt_${timestamp}_${randomPart}`;
}

/**
 * Format event for logging
 */
export function formatEvent(event: { id: string; type: string; timestamp: Date }): string {
  return `[${event.timestamp.toISOString()}] ${event.type} (${event.id})`;
}
