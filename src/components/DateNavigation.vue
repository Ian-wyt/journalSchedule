<script setup>
import { ref, watch } from 'vue'
import { formatDate, formatWeekday, supplementView } from '../trip.mjs'

const props = defineProps({ dates: { type: Array, required: true }, selected: String, hasSupplements: Boolean })
const emit = defineEmits(['select'])
const strip = ref(null)

watch(() => props.selected, () => {
  const rail = strip.value
  const current = rail?.querySelector('[aria-pressed="true"]')
  if (!current) return
  const offset = current.offsetLeft - rail.scrollLeft
  if (offset < 0) rail.scrollLeft = current.offsetLeft
  else if (offset + current.offsetWidth > rail.clientWidth) {
    rail.scrollLeft += offset + current.offsetWidth - rail.clientWidth
  }
}, { flush: 'post' })
</script>

<template>
  <nav class="date-navigation" aria-label="行程日期">
    <div ref="strip" class="date-strip">
      <button
        v-for="date in dates"
        :key="date"
        type="button"
        class="date-button"
        :aria-pressed="date === selected"
        aria-controls="day-itinerary"
        @click="emit('select', date)"
      >
        <span>{{ formatWeekday(date) }}</span>
        <time :datetime="date">{{ formatDate(date) }}</time>
      </button>
      <button v-if="hasSupplements" type="button" class="date-button" :aria-pressed="selected === supplementView"
        aria-controls="day-itinerary" @click="emit('select', supplementView)">
        <span class="date-button-label">補充</span>
      </button>
    </div>
  </nav>
</template>
