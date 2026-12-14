import type { UserRole } from '../../../../../shared/orders.js';
import { database } from '../../../database/index.js';
import type { IUserWithPassword } from './user.interface.js';

interface UserRow {
  id: number;
  email: string;
  name: string;
  role: UserRole;
  password_hash: string;
}

const USER_COLUMNS = 'id, email, name, role, password_hash';

const toUser = (row: UserRow): IUserWithPassword => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  passwordHash: row.password_hash,
});

const findByEmail = async (email: string): Promise<IUserWithPassword | null> => {
  const [row] = await database.client.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = lower($1)`, [email]);
  return row ? toUser(row) : null;
};

const findById = async (id: number): Promise<IUserWithPassword | null> => {
  const [row] = await database.client.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  return row ? toUser(row) : null;
};

export const UserRepository = { findByEmail, findById };
