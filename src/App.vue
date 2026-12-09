<script setup>
import { ref } from 'vue'
import TripJournal from './components/TripJournal.vue'

const sections = [
  { id: 'itinerary', label: '每日行程' },
  { id: 'flights', label: '航班摘要' },
  { id: 'checklist', label: '備忘錄' },
]
const activeSection = ref('itinerary')

function handleTabKey(event) {
  const key = event.key
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
  event.preventDefault()
  const current = sections.findIndex(({ id }) => id === activeSection.value)
  const target = key === 'Home' ? 0 : key === 'End' ? sections.length - 1
    : (current + (key === 'ArrowLeft' ? -1 : 1) + sections.length) % sections.length
  activeSection.value = sections[target].id
  event.currentTarget.children[target]?.focus()
}
</script>

<template>
  <a class="skip-link" href="#main-content">跳至主要內容</a>
  <header class="site-header">
    <div class="shell header-inner">
      <div class="header-nav" role="tablist" aria-label="手帳導覽" @keydown="handleTabKey">
        <button v-for="section in sections" :id="`tab-${section.id}`" :key="section.id" type="button" role="tab"
          :aria-controls="`panel-${section.id}`" :aria-selected="activeSection === section.id"
          :tabindex="activeSection === section.id ? 0 : -1" @click="activeSection = section.id">
          {{ section.label }}
        </button>
      </div>
    </div>
  </header>
  <TripJournal :section="activeSection" />
</template>
