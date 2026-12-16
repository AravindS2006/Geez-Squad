import { it, expect } from 'vitest';
import { guide } from '@/lib/exercise-guide';
it('covers every exercise with technique, target, caution and an alternative', () => {
  for (const movement of guide) {
    expect(movement.muscles, movement.id).toBeTruthy();
    expect(movement.caution, movement.id).toBeTruthy();
    expect(movement.alternative, movement.id).toBeTruthy();
    expect(movement.instructions.join(' ')).not.toContain('Ask your coach to demonstrate');
  }
});
