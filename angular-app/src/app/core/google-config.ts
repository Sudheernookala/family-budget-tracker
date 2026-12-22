/**
 * The app's own Google ID, the same for every family. See GOOGLE-SETUP.md for how to get the two values.
 *
 * NEVER write the values in this file or anywhere else in the repository.
 * They are kept in the GitHub repository's settings (Secrets) and put in while the app is built.
 */
declare const GOOGLE_CLIENT_ID: string;
declare const GOOGLE_API_KEY: string;

export const GOOGLE = {
  /** Ends with .apps.googleusercontent.com */
  clientId: GOOGLE_CLIENT_ID,
  /** Starts with AIza. Used only for the window where an invited person picks the family sheet. */
  apiKey: GOOGLE_API_KEY,
};
