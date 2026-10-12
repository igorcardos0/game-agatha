import { describe, expect, it } from 'vitest';

describe('fumaça', () => {
  it('o ambiente de teste roda com jsdom', () => {
    expect(typeof document).toBe('object');
  });
});
