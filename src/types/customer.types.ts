import { AccountSlotType, PlayStationPlatform } from './assignment.types';

export interface Customer {
  id: string;
  name: string;
  normalizedName: string;
  createdAt: string;
}

export interface CustomerAssignmentDetail {
  assignmentId: string;
  accountId: string;
  accountEmail: string;
  gameId: string;
  gameName: string;
  platform: PlayStationPlatform;
  accountType: AccountSlotType;
  assignedAt: string;
}

export interface CustomerWithAssignments extends Customer {
  phoneNumber: string | null;
  /** Earliest recorded slot assignment (history), falling back to customer creation. */
  subscriptionStartedAt: string | null;
  activeAssignmentsCount: number;
  assignments: CustomerAssignmentDetail[];
}
