export function reportNonFatal(context: string, error: unknown) {
  if (import.meta.env.DEV) {
    console.warn(`[Rapidy] ${context}`, error);
  }
}

export async function settleNonFatal(promise: Promise<unknown>, context: string): Promise<void> {
  try {
    await promise;
  } catch (error) {
    reportNonFatal(context, error);
  }
}
