<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Plus, X } from 'lucide-vue-next'
import { formatDate, kindLabels, statusLabels } from '../trip.mjs'
import ItemDetails from './ItemDetails.vue'

const props = defineProps({
  draft: { type: Object, required: true },
  dates: { type: Array, required: true },
  busy: Boolean,
  issue: Object,
})
const emit = defineEmits(['close', 'submit', 'recover', 'save-as-new'])
const dialog = ref(null)
const fields = computed(() => props.draft.fields)
const deleting = computed(() => props.draft.type === 'delete')
const pendingReview = computed(() => ['stale', 'uncertain'].includes(props.issue?.phase))
const blocked = computed(() => props.issue?.phase === 'blocked')
const editableKinds = Object.entries(kindLabels).filter(([kind]) => kind !== 'flight')

onMounted(() => dialog.value.showModal())
onBeforeUnmount(() => dialog.value?.close())

function addOption(event) {
  fields.value.options.push('')
  const optionButton = event.currentTarget
  requestAnimationFrame(() => {
    optionButton.previousElementSibling?.querySelector('textarea')?.focus()
  })
}
</script>

<template>
  <dialog
    ref="dialog"
    class="editor-dialog"
    aria-labelledby="editor-title"
    :aria-describedby="deleting ? 'delete-description' : undefined"
    @cancel.prevent="emit('close')"
  >
    <header class="editor-heading">
      <h2 id="editor-title">{{ deleting ? '刪除項目' : draft.type === 'create' ? '新增項目' : '編輯項目' }}</h2>
      <button type="button" class="icon-button" aria-label="關閉" :disabled="busy" @click="emit('close')">
        <X :size="19" :stroke-width="1.65" aria-hidden="true" />
      </button>
    </header>

    <form class="editor-form" @submit.prevent="emit('submit')">
      <div class="editor-content">
        <p v-if="deleting" id="delete-description" class="delete-description">
          確定刪除「{{ fields.title }}」？刪除後無法復原。
        </p>
        <fieldset v-else class="editor-fields" :disabled="busy || pendingReview">
          <label for="item-title" class="field">
            <span>項目名稱</span>
            <input id="item-title" v-model="fields.title" name="title" required autofocus>
          </label>

          <div class="editor-grid">
            <label for="item-date" class="field">
              <span>日期</span>
              <select id="item-date" v-model="fields.date" name="date" required>
                <option v-for="date in dates" :key="date" :value="date">{{ formatDate(date) }}</option>
              </select>
            </label>
            <label for="item-time" class="field">
              <span>時間 <small>選填</small></span>
              <input id="item-time" v-model="fields.time" name="time" type="time">
            </label>
            <label for="item-kind" class="field">
              <span>類別</span>
              <select id="item-kind" v-model="fields.kind" name="kind">
                <option v-for="[kind, label] in editableKinds" :key="kind" :value="kind">{{ label }}</option>
              </select>
            </label>
            <label for="item-status" class="field">
              <span>狀態</span>
              <select id="item-status" v-model="fields.status" name="status">
                <option value="">未設定</option>
                <option v-for="(label, status) in statusLabels" :key="status" :value="status">{{ label }}</option>
              </select>
            </label>
          </div>

          <label for="item-place" class="field">
            <span>地點 <small>選填</small></span>
            <input id="item-place" v-model="fields.place" name="place">
          </label>
          <label for="item-notes" class="field">
            <span>備註 <small>選填</small></span>
            <textarea id="item-notes" v-model="fields.notes" name="notes" rows="3"></textarea>
          </label>

          <fieldset class="options-fields">
            <legend>選項 <small>選填</small></legend>
            <div v-for="(_, index) in fields.options" :key="index" class="option-field">
              <textarea v-model="fields.options[index]" :aria-label="`選項 ${index + 1}`" rows="1"></textarea>
              <button type="button" class="icon-button" :aria-label="`移除選項 ${index + 1}`" @click="fields.options.splice(index, 1)">
                <X :size="17" :stroke-width="1.65" aria-hidden="true" />
              </button>
            </div>
            <button type="button" class="button button-secondary option-add" @click="addOption">
              <Plus :size="16" :stroke-width="1.65" aria-hidden="true" /> 新增選項
            </button>
          </fieldset>
        </fieldset>

        <div v-if="issue" class="editor-issue" :class="`editor-issue-${issue.phase}`">
          <p role="alert">{{ issue.text }}</p>
          <div v-if="issue.current" class="latest-item">
            <h3>目前行程中的項目</h3>
            <p class="latest-meta">
              <time :datetime="issue.current.date">{{ formatDate(issue.current.date) }}</time>
              · {{ issue.current.time || '時間未定' }} · {{ kindLabels[issue.current.kind] }}
            </p>
            <p class="latest-title">{{ issue.current.title }}</p>
            <ItemDetails :item="issue.current" />
          </div>
        </div>
      </div>

      <footer class="editor-actions">
        <button type="button" class="button button-secondary" :disabled="busy" :autofocus="deleting" @click="emit('close')">
          {{ issue && !deleting ? '捨棄草稿' : '取消' }}
        </button>
        <button v-if="pendingReview" type="button" class="button button-primary" :disabled="busy" @click="emit('recover')">
          {{ busy ? '查核中…' : issue.phase === 'stale' ? '載入最新行程' : '查核並重試' }}
        </button>
        <button v-else-if="blocked && issue.deleted" type="button" class="button button-primary" :disabled="busy" @click="emit('save-as-new')">
          另存為新項目
        </button>
        <button v-else-if="!blocked" type="submit" class="button" :class="deleting ? 'button-danger' : 'button-primary'" :disabled="busy">
          {{ busy ? '處理中…' : deleting ? '確認刪除' : issue?.phase === 'review' ? '提交草稿' : issue ? '重試儲存' : '儲存項目' }}
        </button>
      </footer>
    </form>
  </dialog>
</template>
