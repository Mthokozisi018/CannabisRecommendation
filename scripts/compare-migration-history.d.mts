export type MigrationRecord = { version: string; name: string };
export type MigrationComparison = {
  localCount: number;
  remoteCount: number;
  localOnly: MigrationRecord[];
  remoteOnly: MigrationRecord[];
  nameConflicts: { name: string; localVersion: string; remoteVersion: string }[];
  renamedVersions: { version: string; localName: string; remoteName: string }[];
  duplicateLocalVersions: string[];
  duplicateRemoteVersions: string[];
};
export function compareMigrationHistory(
  localNames: string[],
  remoteHistory: MigrationRecord[]
): MigrationComparison;
