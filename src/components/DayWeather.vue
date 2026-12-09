<script setup>
import { computed } from 'vue'
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Sun } from 'lucide-vue-next'

const props = defineProps({ location: String, name: String, date: String, weather: Object, pending: Boolean, failed: Boolean })
const emit = defineEmits(['retry'])
const titleId = computed(() => `weather-title-${props.location}`)
const daily = computed(() => props.weather?.days.find(({ date }) => date === props.date))
const past = computed(() => !!props.weather && props.date < props.weather.today)

const conditions = new Map([
  [[0], ['晴朗', Sun]], [[1], ['大致晴朗', Sun]], [[2], ['晴時多雲', CloudSun]], [[3], ['陰天', Cloud]],
  [[45, 48], ['有霧', CloudFog]], [[51, 53, 55], ['毛毛雨', CloudDrizzle]], [[56, 57], ['凍毛毛雨', CloudDrizzle]],
  [[61], ['小雨', CloudRain]], [[63, 65], ['有雨', CloudRain]], [[66, 67], ['凍雨', CloudRain]],
  [[71, 73, 75, 77], ['降雪', CloudSnow]], [[80, 81, 82], ['陣雨', CloudRain]], [[85, 86], ['陣雪', CloudSnow]],
  [[95], ['雷雨', CloudLightning]], [[96, 99], ['雷雨伴冰雹', CloudLightning]],
].flatMap(([codes, detail]) => codes.map((code) => [code, detail])))

const condition = computed(() => conditions.get(daily.value?.code) ?? ['天況未提供', Cloud])
const formatTemperature = (value) => Number.isFinite(value) ? `${Math.round(value)}°C` : '未提供'
const formatChance = (value) => Number.isFinite(value) ? `${Math.round(value)}%` : '未提供'
</script>

<template>
  <section class="day-weather" :aria-labelledby="titleId" :aria-busy="pending">
    <div class="weather-body" aria-live="polite" aria-atomic="true">
      <div class="weather-overview">
        <span class="weather-icon" aria-hidden="true">
          <component :is="condition[1]" :size="23" :stroke-width="1.45" />
        </span>
        <div>
          <h4 :id="titleId">{{ name }}氣象</h4>
          <p v-if="pending">正在取得預報…</p>
          <p v-else-if="failed">暫時無法取得預報</p>
          <p v-else-if="daily">{{ condition[0] }}</p>
          <p v-else-if="past">此日期已過</p>
          <p v-else>預報尚未發布</p>
        </div>
      </div>
      <dl v-if="daily && !pending && !failed" class="weather-metrics">
        <div><dt>最高溫</dt><dd>{{ formatTemperature(daily.high) }}</dd></div>
        <div><dt>最低溫</dt><dd>{{ formatTemperature(daily.low) }}</dd></div>
        <div><dt>最高降水機率</dt><dd>{{ formatChance(daily.rainChance) }}</dd></div>
      </dl>
    </div>
    <button v-if="failed" class="button button-secondary weather-retry" type="button" @click="emit('retry')">重試</button>
    <a v-if="daily && !pending && !failed" class="weather-source" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">資料來源：Open-Meteo</a>
  </section>
</template>
