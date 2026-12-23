// One process of the bot runner: gets { policy, stage, first, count }, answers with the metrics.
import { playOne } from '../../src/sim/bots.ts';

process.on('message', ({ policy, stage, first, count }) => {
  process.send(Array.from({ length: count }, (_, i) => playOne(policy, stage, first + i)));
});
