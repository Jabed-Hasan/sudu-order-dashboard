<script setup lang="ts">
import { fieldErrors, loginSchema, type UserRole } from '@shared/orders';
import { onMounted, reactive, ref } from 'vue';
import { ApiRequestError } from '@/api/http';
import AppIcon from '@/components/AppIcon.vue';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();

const form = reactive({ email: '', password: '' });
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const signingIn = ref(false);

/** Seeded demo accounts (see README), one per role, so reviewers can try each permission level. */
const DEMO_PASSWORD = 'demo1234';
const DEMO_ACCOUNTS: Array<{ role: UserRole; title: string; note: string }> = [
  { role: 'manager', title: 'Manager', note: 'Everything, including delete' },
  { role: 'planner', title: 'Planner', note: 'Create, edit and change status' },
  { role: 'viewer', title: 'Viewer', note: 'Read only' },
];
const demoRole = ref<UserRole | null>(null);

/** One click fills the account in and signs in with it. */
async function useDemo(role: UserRole) {
  form.email = `${role}@plant.test`;
  form.password = DEMO_PASSWORD;
  demoRole.value = role;
  await submit();
  demoRole.value = null;
}

async function submit() {
  formError.value = null;
  const parsed = loginSchema.safeParse(form);
  if (!parsed.success) {
    errors.value = fieldErrors(parsed.error);
    return;
  }
  errors.value = {};
  signingIn.value = true;
  try {
    await auth.login(parsed.data);
  } catch (error) {
    formError.value = error instanceof ApiRequestError ? error.message : 'Sign-in failed. Please try again.';
  } finally {
    signingIn.value = false;
  }
}

onMounted(() => (document.querySelector('.demo-acc') as HTMLElement | null)?.focus());
</script>

<template>
  <div class="login">
    <div class="lcard">
      <h1 id="login-h">Sign in to Production orders</h1>
      <p v-if="auth.notice" class="note2" role="status">{{ auth.notice }}</p>

      <section class="demo" aria-labelledby="demo-h">
        <h2 id="demo-h">Try a demo account</h2>
        <p class="sub">One click signs you in. Each role sees only what it is allowed to do.</p>
        <div class="demo-list">
          <button
            v-for="account in DEMO_ACCOUNTS"
            :key="account.role"
            type="button"
            class="demo-acc"
            :disabled="signingIn"
            :aria-label="`Sign in as ${account.title}: ${account.note}`"
            @click="useDemo(account.role)"
          >
            <span class="avatar" aria-hidden="true">{{ account.title[0] }}</span>
            <span class="demo-t">
              <b>{{ account.title }}</b>
              <span>{{ account.note }}</span>
              <small>{{ account.role }}@plant.test</small>
            </span>
            <span class="demo-go">{{ demoRole === account.role ? 'Signing in…' : 'Sign in' }}<AppIcon name="right" :size="16" /></span>
          </button>
        </div>
        <p class="small muted">All demo accounts use the password <code>{{ DEMO_PASSWORD }}</code>.</p>
      </section>

      <form novalidate aria-labelledby="email-h" @submit.prevent="submit">
        <h2 id="email-h" class="orline"><span>or sign in with email</span></h2>
        <div class="field">
          <label for="l-email">Work email</label>
          <input id="l-email" v-model="form.email" type="email" autocomplete="username" :aria-invalid="!!errors.email" aria-describedby="l-email-e" />
          <p v-if="errors.email" id="l-email-e" class="err">{{ errors.email }}</p>
        </div>
        <div class="field">
          <label for="l-pw">Password</label>
          <input id="l-pw" v-model="form.password" type="password" autocomplete="current-password" :aria-invalid="!!errors.password" aria-describedby="l-pw-e" />
          <p v-if="errors.password" id="l-pw-e" class="err">{{ errors.password }}</p>
        </div>
        <p v-if="formError" class="err" role="alert">{{ formError }}</p>
        <button type="submit" class="btn primary" style="width: 100%; margin-top: 6px" :disabled="signingIn">{{ signingIn && !demoRole ? 'Signing in…' : 'Sign in' }}</button>
      </form>
    </div>
  </div>
</template>
