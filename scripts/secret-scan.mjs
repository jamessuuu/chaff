// CI secret-scan over fixtures/** (SPEC §10 acceptance gate for the case
// study: "James reviews the committed copies for machine-specific paths
// before the repo goes public, and a secret-scan over fixtures/** runs in
// CI"). Dependency-free by design, like the rest of scripts/ — this is a
// deliberately pragmatic scanner (known secret-token shapes + an explicit
// email/host allowlist), not a general entropy scanner. It exists to catch
// a regression (someone editing a redacted fixture back toward the real
// file), not to replace human review before the repo goes public.
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const fixturesDir = path.join(repoRoot, "fixtures");

// [name, regex] — well-known committed-secret shapes.
const SECRET_PATTERNS = [
  ["AWS access key", /AKIA[0-9A-Z]{16}/],
  ["AWS secret key (heuristic)", /aws_secret_access_key\s*[:=]\s*['"][A-Za-z0-9/+=]{40}['"]/i],
  ["GitHub token", /gh[pousr]_[A-Za-z0-9]{36,}/],
  ["Anthropic API key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["OpenAI API key", /sk-[A-Za-z0-9]{20,}/],
  ["Slack token", /xox[baprs]-[A-Za-z0-9-]{10,}/],
  ["Generic bearer token", /bearer\s+[A-Za-z0-9._-]{20,}/i],
  ["PEM private key block", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["JWT-looking token", /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
];

// RFC 2606 / RFC 6761 reserved domains: the only email hosts allowed in a
// committed fixture. Anything else is a real address that should not be here.
const ALLOWED_EMAIL_DOMAINS = new Set(["example.com", "example.org", "example.net", "example.test", "test", "invalid", "localhost"]);
const EMAIL_RE = /[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;

// Absolute paths naming a real-looking user directory (Windows or POSIX)
// that isn't an obvious placeholder.
const USER_PATH_RE = /(?:C:\\Users\\|\/home\/|\/Users\/)([A-Za-z0-9_.-]+)/g;
const PLACEHOLDER_USER_NAMES = new Set(["<user>", "user", "you", "me", "someone"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

function main() {
  let files;
  try {
    files = walk(fixturesDir);
  } catch {
    console.log("ok   secret-scan: no fixtures/ directory yet — nothing to scan");
    return;
  }

  let findings = 0;
  for (const file of files) {
    const rel = path.relative(repoRoot, file);
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue; // binary file — not a text-fixture secret-leak vector
    }

    for (const [name, re] of SECRET_PATTERNS) {
      const m = re.exec(text);
      if (m !== null) {
        console.error(`FAIL secret-scan: ${rel} — looks like a ${name}: "${m[0].slice(0, 24)}…"`);
        findings += 1;
      }
    }

    for (const m of text.matchAll(EMAIL_RE)) {
      const domain = (m[1] ?? "").toLowerCase();
      const isAllowed = [...ALLOWED_EMAIL_DOMAINS].some((d) => domain === d || domain.endsWith(`.${d}`));
      if (!isAllowed) {
        console.error(`FAIL secret-scan: ${rel} — email address with a non-reserved domain: "${m[0]}"`);
        findings += 1;
      }
    }

    for (const m of text.matchAll(USER_PATH_RE)) {
      const name = (m[1] ?? "").toLowerCase();
      if (!PLACEHOLDER_USER_NAMES.has(name)) {
        console.error(`FAIL secret-scan: ${rel} — real-looking user path: "${m[0]}"`);
        findings += 1;
      }
    }
  }

  if (findings > 0) {
    console.error(`secret-scan: ${String(findings)} finding(s) across ${String(files.length)} file(s) under fixtures/.`);
    process.exit(1);
  }
  console.log(`ok   secret-scan: clean (${String(files.length)} file(s) under fixtures/)`);
}

main();
