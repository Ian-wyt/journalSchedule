<script setup>
import { MapPin } from 'lucide-vue-next'
import { statusLabels } from '../trip.mjs'
import PlaceList from './PlaceList.vue'

defineProps({ item: { type: Object, required: true } })
</script>

<template>
  <p v-if="item.place" class="item-place">
    <MapPin :size="15" :stroke-width="1.65" aria-hidden="true" />
    <span>{{ item.place }}</span>
  </p>
  <p v-if="item.notes" class="item-notes">{{ item.notes }}</p>
  <div v-if="item.options?.length" class="item-options">
    <p v-if="item.kind === 'meal'" class="item-options-label">選項</p>
    <PlaceList :places="item.options" />
  </div>
  <span v-if="item.status" class="item-status" :class="`status-${item.status}`">{{ statusLabels[item.status] }}</span>
</template>
