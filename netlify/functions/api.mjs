import { handle } from '../../server/router.js';
export default request => handle(request);
export const config = { path: '/api/*' };
