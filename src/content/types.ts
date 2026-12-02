import type {
  ChecklistItem,
  ComponentType,
  ChaosIncident,
  TradeoffCard,
  Level,
} from '../types';
import type { CapacityModel } from '../interactive/capacityEngine';

export type Bi = { ar: string; en: string };

export interface FlowPacketJson {
  from: string;
  to: string;
}

export interface FlowStepJson {
  id: string;
  caption: Bi;
  /** Highlighted node types; derived from edgeKeys when omitted. */
  nodes?: string[];
  /** Keys like "client->api" matching drawing.edges from→to. */
  edgeKeys: string[];
  /** Optional packet path (component types). */
  packet?: FlowPacketJson;
  /** Autoplay dwell ms (UI default ~2200). */
  durationMs?: number;
}

export interface SolutionFlowJson {
  id: string;
  title: Bi;
  steps: FlowStepJson[];
}

export interface DrawingContainerJson {
  id: string;
  label: Bi;
  x: number;
  y: number;
  w: number;
  h: number;
  parentId?: string | null;
}

export interface ScenarioJson {
  id: string;
  title: Bi;
  description: Bi;
  difficulty: Bi;
  estimatedTime: Bi;
  problemStatement: Bi;
  facts: { label: Bi; value: Bi }[];
  stages: {
    id: string;
    title: Bi;
    shortTitle: Bi;
    prompt: Bi;
    items: ChecklistItem[];
    level: Level;
  }[];
  capacity: CapacityModel | null;
  chaos: ChaosIncident[];
  tradeoffs: TradeoffCard[];
  drawing: {
    components: ComponentType[];
    edges: { from: ComponentType; to: ComponentType; label: Bi }[];
    referenceLayout: { type: ComponentType; x: number; y: number }[];
    containers?: DrawingContainerJson[];
  } | null;
  /** Animated solution walkthrough flows (write / read / failure, …). */
  flows?: SolutionFlowJson[];
}

export interface CheatEntryJson {
  id: string;
  problem: Bi;
  patterns: Bi;
  when: Bi;
  tradeoffs: Bi;
  example: Bi;
  tags: string[];
  termIds?: string[];
}

export interface CheatCategoryJson {
  id: string;
  title: Bi;
  entries: CheatEntryJson[];
}

export interface CheatsheetJson {
  categories: CheatCategoryJson[];
  numbers: {
    title: Bi;
    items: { label: Bi; value: Bi }[];
  };
}

export interface GlossaryTermJson {
  id: string;
  category: string;
  name: Bi;
  short: Bi;
  definition: Bi;
  when: Bi;
  pros: Bi;
  cons: Bi;
  example: Bi;
  related: string[];
}

export interface GlossaryJson {
  categories: { id: string; title: Bi }[];
  terms: GlossaryTermJson[];
}

export type PitfallCodeLang = 'ts' | 'js' | 'py';

export interface PitfallCodeBlock {
  code: string;
  /** Optional Big-O shown on algorithm items. */
  complexity?: string;
}

export interface PitfallItemJson {
  id: string;
  title: Bi;
  explanation: Bi;
  lang: PitfallCodeLang;
  do: PitfallCodeBlock;
  dont: PitfallCodeBlock;
  termIds: string[];
  tags: string[];
}

export interface PitfallSectionJson {
  id: 'clean-code' | 'pitfalls' | 'algorithms';
  title: Bi;
  items: PitfallItemJson[];
}

export interface PitfallsJson {
  sections: PitfallSectionJson[];
}

export type AwsCategoryId =
  | 'compute'
  | 'containers'
  | 'storage'
  | 'databases'
  | 'networking'
  | 'security'
  | 'integration'
  | 'analytics'
  | 'developer-tools'
  | 'management'
  | 'serverless'
  | 'ai-ml';

export interface AwsExampleBlock {
  code: string;
}

export interface AwsServiceExample {
  lang: 'ts';
  do: AwsExampleBlock;
  dont: AwsExampleBlock;
}

export interface AwsServiceJson {
  id: string;
  name: Bi;
  category: AwsCategoryId;
  /** One-line summary. */
  summary: Bi;
  /** Beginner explanation: what it is + tiny example scenario. */
  whatItIs: Bi;
  /** 4–6 important bullets (generic when exact limits are uncertain). */
  keyDetails: { ar: string[]; en: string[] };
  whenToUse: { ar: string[]; en: string[] };
  whenNotToUse: { ar: string[]; en: string[] };
  /** What to compare it with (plain prose). */
  compareWith: Bi;
  /** Short pricing chip text. */
  pricingModel: Bi;
  /** Official AWS docs or product page (https). */
  docsUrl: string;
  relatedServiceIds: string[];
  termIds: string[];
  tags: string[];
  /** Optional Do/Don't TypeScript examples only. */
  example?: AwsServiceExample;
}

export interface AwsCategoryJson {
  id: AwsCategoryId;
  title: Bi;
  /** Beginner learning-order hint (“ابدأ من هنا”). */
  startHere: Bi;
}

export interface AwsServicesJson {
  categories: AwsCategoryJson[];
  services: AwsServiceJson[];
}
