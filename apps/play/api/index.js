// The Vercel function. It is JavaScript because the module it imports exists only after a build.
import { handler } from "../dist/server/index.js";

export default { fetch: (request) => handler(request) };
