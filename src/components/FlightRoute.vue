<script setup>
import { ArrowRight } from 'lucide-vue-next'

defineProps({ flight: { type: Object, required: true } })
</script>

<template>
  <div class="flight-route">
    <div class="flight-endpoint">
      <span class="flight-endpoint-label">出發</span>
      <strong class="flight-clock">{{ flight.departure.time }}</strong>
      <span>{{ flight.departure.place }}</span>
      <span v-if="flight.departure.terminal" class="flight-terminal">{{ flight.departure.terminal }}</span>
    </div>
    <ArrowRight class="flight-arrow" :size="17" :stroke-width="1.45" aria-hidden="true" />
    <div class="flight-endpoint">
      <span class="flight-endpoint-label">抵達</span>
      <strong class="flight-clock">{{ flight.arrival.time }}</strong>
      <span>{{ flight.arrival.place }}</span>
      <span v-if="flight.arrival.terminal" class="flight-terminal">{{ flight.arrival.terminal }}</span>
    </div>
  </div>
</template>
