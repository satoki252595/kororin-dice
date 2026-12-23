import { expect, it } from 'vitest';
import { sameRuns } from './shared';

it('plays seeds 61 to 120 like the design core', () => {
  sameRuns(61, 120);
  expect.hasAssertions();
}, 60_000);
