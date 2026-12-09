<script setup>
import { computed, onMounted, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { getTrip, getWeather } from '../api.mjs'
import { formatDate, formatWeekday, tripDates } from '../trip.mjs'
import DateNavigation from './DateNavigation.vue'
import ChecklistPanel from './ChecklistPanel.vue'
import DayTimeline from './DayTimeline.vue'
import DayWeather from './DayWeather.vue'
import FlightSummary from './FlightSummary.vue'

const props = defineProps({ section: { type: String, required: true } })
const trip = shallowRef(null)
const selectedDate = ref('')
const loadError = ref('')
const loading = ref(false)
const weather = shallowRef(null)
const weatherPending = ref(false)
const weatherFailed = ref(false)
const weatherRefreshMs = 30 * 60_000
let weatherCheckedAt = -Infinity
let weatherTimer
let active = true

const dates = computed(() => trip.value ? tripDates(trip.value.startDate, trip.value.endDate) : [])
const items = computed(() => trip.value?.items.filter((item) => item.date === selectedDate.value) ?? [])
const flights = computed(() => trip.value?.items.filter((item) => item.kind === 'flight') ?? [])

async function load() {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const result = await getTrip()
    if (!active) return
    trip.value = result
    if (!dates.value.includes(selectedDate.value)) selectedDate.value = dates.value[0] ?? ''
  } catch {
    if (active) loadError.value = '暫時無法讀取行程，請稍後重試。'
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
  } catch {
    if (active) weatherFailed.value = true
  } finally {
    if (active) weatherPending.value = false
  }
}

function refreshWeatherIfDue() {
  if (props.section === 'itinerary' && selectedDate.value && Date.now() - weatherCheckedAt >= weatherRefreshMs) void loadWeather()
}

function refreshVisibleWeather() {
  if (document.visibilityState === 'visible') refreshWeatherIfDue()
}

watch([selectedDate, () => props.section], refreshWeatherIfDue)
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
      <section v-show="section === 'itinerary'" id="panel-itinerary" role="tabpanel" aria-labelledby="tab-itinerary" tabindex="0">
        <div class="itinerary-heading">
          <h2 id="itinerary-title">每日行程</h2>
          <span class="itinerary-length">共 {{ dates.length }} 天</span>
        </div>
        <DateNavigation :dates="dates" :selected="selectedDate" @select="selectedDate = $event" />

        <section v-if="selectedDate" id="day-itinerary" class="day-panel" aria-labelledby="day-title">
          <div class="day-heading">
            <p class="day-weekday">{{ formatWeekday(selectedDate) }}</p>
            <h3 id="day-title"><time :datetime="selectedDate">{{ formatDate(selectedDate) }}</time></h3>
          </div>
          <DayWeather :date="selectedDate" :weather="weather" :pending="weatherPending" :failed="weatherFailed" @retry="loadWeather" />
          <DayTimeline :items="items" />
        </section>
      </section>
      <section v-show="section === 'flights'" id="panel-flights" role="tabpanel" aria-labelledby="tab-flights" tabindex="0">
        <FlightSummary :flights="flights" />
      </section>
      <section v-show="section === 'checklist'" id="panel-checklist" role="tabpanel" aria-labelledby="tab-checklist" tabindex="0">
        <ChecklistPanel :items="trip.checklist ?? []" />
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

</template>
