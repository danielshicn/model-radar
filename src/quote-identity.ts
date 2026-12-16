export function tierKey(conditions: Record<string, unknown>, metric: string) {
  const { inputThresholdK, outputThresholdK, description } = conditions;
  const threshold = (value: unknown) => value == null ? null : String(value);
  const identity = [threshold(inputThresholdK), threshold(outputThresholdK), inputThresholdK == null ? description ?? null : null];
  return `tier/v2/${JSON.stringify(identity)}/${metric}`;
}
