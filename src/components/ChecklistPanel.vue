<script setup>
import { Check } from 'lucide-vue-next'

defineProps({ items: { type: Array, required: true } })
</script>

<template>
  <div class="itinerary-heading">
    <h2>備忘錄</h2>
  </div>
  <div class="day-panel">
    <ul v-if="items.length" class="checklist-items">
      <li v-for="item in items" :key="item.id" class="checklist-item">
        <div class="checklist-text">
          <h3>{{ item.title }}</h3>
          <span class="checklist-status" :class="{ 'checklist-done': item.completed }">
            <Check v-if="item.completed" :size="14" :stroke-width="1.75" aria-hidden="true" />
            {{ item.completed ? '已完成' : '未完成' }}
          </span>
        </div>
      </li>
    </ul>
    <p v-else class="day-empty">目前沒有備忘項目。</p>
  </div>
</template>
