<script setup>
import { Plane, PlaneLanding, PlaneTakeoff } from 'lucide-vue-next'
import { directionLabels, formatDate } from '../trip.mjs'
import FlightRoute from './FlightRoute.vue'

defineProps({ flights: { type: Array, required: true } })
</script>

<template>
  <section id="flights" class="flight-summary" aria-labelledby="flights-title">
    <div class="flight-summary-heading">
      <Plane :size="20" :stroke-width="1.55" aria-hidden="true" />
      <h2 id="flights-title">航班摘要</h2>
    </div>
    <p v-if="!flights.length" class="flight-empty">目前沒有航班資料。</p>
    <ul v-else class="flight-list">
      <li v-for="item in flights" :key="item.id" class="flight-entry">
        <div class="flight-entry-label">
          <span v-if="item.flight" class="flight-direction">
            <component :is="item.flight.direction === 'outbound' ? PlaneTakeoff : PlaneLanding" :size="16" :stroke-width="1.55" aria-hidden="true" />
            {{ directionLabels[item.flight.direction] }}
          </span>
          <time :datetime="item.date">{{ formatDate(item.date) }}</time>
        </div>
        <h3>{{ item.flight?.number || item.title }}</h3>
        <p v-if="item.flight?.airline" class="flight-airline">{{ item.flight.airline }}</p>
        <FlightRoute v-if="item.flight" :flight="item.flight" />
      </li>
    </ul>
  </section>
</template>
