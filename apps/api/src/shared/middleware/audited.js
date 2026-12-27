// Records what a route did, once it worked and before the answer leaves. For the everyday changes. One
// that must never happen without its event calls recordAudit in the change's own transaction instead.
import { noteAudit } from "../security/audit.js";

/**
 * Put it right before the handler. `about(req, body)` gives the target and meta: ids, and the names of
 * the fields that changed. Never what was written in them. `body` is the JSON that was answered.
 */
export default function audited(action, about = () => ({})) {
  return (req, res, next) => {
    const { json, end } = res;
    // The handler may change or empty it
    const fields = Object.keys(req.body ?? {});
    let body;
    res.json = (value) => {
      body = value;
      return json.call(res, value);
    };
    res.end = (...args) => {
      res.end = end;
      if (res.statusCode < 200 || res.statusCode > 299) return end.apply(res, args);
      void (async () => {
        try {
          await noteAudit({ actor: req.user, action, ...about(req, body, fields) });
        } catch (error) {
          console.error(`Failed to describe audit event ${action}:`, error.message);
        }
        end.apply(res, args);
      })();
      return res;
    };
    next();
  };
}

/** The target named by an id in the address. */
export const param = (type, name) => (req) => ({ target: { type, id: req.params[name] } });

/** The signed-in person's own account, with the names of the fields that were sent. */
export const ownAccount = (req, _body, fields) => ({
  target: { type: "User", id: req.user._id },
  ...(fields.length > 0 && { meta: { field: fields.join(",").slice(0, 200) } }),
});

/** Which switches were turned on or off. */
export const ownSwitches = (req) => ({
  target: { type: "User", id: req.user._id },
  meta: {
    newValue: Object.entries(req.body)
      .map(([name, on]) => `${name}: ${on ? "on" : "off"}`)
      .join(", ")
      .slice(0, 200),
  },
});
