<script setup>
import { BedDouble, Footprints, Plane, ShoppingBag, TrainFront, Utensils } from 'lucide-vue-next'
import { directionLabels, kindLabels } from '../trip.mjs'
import FlightRoute from './FlightRoute.vue'
import ItemDetails from './ItemDetails.vue'
import MapLink from './MapLink.vue'

defineProps({ items: { type: Array, required: true } })

const kindIcons = { activity: Footprints, meal: Utensils, transit: TrainFront, stay: BedDouble, shopping: ShoppingBag, flight: Plane }
const itemTime = (item) => item.time || item.flight?.departure.time
</script>

<template>
  <ol v-if="items.length" class="timeline">
    <li v-for="item in items" :key="item.id" class="timeline-row">
      <div class="timeline-time">
        <time v-if="itemTime(item)" :datetime="itemTime(item)">{{ itemTime(item) }}</time>
        <span v-else>時間未定</span>
      </div>
      <span class="timeline-marker" :class="{ 'timeline-marker-flight': item.kind === 'flight' }">
        <component :is="kindIcons[item.kind]" :size="17" :stroke-width="1.55" aria-hidden="true" />
      </span>
      <div class="timeline-body">
        <div class="timeline-item-title">
          <p class="item-kind">{{ kindLabels[item.kind] }}<template v-if="item.flight"> · {{ directionLabels[item.flight.direction] }}</template></p>
          <div class="timeline-item-heading">
            <h4>{{ item.title }}</h4>
            <MapLink v-if="item.mapUrl" :title="item.title" :url="item.mapUrl" />
          </div>
        </div>
        <div v-if="item.flight" class="timeline-flight">
          <p class="timeline-flight-label">{{ [item.flight.number, item.flight.airline].filter(Boolean).join(' · ') }}</p>
          <FlightRoute :flight="item.flight" />
        </div>
        <ItemDetails :item="item" />
      </div>
    </li>
  </ol>
  <p v-else class="day-empty">這一天還沒有行程。</p>
</template>
