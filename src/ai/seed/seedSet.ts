import egyptianSeeds from './egyptianSeeds.json';
import egyptianSeedsMore from './egyptianSeedsMore.json';
import tierZeroSeeds from './tierZeroSeeds.json';

interface Seed {
  id: string;
  text: string;
  script: string;
  tool: string;
  args: Record<string, unknown>;
  group: string;
  contrast?: string;
}

export const authoredSeeds: readonly Seed[] = [...egyptianSeeds, ...egyptianSeedsMore];
export const seedSet: readonly Seed[] = [...authoredSeeds, ...tierZeroSeeds];
