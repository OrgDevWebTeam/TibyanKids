import { api } from "./api.js";
export async function start(path, token, values) {
  return api("/admin/reauthentication", {
    method: "POST",
    token,
    body: { path: path.slice(6), values },
  });
}
export async function confirmed(path, options) {
  const { password, ...values } = options.body;
  const result = await start(path, options.token, values);
  if (result.status !== 201) return result;
  return api(path, {
    ...options,
    body: { ...values, password, confirmationId: result.json.confirmationId },
  });
}
