/** Frog animation poses (PRD §5.4–5.5, B.1): one Pose per animation frame. */
import type { Facing } from '../../../src/assets/spec.ts';
import { pose, type Pose } from './characters-frog.ts';

type PoseFn = (f: number, facing: Facing) => Pose;

/** Water line row and sink for swimming frames. */
const WL = 17, SINK = 2;

export const POSES: Record<string, PoseFn> = {
  idle: (f) => [
    pose({}),
    pose({ breathe: 1, belly: 0.6 }),
    pose({ breathe: 1 }),
    pose({ sq: 0.08 }),
  ][f],

  blink: (f) => [pose({ eyes: 'half' }), pose({ eyes: 'closed' })][f],

  hop: (f) => [
    pose({ sq: 0.4 }),
    pose({ sq: -0.35, legs: 'push', lift: 1 }),
    pose({ sq: -0.2, legs: 'air' }),
    pose({ sq: 0.3 }),
  ][f],

  'leap-crouch': (f) => [
    pose({ sq: 0.45 }),
    pose({ sq: 0.75, legs: 'splay', look: 0 }),
  ][f],

  'leap-air': (f) => [
    pose({ sq: -0.55, legs: 'stretch', mouth: 'grin' }),
    pose({ sq: -0.45, legs: 'air', mouth: 'grin' }),
  ][f],

  'leap-land': (f) => [
    pose({ sq: 0.8, legs: 'splay', eyes: 'happy' }),
    pose({ sq: 0.25 }),
  ][f],

  tongue: (f) => [
    pose({ mouth: 'open', sq: 0.05 }),
    pose({ mouth: 'wide', sq: -0.1 }),
    pose({ mouth: 'open' }),
  ][f],

  croak: (f) => [
    pose({ sac: 2, mouth: 'smile' }),
    pose({ sac: 4, eyes: 'happy', breathe: 1 }),
    pose({ sac: 3.4, eyes: 'happy', breathe: 1 }),
    pose({ sac: 1.5 }),
  ][f],

  crouch: (f) => [
    pose({ sq: 0.5, legs: 'splay' }),
    pose({ sq: 0.95, legs: 'flat', look: 0 }),
  ][f],

  boing: (f) => [
    pose({ sq: 1.15, legs: 'flat', eyes: 'squeeze', mouth: 'o' }),
    pose({ sq: 0.5, legs: 'splay', eyes: 'squeeze' }),
    pose({ sq: -0.2, eyes: 'wide', mouth: 'o' }),
  ][f],

  gulp: (f) => [
    pose({ sq: 0.1, mouth: 'smile', eyes: 'closed' }),
    pose({ belly: 2, eyes: 'happy', mouth: 'grin', sq: 0.15 }),
    pose({ belly: 1, eyes: 'happy', mouth: 'smile' }),
  ][f],

  'high-five': (f) => [
    pose({ sq: 0.35, eyes: 'happy' }),
    pose({ sq: -0.3, legs: 'air', arm: 'up', eyes: 'happy', mouth: 'grin', lift: 1 }),
    pose({ sq: -0.1, arm: 'up', eyes: 'happy', mouth: 'grin' }),
    pose({ sq: 0.25, eyes: 'happy', mouth: 'grin' }),
  ][f],

  swim: (f) => [
    pose({ legs: 'kickA', sink: SINK, water: WL, ripple: 0 }),
    pose({ legs: 'kickB', sink: SINK, water: WL, ripple: 1, sq: -0.1 }),
    pose({ legs: 'kickB', sink: SINK, water: WL, ripple: 2 }),
    pose({ legs: 'kickA', sink: SINK, water: WL, ripple: 3, sq: 0.08 }),
  ][f],

  dive: (f) => [
    pose({ legs: 'kickA', sink: SINK + 1, water: WL, ripple: 0, eyes: 'closed', sq: 0.15 }),
    pose({ legs: 'kickB', sink: SINK + 6, water: WL, ripple: 1, eyes: 'closed', noHat: true, murk: false }),
    pose({ legs: 'kickA', sink: 1, under: true, ripple: 2 }),
  ][f],

  surface: (f) => [
    pose({ legs: 'kickB', sink: 1, under: true }),
    pose({ legs: 'kickA', sink: SINK + 6, water: WL, ripple: 1, eyes: 'wide', noHat: true, murk: false }),
    pose({ legs: 'kickB', sink: SINK, water: WL, ripple: 2, mouth: 'grin', sq: -0.1 }),
  ][f],

  underwater: (f) => [
    pose({ legs: 'kickA', sink: 1, under: true }),
    pose({ legs: 'kickB', sink: 1, under: true }),
  ][f],

  sleep: (f) => [
    pose({ sq: 0.3, eyes: 'closed', mouth: 'smile', legs: 'sit' }),
    pose({ sq: 0.25, eyes: 'closed', breathe: 1, sac: 1 }),
    pose({ sq: 0.22, eyes: 'closed', breathe: 1, sac: 1.6 }),
    pose({ sq: 0.27, eyes: 'closed' }),
  ][f],

  join: (f) => [
    pose({ legs: 'kickA', sink: SINK + 6, water: WL, ripple: 1, eyes: 'wide', noHat: true, murk: false }),
    pose({ legs: 'push', sink: 1, water: WL + 2, ripple: 2, sq: -0.3, eyes: 'wide' }),
    pose({ legs: 'stretch', sq: -0.5, mouth: 'grin', drips: true }),
    pose({ legs: 'air', sq: -0.2, mouth: 'grin', eyes: 'happy' }),
    pose({ legs: 'splay', sq: 0.55, eyes: 'happy' }),
    pose({ sq: 0, eyes: 'open', mouth: 'grin' }),
  ][f],

  leave: (f) => [
    pose({ arm: 'up', mouth: 'grin' }),
    pose({ arm: 'wave', mouth: 'grin', eyes: 'happy' }),
    pose({ arm: 'up', mouth: 'grin', eyes: 'happy' }),
    pose({ sq: 0.35, eyes: 'happy' }),
  ][f],

  carried: (f) => [
    pose({ legs: 'dangleA', arm: 'flailA', sq: -0.3, mouth: 'wide', eyes: 'wide' }),
    pose({ legs: 'dangleB', arm: 'flailB', sq: -0.25, mouth: 'o', eyes: 'wide' }),
  ][f],
};
