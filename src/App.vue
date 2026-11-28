<script setup>
import { nextTick, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { BookOpen, LogOut } from 'lucide-vue-next'
import { getSession, logIn, logOut } from './api.mjs'
import LoginView from './components/LoginView.vue'
import TripJournal from './components/TripJournal.vue'

const user = shallowRef(null)
const view = ref('checking')
const authMessage = ref('')
const authBusy = ref(false)
let sequence = 0
let probe = 0

function signedOut(message = '') {
  user.value = null
  authMessage.value = message
  view.value = 'login'
  authBusy.value = false
}

function expired() {
  sequence += 1
  signedOut('登入已過期，請重新登入。')
}

async function refreshSession() {
  const request = ++sequence
  user.value = null
  view.value = 'checking'
  authMessage.value = ''
  authBusy.value = false
  try {
    const session = await getSession()
    if (request !== sequence) return
    user.value = session
    view.value = session ? 'journal' : 'login'
  } catch (error) {
    if (request !== sequence) return
    if (error.status === 401) signedOut()
    else view.value = 'unavailable'
  }
}

async function recheckSession() {
  if (view.value !== 'journal') return
  const request = sequence
  const check = ++probe
  try {
    const session = await getSession()
    if (request !== sequence || check !== probe) return
    if (session) user.value = session
    else expired()
  } catch (error) {
    if (request === sequence && check === probe && error.status === 401) expired()
  }
}

async function signIn(credentials) {
  if (authBusy.value || view.value !== 'login') return
  const request = ++sequence
  authBusy.value = true
  authMessage.value = ''
  try {
    const session = await logIn(credentials)
    if (!session) throw new Error('Missing login session')
    if (request !== sequence) return
    user.value = session
    view.value = 'journal'
  } catch (error) {
    if (request !== sequence) return
    if ([400, 401, 403].includes(error.status)) authMessage.value = '帳號或密碼不正確，請再試一次。'
    else if (error.status === 429) authMessage.value = '登入嘗試過於頻繁，請稍後再試。'
    else authMessage.value = '目前無法登入，請稍後再試。'
  } finally {
    if (request === sequence) authBusy.value = false
  }
}

async function signOut() {
  const request = ++sequence
  user.value = null
  view.value = 'signing-out'
  try {
    const session = await logOut()
    if (session) throw new Error('Logout session still active')
    if (request === sequence) signedOut()
  } catch (error) {
    if (request !== sequence) return
    if (error.status === 401) signedOut()
    else view.value = 'logout-unavailable'
  }
}

function suspendPage(event) {
  if (event.persisted) document.documentElement.classList.add('session-suspended')
}

function restorePage(event) {
  if (!event.persisted) return
  if (['signing-out', 'logout-unavailable'].includes(view.value)) void signOut()
  else void refreshSession()
  nextTick(() => document.documentElement.classList.remove('session-suspended'))
}

function checkVisibleSession() {
  if (document.visibilityState === 'visible' && !document.documentElement.classList.contains('session-suspended')) {
    void recheckSession()
  }
}

onMounted(() => {
  window.addEventListener('pagehide', suspendPage)
  window.addEventListener('pageshow', restorePage)
  document.addEventListener('visibilitychange', checkVisibleSession)
  void refreshSession()
})

onUnmounted(() => {
  sequence += 1
  window.removeEventListener('pagehide', suspendPage)
  window.removeEventListener('pageshow', restorePage)
  document.removeEventListener('visibilitychange', checkVisibleSession)
  document.documentElement.classList.remove('session-suspended')
})
</script>

<template>
  <a class="skip-link" href="#main-content">跳至主要內容</a>
  <header class="site-header">
    <div class="shell header-inner">
      <div class="wordmark">
        <span class="wordmark-icon"><BookOpen :size="19" :stroke-width="1.5" aria-hidden="true" /></span>
        <span>東京旅行手帳</span>
      </div>
      <nav v-if="user" class="header-nav" aria-label="手帳導覽">
        <a href="#itinerary">每日行程</a>
        <a href="#flights">航班摘要</a>
      </nav>
      <button v-if="user" type="button" class="logout-button" @click="signOut">
        <LogOut :size="16" :stroke-width="1.65" aria-hidden="true" />
        登出
      </button>
    </div>
  </header>

  <TripJournal
    v-if="view === 'journal' && user"
    :key="user.username"
    :owner="user.role === 'owner'"
    @expired="expired"
    @recheck-session="recheckSession"
  />
  <LoginView v-else-if="view === 'login'" :busy="authBusy" :message="authMessage" @login="signIn" />
  <main v-else id="main-content" class="shell session-state" tabindex="-1">
    <div v-if="view === 'checking' || view === 'signing-out'" class="state-panel" aria-busy="true" role="status">
      <span class="loading-mark" aria-hidden="true"></span>
      <p>{{ view === 'checking' ? '正在確認登入狀態…' : '正在登出…' }}</p>
    </div>
    <div v-else class="state-panel">
      <h1>{{ view === 'unavailable' ? '無法確認登入狀態' : '登出尚未完成' }}</h1>
      <p>請確認網路連線後重試。</p>
      <button type="button" class="button button-primary" @click="view === 'unavailable' ? refreshSession() : signOut()">
        {{ view === 'unavailable' ? '重新確認' : '重試登出' }}
      </button>
    </div>
  </main>
</template>
