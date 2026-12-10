<script setup>
import { MapPin } from 'lucide-vue-next'
import { statusLabels } from '../trip.mjs'
import MapLink from './MapLink.vue'

defineProps({ item: { type: Object, required: true } })
</script>

<template>
  <p v-if="item.place" class="item-place">
    <MapPin :size="15" :stroke-width="1.65" aria-hidden="true" />
    <span>{{ item.place }}</span>
  </p>
  <p v-if="item.notes" class="item-notes">{{ item.notes }}</p>
  <div v-if="item.options?.length" class="item-options">
    <p>選項</p>
    <ul>
      <li v-for="(option, index) in item.options" :key="index">
        <span v-if="typeof option === 'string'">{{ option }}</span>
        <span v-else class="item-option-with-map">
          <span>{{ option.title }}</span>
          <MapLink :title="option.title" :url="option.mapUrl" />
        </span>
      </li>
    </ul>
  </div>
  <span v-if="item.status" class="item-status" :class="`status-${item.status}`">{{ statusLabels[item.status] }}</span>
</template>
