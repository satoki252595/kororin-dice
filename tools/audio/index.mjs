// What this game's sound consists of. build.mjs, check.mjs and proof.mjs read it.
import * as garden from './tracks/garden.mjs';
import * as menu from './tracks/menu.mjs';
export { effects } from './sfx.mjs';

export const tracks = { garden, menu };

/**
 * Loudness of [calm, fever] in LUFS; -16 where nothing is said. Fever is mastered louder: on a
 * phone speaker its extra kick and bass are lost, and it must still be a lift.
 */
const layerLufs = { garden: [-16.8, -14.8] };
export const lufsOf = (track, layer) => layerLufs[track]?.[layer] ?? -16;

/** Rising chains climb this scale (semitones): the C major pentatonic of the music. */
export const chainScale = [0, 2, 4, 7, 9];
