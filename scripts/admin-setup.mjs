import { createHash, pbkdf2Sync, randomBytes } from "node:crypto";
import { stdin, stdout } from "node:process";

function readHiddenPassword() {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Run this setup command in an interactive terminal.");
  }

  stdout.write("New admin password (minimum 12 characters): ");
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();

  return new Promise((resolve, reject) => {
    let password = "";
    const onData = (character) => {
      if (character === "\u0003") {
        cleanup();
        reject(new Error("Admin setup cancelled."));
        return;
      }
      if (character === "\r" || character === "\n") {
        cleanup();
        stdout.write("\n");
        resolve(password);
        return;
      }
      if (character === "\u007f" || character === "\b") {
        password = password.slice(0, -1);
        return;
      }
      password += character;
    };
    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
    };
    stdin.on("data", onData);
  });
}

const password = await readHiddenPassword();
if (password.length < 12 || Buffer.byteLength(password) > 256) {
  throw new Error("Password must be 12-256 characters.");
}

const iterations = 310_000;
const salt = randomBytes(16);
const hash = pbkdf2Sync(password, salt, iterations, 32, "sha256");
const sessionSecret = randomBytes(32).toString("base64url");
const digest = createHash("sha256").update(sessionSecret).digest("hex").slice(0, 12);

const encodedHash = Buffer.from(
  JSON.stringify({
    iterations,
    salt: salt.toString("base64url"),
    hash: hash.toString("base64url"),
  })
).toString("base64url");
stdout.write(`ADMIN_PASSWORD_HASH=pbkdf2-sha256-base64:${encodedHash}\n`);
stdout.write(`ADMIN_SESSION_SECRET=${sessionSecret}\n`);
stdout.write(`Session secret fingerprint (keep with your deployment notes): ${digest}\n`);
