import { ZodError } from "zod";
import { ApiError } from "@/server/services/api-error";
import { handleMockRequest } from "@/server/services/mock-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const requestId = crypto.randomUUID();
  try {
    const { path } = await context.params;
    const result = await handleMockRequest(request, path, requestId);
    if (result instanceof Response) return result;
    return Response.json({ data: result, requestId }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : error instanceof ZodError || error instanceof SyntaxError ? 400 : 500;
    const code = error instanceof ApiError ? error.code : status === 400 ? "INVALID_REQUEST" : "INTERNAL_ERROR";
    return Response.json({ error: { code, message: error instanceof ApiError ? error.message : status === 400 ? "请求格式不正确。" : "模拟服务暂时不可用。" }, requestId }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
