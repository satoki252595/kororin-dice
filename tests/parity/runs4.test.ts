import { expect, it } from 'vitest';
import { sameRuns } from './shared';

it('plays seeds 181 to 240 like the design core', () => {
  sameRuns(181, 240);
  expect.hasAssertions();
}, 60_000);
