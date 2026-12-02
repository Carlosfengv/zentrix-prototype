import { mockLoginPassword } from "../src/server/mock/local-config.ts";

const origin = process.env.PROTOTYPE_URL ?? "http://127.0.0.1:3050";
try {
  const password = mockLoginPassword();
  if (!password) throw new Error("请提供演示环境的登录密码。");
  const login = await fetch(`${origin}/api/v1/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "carlos@zentrix.dev", password }),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  if (!login.ok || !cookie) throw new Error(`登录演示管理员失败（HTTP ${login.status}）`);
  const response = await fetch(`${origin}/api/v1/mock/reset`, { method: "POST", headers: { Cookie: cookie } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  console.log("Mock 数据已恢复为初始状态。刷新工作台即可查看。");
} catch (error) {
  console.error(`重置失败，请先启动原型服务：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
