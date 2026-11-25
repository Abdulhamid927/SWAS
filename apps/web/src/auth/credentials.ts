/* ------------------------------------------------------------------
   Sample dashboard login (prototype).
   Only a salted PBKDF2-SHA256 hash of the password is stored here,
   never the password itself. The password is in SAMPLE-LOGIN.txt at
   the project root (kept out of git).
   Replaced by real accounts (Supabase Auth) when the backend is built.
------------------------------------------------------------------- */
export const sampleAccount = {
  username: 'abdulhamid',
  name: 'Mr Abdulhamid',
  role: 'AEPB Admin',
  salt: '5af6d7535685ee785c465cc3392bcd61',
  iterations: 210000,
  hash: '21a11df3ff27bf0e8bb48a7e646e8d47ed20840483c61135af5676c4cf110535',
}
