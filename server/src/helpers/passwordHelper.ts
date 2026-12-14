import bcrypt from 'bcryptjs';

/** bcrypt work factor for stored passwords (≈250 ms per hash), slow enough to resist offline guessing. */
const DEFAULT_COST = 12;

const hash = (password: string, cost = DEFAULT_COST): Promise<string> => bcrypt.hash(password, cost);

const compare = (password: string, passwordHash: string): Promise<boolean> => bcrypt.compare(password, passwordHash);

export const PasswordHelper = { hash, compare };
