import { loginSchema } from '../../../../../shared/orders.js';

/** Login rules come from the shared contract, so the sign-in form and the API agree. */
export const AuthValidation = {
  login: loginSchema,
};
