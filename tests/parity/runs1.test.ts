import { expect, it } from 'vitest';
import { sameRuns, sameTables } from './shared';

it('has the same board and the same gifts as the design core', sameTables);
it('plays seeds 1 to 60 like the design core', () => {
  sameRuns(1, 60);
  expect.hasAssertions();
}, 60_000);
