import type { GeneratorModule } from '../lib/types.ts';
import { module as characters } from './characters.ts';
import { module as critters } from './critters.ts';
import { module as fx } from './fx.ts';
import { module as scenery } from './scenery.ts';
import { module as ui } from './ui.ts';

export const modules: GeneratorModule[] = [characters, critters, fx, scenery, ui];
