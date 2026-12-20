import { createInterface } from "node:readline/promises";
import { hashPassword } from "./password.ts";

const rl = createInterface({ input: process.stdin, output: process.stdout });
const password = await rl.question("adminアカウントのパスワードを入力してください: ");
rl.close();
if (password.length < 8) {
  console.error("8文字以上にしてください");
  process.exit(1);
}
console.log("\nserver/.env に次の行を書いてください:\n");
console.log(`ADMIN_PASSWORD_HASH=${hashPassword(password)}`);
