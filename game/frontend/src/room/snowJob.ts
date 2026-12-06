/** Most parcels the boy can pick up on the snow job. */
export const PARCEL_LIMIT = 3;

/** Coins each picked-up parcel pays into the purse. */
export const COINS_PER_PARCEL = 1;

export interface ParcelPickup {
  /** The purse after the pickup attempt. */
  purse: number;
  /** The parcel count after the pickup attempt. */
  parcels: number;
  /** Whether the job is finished: the pickup was refused because the limit was already reached. */
  finished: boolean;
}

/**
 * The snow job pickup rule. Pure: takes the purse and parcel count and returns the new ones.
 * Each pickup pays COINS_PER_PARCEL and adds one parcel until PARCEL_LIMIT. At the limit the
 * purse and count are returned unchanged and the job is reported finished.
 */
export function pickUpParcel(state: { purse: number; parcels: number }): ParcelPickup {
  if (state.parcels >= PARCEL_LIMIT) {
    return { purse: state.purse, parcels: state.parcels, finished: true };
  }
  return {
    purse: state.purse + COINS_PER_PARCEL,
    parcels: state.parcels + 1,
    finished: false,
  };
}
