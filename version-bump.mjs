import { readFileSync, writeFileSync } from "fs";

const targetVersion = process.env.npm_package_version;
if (!targetVersion) {
	console.error("No version given. Run this with: npm version <new version>");
	process.exit(1);
}

// Read both files before writing either, so a failure changes nothing
const manifestText = readFileSync("manifest.json", "utf8");
const versionsText = readFileSync("versions.json", "utf8");
const manifest = JSON.parse(manifestText);
const versions = JSON.parse(versionsText);

manifest.version = targetVersion;
versions[targetVersion] = manifest.minAppVersion;

writeFileSync("manifest.json", JSON.stringify(manifest, null, 2) + "\n");
try {
	writeFileSync("versions.json", JSON.stringify(versions, null, "\t") + "\n");
} catch (err) {
	writeFileSync("manifest.json", manifestText);
	throw err;
}

console.log(`Updated to version ${targetVersion}`);
