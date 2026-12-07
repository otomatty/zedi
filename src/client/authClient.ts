import { createAuthClient } from "better-auth/client";

// サインイン・サインアウト時だけ遅延 import する(ログイン済みの初期バンドルに入れない)。
export const authClient = createAuthClient();
