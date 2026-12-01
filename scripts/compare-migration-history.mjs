import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

export function compareMigrationHistory(localNames, remoteHistory) {
  const local = localNames.map(name => {
    const match = /^(\d{14})_([a-z0-9_]+)\.sql$/.exec(name);
    if (!match) throw new Error(`Invalid local migration filename: ${name}`);
    return { version: match[1], name: match[2] };
  });
  if (!Array.isArray(remoteHistory)) throw new Error("Remote history must be an array.");
  const remote = remoteHistory.map(item => {
    if (!item || !/^\d{14}$/.test(String(item.version)) || !item.name) {
      throw new Error("Remote history contains an invalid migration record.");
    }
    return { version: String(item.version), name: String(item.name) };
  });
  const duplicateVersions = records => [...new Set(records.map(item => item.version)
    .filter((version, index, all) => all.indexOf(version) !== index))].sort();
  const localVersions = new Set(local.map(item => item.version));
  const remoteVersions = new Set(remote.map(item => item.version));
  const localOnly = local.filter(item => !remoteVersions.has(item.version));
  const remoteOnly = remote.filter(item => !localVersions.has(item.version));
  const nameConflicts = localOnly.flatMap(item => remoteOnly
    .filter(other => other.name === item.name)
    .map(other => ({ name: item.name, localVersion: item.version, remoteVersion: other.version })));
  const renamedVersions = local.flatMap(item => remote
    .filter(other => other.version === item.version && other.name !== item.name)
    .map(other => ({ version: item.version, localName: item.name, remoteName: other.name })));
  return {
    localCount: local.length,
    remoteCount: remote.length,
    localOnly,
    remoteOnly,
    nameConflicts,
    renamedVersions,
    duplicateLocalVersions: duplicateVersions(local),
    duplicateRemoteVersions: duplicateVersions(remote)
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const historyPath = process.argv[2];
  if (!historyPath) {
    console.error("Usage: node scripts/compare-migration-history.mjs <remote-history.json>");
    process.exitCode = 2;
  } else {
    try {
      const input = JSON.parse(readFileSync(resolve(historyPath), "utf8"));
      const history = Array.isArray(input) ? input : input.migrations ?? input.result?.migrations;
      const names = readdirSync(resolve(root, "supabase", "migrations")).filter(name => name.endsWith(".sql"));
      const result = compareMigrationHistory(names, history);
      console.log(JSON.stringify(result, null, 2));
      if (result.localOnly.length || result.remoteOnly.length || result.renamedVersions.length ||
          result.duplicateLocalVersions.length || result.duplicateRemoteVersions.length) process.exitCode = 1;
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
    }
  }
}
