/**
 * Retries an assertion until it passes or the timeout runs out, for state that settles after
 * promises resolve (a drawer closing once its save finishes). Rethrows the last failure.
 */
export async function waitFor(assertion: () => void, { timeout = 1000, interval = 10 } = {}): Promise<void> {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      assertion();
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
  }
}
