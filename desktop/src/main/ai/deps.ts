// What a step runs with: the live provider call and image fetcher, or the
// offline demo. The anti-slop kit is the shared module either way.

import { randomUUID } from 'node:crypto';
import * as antislop from '@shared/antislop';
import type { AiConfig } from './config';
import { demoDeps } from './demo';
import { createImageLoader } from './images';
import { createComplete } from './providers';
import type { AiDeps, SlopKit } from './types';

export const slopKit: SlopKit = antislop;

export function depsFor(config: AiConfig): AiDeps {
  if (config.demo) return demoDeps(slopKit);
  return { complete: createComplete(config), loadImage: createImageLoader(), slop: slopKit, newId: () => randomUUID() };
}
