/* Settings for one running server (where files go, and so on) */
export class Config {
  constructor(
    /** Folder for uploaded photos */
    readonly storageDir: string,
    /** Max photo size in bytes (photos are shrunk to ~200 KB on the phone) */
    readonly maxPhotoBytes = 2_500_000,
    /** A scan within this distance of the bin's locked GPS counts as verified */
    readonly verifyRadiusM = 50,
    /** A new household this close to an existing one is flagged as a possible duplicate */
    readonly duplicateRadiusM = 20,
    /** Which data this server holds, shown on the dashboard: real pilot data or fictional demo data */
    readonly dataset: 'pilot' | 'demo' = 'pilot',
  ) {}
}
