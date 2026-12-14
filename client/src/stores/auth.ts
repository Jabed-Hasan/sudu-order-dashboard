import { DELETE_ROLES, WRITE_ROLES, type LoginInput, type PublicUser } from '@shared/orders';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { authApi } from '@/api/auth.api';
import { configureHttp } from '@/api/http';

const STORAGE_KEY = 'production-orders.session';

interface Session {
  accessToken: string;
  expiresAt: string;
  user: PublicUser;
}

/**
 * The session lives in sessionStorage: it survives a reload but not closing the tab,
 * and the token expires after an hour regardless. The API re-checks the token and
 * the role on every request; the UI only hides what the role cannot do.
 */
function readSession(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
    return session && Date.parse(session.expiresAt) > Date.now() ? session : null;
  } catch {
    return null;
  }
}

export const useAuthStore = defineStore('auth', () => {
  const session = ref<Session | null>(readSession());
  /** Why the user was signed out, shown on the sign-in screen. */
  const notice = ref<string | null>(null);

  const user = computed(() => session.value?.user ?? null);
  const isSignedIn = computed(() => session.value !== null);
  const canWrite = computed(() => (user.value ? WRITE_ROLES.includes(user.value.role) : false));
  const canDelete = computed(() => (user.value ? DELETE_ROLES.includes(user.value.role) : false));
  const expiresAt = computed(() => (session.value ? Date.parse(session.value.expiresAt) : 0));

  function persist(next: Session | null) {
    session.value = next;
    if (next) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(STORAGE_KEY);
  }

  async function login(credentials: LoginInput) {
    const { data } = await authApi.login(credentials);
    notice.value = null;
    persist(data);
  }

  function logout(reason: string | null = null) {
    notice.value = reason;
    persist(null);
  }

  configureHttp({
    getToken: () => session.value?.accessToken ?? null,
    onUnauthorized: (message) => logout(message),
  });

  return { user, isSignedIn, canWrite, canDelete, expiresAt, notice, login, logout };
});
