import { handle } from '../server/router.js';
export default { fetch: request => handle(request) };
