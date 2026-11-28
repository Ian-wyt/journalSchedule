<script setup>
import { computed, ref, watch } from 'vue'
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { formatDate, formatWeekday } from '../trip.mjs'

const props = defineProps({ dates: { type: Array, required: true }, selected: String })
const emit = defineEmits(['select'])
const strip = ref(null)
const index = computed(() => props.dates.indexOf(props.selected))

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
    </div>
    <div v-if="dates.length > 1" class="date-controls">
      <button class="icon-button" type="button" aria-label="前一天" :disabled="index <= 0" @click="emit('select', dates[index - 1])">
        <ChevronLeft :size="19" :stroke-width="1.65" aria-hidden="true" />
      </button>
      <button class="icon-button" type="button" aria-label="後一天" :disabled="index >= dates.length - 1" @click="emit('select', dates[index + 1])">
        <ChevronRight :size="19" :stroke-width="1.65" aria-hidden="true" />
      </button>
    </div>
  </nav>
</template>
