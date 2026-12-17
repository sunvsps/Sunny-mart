/**
 * Make one admin login for one person: pnpm --filter @sunnymart/api admin-account <username> [--no-2fa]
 * Asks for the password (not echoed), then prints the line to add to ADMIN_ACCOUNTS and, unless
 * --no-2fa, a secret to add to an authenticator app (Google Authenticator, 1Password, ...).
 * Nothing is stored: the API reads ADMIN_ACCOUNTS from its environment.
 */
import { createInterface } from 'node:readline';
import { hashPassword } from '../src/lib/password.js';
import { newTotpSecret } from '../src/lib/totp.js';

const args = process.argv.slice(2);
const username = args.find((a) => !a.startsWith('--')) ?? '';
const twoStep = !args.includes('--no-2fa');
if (!/^[A-Za-z0-9._@+-]{1,100}$/.test(username)) {
  console.error('usage: admin-account <username> [--no-2fa]   (letters, digits, . _ @ + - only)');
  process.exit(1);
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    let data = '';
    for await (const chunk of process.stdin) data += chunk;
    return data.split('\n')[0]!.trim();
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const muted = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
  process.stdout.write('Password (at least 12 characters): ');
  muted._writeToOutput = () => undefined;
  const answer = await new Promise<string>((resolve) => rl.question('', resolve));
  rl.close();
  process.stdout.write('\n');
  return answer;
}

const password = await readPassword();
if (password.length < 12) {
  console.error('Password must be at least 12 characters.');
  process.exit(1);
}
const hash = await hashPassword(password);
const secret = twoStep ? newTotpSecret() : null;
const entry = `${username}:${hash}${secret ? `:${secret}` : ''}`;

console.log('\nAdd this entry to ADMIN_ACCOUNTS (separate several entries with commas), then restart the API:\n');
console.log(entry);
if (secret) {
  console.log('\nAdd this to the person\'s authenticator app (manual entry, time-based, 6 digits):');
  console.log(`  secret: ${secret}`);
  console.log(`  otpauth://totp/SunnyMart:${encodeURIComponent(username)}?secret=${secret}&issuer=SunnyMart`);
}
