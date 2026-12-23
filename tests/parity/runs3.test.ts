import { expect, it } from 'vitest';
import { sameRuns } from './shared';

it('plays seeds 121 to 180 like the design core', () => {
  sameRuns(121, 180);
  expect.hasAssertions();
}, 60_000);
