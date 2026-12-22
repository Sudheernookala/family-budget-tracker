import type { FirebaseConfig } from './invite';

/**
 * The family this app opens by itself, so that logging in is enough on every device.
 * These values are an address, not a password: the Firestore rules protect the data.
 * With null, each device asks once for its family's link.
 */
export const DEFAULT_FAMILY: FirebaseConfig | null = null;
