import type { LoginInput, LoginResponse, PublicUser } from '../../../../../shared/orders.js';
import config from '../../../config/index.js';
import { JwtHelper } from '../../../helpers/jwtHelper.js';
import { PasswordHelper } from '../../../helpers/passwordHelper.js';
import ApiError from '../../errors/ApiError.js';
import type { IUserWithPassword } from '../User/user.interface.js';
import { UserRepository } from '../User/user.repository.js';
import type { IJwtUser } from './auth.interface.js';

/** Compared against when the email is unknown, so both failure paths take the same time. */
const DECOY_HASH = '$2b$12$CwTycUXWue0Thq9StjUM0uJ8.3MGvDIcV7AZbF1kxTZQ8aFkOJ4Gm';

const toPublicUser = ({ passwordHash: _omit, ...user }: IUserWithPassword): PublicUser => user;

const login = async ({ email, password }: LoginInput): Promise<LoginResponse> => {
  const user = await UserRepository.findByEmail(email);
  const passwordMatches = await PasswordHelper.compare(password, user?.passwordHash ?? DECOY_HASH);
  // One message for both cases, so the response never reveals which emails exist.
  if (!user || !passwordMatches) throw ApiError.unauthorized('Email or password is incorrect.');

  return {
    accessToken: JwtHelper.generateToken(user),
    expiresAt: new Date(Date.now() + config.jwt.expiresInSeconds * 1000).toISOString(),
    user: toPublicUser(user),
  };
};

const getMe = async (authUser: IJwtUser): Promise<PublicUser> => {
  const user = await UserRepository.findById(authUser.id);
  if (!user) throw ApiError.unauthorized('This account no longer exists.');
  return toPublicUser(user);
};

export const AuthService = { login, getMe };
