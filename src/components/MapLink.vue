<script setup>
import { MapPin } from 'lucide-vue-next'

defineProps({ title: String, url: String })
</script>

<template>
  <a class="map-link" :href="url" target="_blank" rel="noopener noreferrer"
    :aria-label="`在 Google 地圖開啟 ${title}`" title="在 Google 地圖開啟">
    <MapPin :size="19" :stroke-width="1.8" aria-hidden="true" />
  </a>
</template>
