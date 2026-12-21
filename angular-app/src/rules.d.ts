/** Firestore rules are bundled as text, so the setup guide can offer them for copying. */
declare module '*.rules' {
  const text: string;
  export default text;
}
