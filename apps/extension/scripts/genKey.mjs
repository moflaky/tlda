// One-time: make the fixed extension keypair. The PRIVATE key goes to ~/.tlda/extension-key.pem
// (outside the repo, never committed). Prints the manifest `key` and the resulting extension ID.
// Refuses to overwrite an existing key; delete the file yourself if you really want a new ID.
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { extensionIdFromKey } from "./extensionId.mjs";

const dir = join(homedir(), ".tlda");
const file = join(dir, "extension-key.pem");
if (existsSync(file)) {
  console.error(`${file} already exists; not overwriting.`);
  process.exit(1);
}
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
mkdirSync(dir, { recursive: true });
writeFileSync(file, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
const key = publicKey.export({ type: "spki", format: "der" }).toString("base64");
console.log(`private key: ${file}`);
console.log(`manifest key: ${key}`);
console.log(`extension id: ${extensionIdFromKey(key)}`);
