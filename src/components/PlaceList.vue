<script setup>
import MapLink from './MapLink.vue'

defineProps({ places: { type: Array, required: true } })
</script>

<template>
  <ul class="place-list">
    <li v-for="(place, index) in places" :key="index">
      <template v-if="typeof place === 'string'">{{ place }}</template>
      <div v-else class="place-row">
        <div>
          <span>{{ place.title }}</span>
          <p v-if="place.notes" class="place-note">{{ place.notes }}</p>
        </div>
        <MapLink v-if="place.mapUrl" :title="place.title" :url="place.mapUrl" />
      </div>
    </li>
  </ul>
</template>
