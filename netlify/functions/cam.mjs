import { handle } from "../../.cam-build/handler.mjs";
export default async function cam(request, context) {
  return handle(request, context);
}
export const config = { path: "/api/*" };
