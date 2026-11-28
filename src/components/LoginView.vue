<script setup>
import { ref } from 'vue'
import { ArrowRight, LockKeyhole } from 'lucide-vue-next'

defineProps({ busy: Boolean, message: String })
const emit = defineEmits(['login'])
const username = ref('')
const password = ref('')

function submit() {
  emit('login', { username: username.value.trim(), password: password.value })
  password.value = ''
}
</script>

<template>
  <main id="main-content" class="shell login-shell" tabindex="-1">
    <div class="login-spread">
      <div class="login-cover">
        <img src="/images/tokyo.webp" alt="" width="1600" height="1040" fetchpriority="high">
      </div>
      <div class="login-panel">
        <div class="login-content">
          <p class="eyebrow"><LockKeyhole :size="14" :stroke-width="1.6" aria-hidden="true" /> 旅伴專用</p>
          <h1>登入旅行手帳</h1>
          <p class="login-intro">使用旅伴帳號查看每日行程與航班。</p>

          <form class="login-form" @submit.prevent="submit">
            <fieldset :disabled="busy">
              <label class="field" for="username">
                <span>帳號</span>
                <input id="username" v-model="username" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required>
              </label>
              <label class="field" for="password">
                <span>密碼</span>
                <input id="password" v-model="password" name="password" type="password" autocomplete="current-password" required>
              </label>
              <p v-if="message" class="form-message" role="alert">{{ message }}</p>
              <button class="button button-primary login-submit" type="submit">
                {{ busy ? '登入中…' : '登入' }}
                <ArrowRight :size="18" :stroke-width="1.65" aria-hidden="true" />
              </button>
            </fieldset>
          </form>
        </div>
      </div>
    </div>
  </main>
</template>
