import type { SportId } from './sport';
import type { SportEvent } from './event';

export const SCHEMA_VERSION = 2;

export type TournamentStatus = 'draft' | 'active' | 'completed';

export interface Tournament {
  id: string;
  schemaVersion: 2;
  name: string;
  description: string;
  location: string;
  startDate: string;
  endDate: string;
  sportIds: SportId[];
  events: SportEvent[];
  status: TournamentStatus;
  /** Discovery-listing flag only (cloud mode). Does NOT gate the existing
   *  code+link access model — a private tournament's /tournament/:code
   *  page, sharing and QR code keep working exactly as before. Undefined/
   *  false in offline mode, where there is no discovery concept. */
  isPublic?: boolean;
  createdAt: string;
  updatedAt: string;
}
