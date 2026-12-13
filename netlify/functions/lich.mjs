import { daily } from "../../.cam-build/handler.mjs";
export default async function lich(request, context) {
  return daily(request, context);
}
// 17:00 UTC = 00:00 in Viet Nam.
export const config = { schedule: "0 17 * * *" };
