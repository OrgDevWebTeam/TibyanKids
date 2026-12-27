// Makes the first platform admin on a new server, and nothing once there is one:
//   sudo docker compose run --rm api node scripts/create-first-admin.js
// It asks for the name, the email and the password. The password is not shown or saved anywhere else.
import dns from "node:dns";
import readline from "node:readline";
import mongoose from "mongoose";
import config from "../src/shared/settings/env.js";
import { createFirstAdmin } from "../src/shared/database/firstAdmin.js";

const terminal = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: process.stdin.isTTY === true,
});
const lines = terminal[Symbol.asyncIterator]();
const echo = terminal._writeToOutput?.bind(terminal);

async function ask(question, { hidden = false } = {}) {
  process.stdout.write(question);
  if (echo) terminal._writeToOutput = hidden ? () => {} : echo;
  const { value, done } = await lines.next();
  if (hidden) process.stdout.write("\n");
  if (done) throw new Error("Stopped: nothing was created");
  return value;
}

try {
  const name = await ask("Your name: ");
  const email = await ask("Your email (a real one, codes are sent to it): ");
  const password = await ask("Password (12 or more, with a capital letter and a symbol): ", {
    hidden: true,
  });
  if (password !== (await ask("The same password again: ", { hidden: true }))) {
    throw new Error("The two passwords are not the same");
  }
  // As server.js: some networks cannot look up Atlas's addresses
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(config.databaseUrl);
  await createFirstAdmin({ name, email, password });
  console.log("The platform admin is ready. Sign in on the website.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  terminal.close();
  await mongoose.disconnect();
}
