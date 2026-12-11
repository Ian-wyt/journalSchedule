<script setup>
import { computed, onMounted, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { forecastLocations } from '../../shared/weather.mjs'
import { getTrip, getWeather } from '../api.mjs'
import { formatDate, formatWeekday, supplementView, tripDates } from '../trip.mjs'
import DateNavigation from './DateNavigation.vue'
import ChecklistPanel from './ChecklistPanel.vue'
import DayTimeline from './DayTimeline.vue'
import DayWeather from './DayWeather.vue'
import FlightSummary from './FlightSummary.vue'
import PlaceList from './PlaceList.vue'

const props = defineProps({ section: { type: String, required: true } })
const emit = defineEmits(['checklist-availability'])
const trip = shallowRef(null)
const selection = ref('')
const loadError = ref('')
const loading = ref(false)
const weatherDestinations = {
  '2026-12-16': 'kawaguchiko',
  '2026-12-17': 'kawaguchiko',
  '2026-12-18': 'kamakura',
}
const weather = reactive(Object.fromEntries(Object.keys(forecastLocations).map((location) => [location, {
  forecast: null, pending: false, failed: false, checkedAt: -Infinity,
}])))
const weatherRefreshMs = 30 * 60_000
let weatherTimer
let active = true

const dates = computed(() => trip.value ? tripDates(trip.value.startDate, trip.value.endDate) : [])
const hasSupplements = computed(() => Boolean(trip.value?.supplements?.length))
const showingSupplements = computed(() => selection.value === supplementView)
const selectedDate = computed(() => showingSupplements.value ? '' : selection.value)
const weatherLocations = computed(() => {
  const destination = weatherDestinations[selectedDate.value]
  return destination ? ['tokyo', destination] : ['tokyo']
})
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
    emit('checklist-availability', Boolean(result.checklist?.length))
    if (!(showingSupplements.value && hasSupplements.value) && !dates.value.includes(selection.value)) {
      selection.value = dates.value[0] ?? ''
    }
  } catch {
    if (active) loadError.value = '暫時無法讀取行程，請稍後重試。'
  } finally {
    loading.value = false
  }
}

async function loadWeather(location) {
  const state = weather[location]
  if (state.pending) return
  state.checkedAt = Date.now()
  state.pending = true
  state.failed = false
  try {
    const result = await getWeather(location)
    if (!active) return
    state.forecast = result
  } catch {
    if (active) state.failed = true
  } finally {
    if (active) state.pending = false
  }
}

function refreshWeatherIfDue() {
  if (props.section !== 'itinerary' || !selectedDate.value) return
  for (const location of weatherLocations.value) {
    if (Date.now() - weather[location].checkedAt >= weatherRefreshMs) void loadWeather(location)
  }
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
        <DateNavigation :dates="dates" :selected="selection" :has-supplements="hasSupplements" @select="selection = $event" />

        <section v-if="showingSupplements" id="day-itinerary" class="day-panel" aria-labelledby="day-title">
          <div class="day-heading">
            <h3 id="day-title">補充</h3>
          </div>
          <div class="supplement-groups">
            <section v-for="group in trip.supplements" :key="group.id" class="supplement-group">
              <h4>{{ group.title }}</h4>
              <PlaceList :places="group.places" />
            </section>
          </div>
        </section>
        <section v-else-if="selectedDate" id="day-itinerary" class="day-panel" aria-labelledby="day-title">
          <div class="day-heading">
            <p class="day-weekday">{{ formatWeekday(selectedDate) }}</p>
            <h3 id="day-title"><time :datetime="selectedDate">{{ formatDate(selectedDate) }}</time></h3>
          </div>
          <DayWeather
            v-for="location in weatherLocations"
            :key="location"
            :location="location"
            :name="forecastLocations[location].name"
            :date="selectedDate"
            :weather="weather[location].forecast"
            :pending="weather[location].pending"
            :failed="weather[location].failed"
            @retry="loadWeather(location)"
          />
          <DayTimeline :items="items" />
        </section>
      </section>
      <section v-show="section === 'flights'" id="panel-flights" role="tabpanel" aria-labelledby="tab-flights" tabindex="0">
        <FlightSummary :flights="flights" />
      </section>
      <section v-if="trip.checklist?.length" v-show="section === 'checklist'" id="panel-checklist"
        role="tabpanel" aria-labelledby="tab-checklist" tabindex="0">
        <ChecklistPanel :items="trip.checklist" />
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
