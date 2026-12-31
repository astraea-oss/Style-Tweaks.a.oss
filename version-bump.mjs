import { readFileSync, writeFileSync } from "fs";

const targetVersion = process.env.npm_package_version;

// Read both files before writing either, so a failure changes nothing
const manifest = JSON.parse(readFileSync("manifest.json", "utf8"));
const versions = JSON.parse(readFileSync("versions.json", "utf8"));

manifest.version = targetVersion;
versions[targetVersion] = manifest.minAppVersion;

writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
writeFileSync("versions.json", JSON.stringify(versions, null, "\t") + "\n");

console.log(`Updated to version ${targetVersion}`);
