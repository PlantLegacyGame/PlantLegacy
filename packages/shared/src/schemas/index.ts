/** Item and death-record schemas, item flags and account-bound helpers. */

export type { DeathRecord } from './death-record.ts';
export type {
  ItemCategory,
  ItemDefinition,
  ItemFlags,
  ItemResourceUse,
  ItemUnavailableUse,
  ItemUse,
  ItemUseKind,
} from './item.ts';
export {
  flagsAllowListing,
  flagsAllowMail,
  flagsAllowTrade,
  ITEM_CATEGORIES,
  ITEM_FLAG_KEYS,
  violatesAccountBoundInvariant,
} from './item.ts';
