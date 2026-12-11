<script setup>
import { computed, ref } from 'vue'
import TripJournal from './components/TripJournal.vue'

const hasChecklist = ref(false)
const sections = computed(() => [
  { id: 'itinerary', label: '每日行程' },
  { id: 'flights', label: '航班摘要' },
  ...(hasChecklist.value ? [{ id: 'checklist', label: '備忘錄' }] : []),
])
const activeSection = ref('itinerary')

function updateChecklistAvailability(available) {
  hasChecklist.value = available
  if (!available && activeSection.value === 'checklist') activeSection.value = 'itinerary'
}

function handleTabKey(event) {
  const key = event.key
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
  event.preventDefault()
  const tabs = sections.value
  const current = tabs.findIndex(({ id }) => id === activeSection.value)
  const target = key === 'Home' ? 0 : key === 'End' ? tabs.length - 1
    : (current + (key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length
  activeSection.value = tabs[target].id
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
  <TripJournal :section="activeSection" @checklist-availability="updateChecklistAvailability" />
</template>
