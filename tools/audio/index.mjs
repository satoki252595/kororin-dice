// What this game's sound consists of. build.mjs, check.mjs and proof.mjs read it.
import * as island from './tracks/island.mjs';
export { effects } from './sfx.mjs';

export const tracks = { island };

/** Rising chains climb this scale (semitones): the C major pentatonic of the music. */
export const chainScale = [0, 2, 4, 7, 9];
