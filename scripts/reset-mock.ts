const origin = process.env.PROTOTYPE_URL ?? "http://127.0.0.1:3050";
try {
  const response = await fetch(`${origin}/api/v1/mock/reset`, { method: "POST" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  console.log("Mock 数据已恢复为初始状态。刷新工作台即可查看。");
} catch (error) {
  console.error(`重置失败，请先启动原型服务：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
export {};
