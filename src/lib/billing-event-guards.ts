/** A pending `init_` placeholder is persisted before Paddle responds to checkout creation. */
export function isInitialPaddleTransactionMatch(input: {
  status: string;
  savedReference: string;
  transactionId: string;
}): boolean {
  return input.savedReference === input.transactionId ||
    (input.status === "pending" && input.savedReference.startsWith("init_"));
}

/** Guard transaction-level idempotency in addition to provider event-ID idempotency. */
export function isProviderTransactionAlreadyProcessed(
  lastProcessedTransactionId: string | null | undefined,
  transactionId: string,
): boolean {
  return Boolean(lastProcessedTransactionId && lastProcessedTransactionId === transactionId);
}
