<script setup>
import { computed, nextTick, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { CalendarDays, Plus } from 'lucide-vue-next'
import { getTrip, getWeather } from '../api.mjs'
import { formatDate, formatTripDates, formatWeekday, tripDates } from '../trip.mjs'
import { useTripEditor } from '../useTripEditor.js'
import DateNavigation from './DateNavigation.vue'
import DayTimeline from './DayTimeline.vue'
import DayWeather from './DayWeather.vue'
import FlightSummary from './FlightSummary.vue'
import TripEditor from './TripEditor.vue'

const props = defineProps({ owner: Boolean })
const emit = defineEmits(['expired', 'recheck-session'])
const snapshot = shallowRef(null)
const selectedDate = ref('')
const loadError = ref('')
const loading = ref(false)
const notice = ref('')
const dayHeading = ref(null)
const weather = shallowRef(null)
const weatherPending = ref(false)
const weatherFailed = ref(false)
const weatherRefreshMs = 30 * 60_000
let weatherCheckedAt = -Infinity
let weatherTimer
let active = true

const trip = computed(() => snapshot.value?.trip)
const dates = computed(() => trip.value ? tripDates(trip.value.startDate, trip.value.endDate) : [])
const items = computed(() => trip.value?.items.filter((item) => item.date === selectedDate.value) ?? [])
const flights = computed(() => trip.value?.items.filter((item) => item.kind === 'flight') ?? [])

function receiveTrip(result) {
  snapshot.value = result
  if (!dates.value.includes(selectedDate.value)) selectedDate.value = dates.value[0] ?? ''
}

function selectDate(date) {
  selectedDate.value = date
  notice.value = ''
}

function saved(operation) {
  if (operation.item && dates.value.includes(operation.item.date)) selectedDate.value = operation.item.date
  notice.value = { create: '已新增項目。', update: '已儲存變更。', delete: '已刪除項目。' }[operation.type]
  nextTick(() => {
    if (document.activeElement === document.body) dayHeading.value?.focus()
  })
}

const { draft, busy, issue, open, close, submit, recover, saveAsNew } = useTripEditor({
  canEdit: computed(() => props.owner),
  snapshot,
  receiveTrip,
  saved,
  expired: () => emit('expired'),
  recheckSession: () => emit('recheck-session'),
})

async function load() {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const result = await getTrip()
    if (active) receiveTrip(result)
  } catch (error) {
    if (!active) return
    if (error.status === 401) emit('expired')
    else if (error.status === 403) {
      loadError.value = '這個帳號目前無法讀取行程。'
      emit('recheck-session')
    } else loadError.value = '暫時無法讀取行程，請稍後重試。'
  } finally {
    loading.value = false
  }
}

async function loadWeather() {
  if (weatherPending.value) return
  weatherCheckedAt = Date.now()
  weatherPending.value = true
  weatherFailed.value = false
  try {
    const result = await getWeather()
    if (!active) return
    weather.value = result
  } catch (error) {
    if (!active) return
    if (error.status === 401) emit('expired')
    else weatherFailed.value = true
  } finally {
    if (active) weatherPending.value = false
  }
}

function refreshWeatherIfDue() {
  if (selectedDate.value && Date.now() - weatherCheckedAt >= weatherRefreshMs) void loadWeather()
}

function refreshVisibleWeather() {
  if (document.visibilityState === 'visible') refreshWeatherIfDue()
}

watch(selectedDate, refreshWeatherIfDue)
onMounted(() => {
  void load()
  weatherTimer = window.setInterval(refreshVisibleWeather, 60_000)
  document.addEventListener('visibilitychange', refreshVisibleWeather)
})
onScopeDispose(() => {
  active = false
  window.clearInterval(weatherTimer)
  document.removeEventListener('visibilitychange', refreshVisibleWeather)
})
</script>

<template>
  <main id="main-content" class="shell journal-shell" tabindex="-1">
    <template v-if="trip">
      <section class="journal-hero" aria-labelledby="trip-title">
        <div class="cover-art" aria-hidden="true"></div>
        <div class="hero-copy">
          <p class="eyebrow hero-eyebrow"><span></span> 日本・東京</p>
          <h1 id="trip-title"><template v-if="trip.title === '東京旅行手帳'"><span>東京</span><wbr><span>旅行手帳</span></template><template v-else>{{ trip.title }}</template></h1>
          <p class="hero-dates">
            <CalendarDays :size="17" :stroke-width="1.55" aria-hidden="true" />
            {{ formatTripDates(trip.startDate, trip.endDate) }}
          </p>
        </div>
      </section>

      <section id="itinerary" class="itinerary" aria-labelledby="itinerary-title">
        <div class="itinerary-heading">
          <h2 id="itinerary-title">每日行程</h2>
          <span class="itinerary-length">共 {{ dates.length }} 天</span>
        </div>
        <DateNavigation :dates="dates" :selected="selectedDate" @select="selectDate" />

        <div class="journal-columns">
          <section v-if="selectedDate" id="day-itinerary" class="day-panel" aria-labelledby="day-title">
            <div class="day-heading">
              <div>
                <p class="day-weekday">{{ formatWeekday(selectedDate) }}</p>
                <h3 id="day-title" ref="dayHeading" tabindex="-1"><time :datetime="selectedDate">{{ formatDate(selectedDate) }}</time></h3>
              </div>
              <button v-if="owner" type="button" class="button button-secondary add-button" @click="open('create', null, selectedDate)">
                <Plus :size="17" :stroke-width="1.7" aria-hidden="true" />
                新增項目
              </button>
            </div>
            <DayWeather :date="selectedDate" :weather="weather" :pending="weatherPending" :failed="weatherFailed" @retry="loadWeather" />
            <div role="status" class="save-status">
              <p v-if="notice">{{ notice }}</p>
            </div>
            <DayTimeline :items="items" :owner="owner" @edit="open('update', $event)" @delete="open('delete', $event)" />
          </section>
          <FlightSummary :flights="flights" />
        </div>
      </section>
    </template>

    <div v-else-if="loadError" class="state-panel">
      <h1>無法載入旅行手帳</h1>
      <p>{{ loadError }}</p>
      <button type="button" class="button button-primary" @click="load">重新載入</button>
    </div>
    <div v-else class="state-panel" aria-busy="true" role="status">
      <span class="loading-mark" aria-hidden="true"></span>
      <p>正在載入行程…</p>
    </div>
  </main>

  <TripEditor
    v-if="draft && owner"
    :draft="draft"
    :dates="dates"
    :busy="busy"
    :issue="issue"
    @close="close"
    @submit="submit"
    @recover="recover"
    @save-as-new="saveAsNew"
  />
</template>
