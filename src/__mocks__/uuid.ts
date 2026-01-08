/**
 * UUID Mock for Jest Tests
 *
 * Provides a simple mock implementation of uuid v4 for testing.
 * This mock generates predictable UUIDs for deterministic testing while
 * maintaining the format for integration tests.
 */

let callCount = 0;

export const v4 = (): string => {
  callCount++;
  // Generate a simple mock UUID that follows the format
  const base = '00000000-0000-4000-8000-000000000000';
  const counter = callCount.toString().padStart(12, '0');
  return base.slice(0, -12) + counter;
};

// Reset function for test isolation
export const __resetMockUuid = (): void => {
  callCount = 0;
};

export default {
  v4,
  __resetMockUuid,
};
