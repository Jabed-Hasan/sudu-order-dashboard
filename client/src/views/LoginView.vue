<script setup lang="ts">
import { fieldErrors, loginSchema, USER_ROLES, type UserRole } from '@shared/orders';
import { onMounted, reactive, ref } from 'vue';
import { ApiRequestError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();

const form = reactive({ email: '', password: '' });
const errors = ref<Record<string, string>>({});
const formError = ref<string | null>(null);
const signingIn = ref(false);

/** Seeded demo accounts (see README), one per role, so reviewers can try each permission level. */
const DEMO_PASSWORD = 'demo1234';
const ROLE_NOTES: Record<UserRole, string> = {
  manager: 'everything, including delete',
  planner: 'create, edit and change status',
  viewer: 'read only',
};

function useDemo(role: UserRole) {
  form.email = `${role}@plant.test`;
  form.password = DEMO_PASSWORD;
  errors.value = {};
  formError.value = null;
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

onMounted(() => document.getElementById('l-email')?.focus());
</script>

<template>
  <div class="login">
    <form class="lcard" novalidate aria-labelledby="login-h" @submit.prevent="submit">
      <h1 id="login-h">Sign in</h1>
      <p class="sub">Every request to the orders API needs a valid sign-in token.</p>
      <p v-if="auth.notice" class="note2" role="status">{{ auth.notice }}</p>

      <div class="field" style="margin-top: 20px">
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
      <button type="submit" class="btn primary" style="width: 100%; margin-top: 6px" :disabled="signingIn">{{ signingIn ? 'Signing in…' : 'Sign in' }}</button>

      <div class="demo">
        Demo accounts, all with the password <code>{{ DEMO_PASSWORD }}</code>. Each role sees what it is allowed to do.
        <ul>
          <li v-for="role in [...USER_ROLES].reverse()" :key="role">
            <span>{{ role }}@plant.test <span class="role">· {{ ROLE_NOTES[role] }}</span></span>
            <button type="button" class="link" :aria-label="`Fill in the ${role} account`" @click="useDemo(role)">Use</button>
          </li>
        </ul>
      </div>
    </form>
  </div>
</template>
