import type { CollectedWord } from "../vocabulary/catalog";

export const offlineWordLimit = 200;

export type OfflineSnapshot = {
  scope: string;
  expiresAt: number;
  syncedAt: number;
  total: number;
  words: CollectedWord[];
};
