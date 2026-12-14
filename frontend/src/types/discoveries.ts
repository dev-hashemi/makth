export interface PatternExcerpt {
  entryId: string;
  quote: string;
  entryDate?: string | null;
}

export interface PatternCard {
  id: string;
  description: string;
  evidence: string;
  excerpts: PatternExcerpt[];
}

export interface JourneyState {
  status: 'empty' | 'active';
  firstEntryDate?: string | null;
  lastEntryDate?: string | null;
}

export interface DiscoveriesPayload {
  status: string;
  journey: JourneyState;
  patterns: PatternCard[];
}
