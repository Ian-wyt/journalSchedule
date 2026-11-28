import { onScopeDispose, ref, watch } from 'vue'
import { changeTrip, getTrip } from './api.mjs'
import { editableFields, itemFromFields, reviewOperation } from './trip.mjs'

export function useTripEditor({ canEdit, snapshot, receiveTrip, saved, expired, recheckSession }) {
  const draft = ref(null)
  const busy = ref(false)
  const issue = ref(null)
  let active = true
  let attempt = null

  function reset() {
    draft.value = null
    issue.value = null
    attempt = null
    busy.value = false
  }

  watch(canEdit, (allowed) => { if (!allowed) reset() }, { flush: 'sync' })
  onScopeDispose(() => { active = false })

  function open(type, item, date) {
    if (!canEdit.value || !snapshot.value || draft.value || item?.kind === 'flight') return
    draft.value = {
      type,
      fields: editableFields(item ?? { id: crypto.randomUUID(), date, kind: 'activity' }),
      expectedVersion: snapshot.value.version,
    }
  }

  function close() {
    if (!busy.value) reset()
  }

  function finish(operation, result) {
    receiveTrip(result)
    reset()
    saved(operation)
  }

  async function send(expectedVersion, operation) {
    attempt = { expectedVersion, operation }
    issue.value = null
    try {
      const result = await changeTrip(expectedVersion, operation)
      if (active && canEdit.value) finish(operation, result)
    } catch (error) {
      if (!active || !canEdit.value) return
      switch (error.status) {
        case 401:
          expired()
          break
        case 403:
          issue.value = { phase: 'error', text: '目前無法變更這個項目。請確認權限後重試。' }
          recheckSession()
          break
        case 409:
          issue.value = { phase: 'stale', text: '行程已有更新。請先載入最新版本，你的草稿會保留。' }
          break
        case 400:
          issue.value = { phase: 'error', text: '無法儲存這項變更。請檢查欄位後重試。' }
          break
        default:
          issue.value = { phase: 'uncertain', text: '目前無法確認變更結果。請查核最新行程再重試。' }
      }
    }
  }

  async function submit() {
    if (busy.value || !canEdit.value || !draft.value) return
    if (['stale', 'uncertain', 'blocked'].includes(issue.value?.phase)) return
    const { fields, type, expectedVersion } = draft.value
    if (fields.kind === 'flight') return

    const operation = type === 'delete'
      ? { type, id: fields.id }
      : { type, item: itemFromFields(fields) }
    if (operation.item && !operation.item.title) {
      issue.value = { phase: 'error', text: '請輸入項目名稱。' }
      return
    }
    busy.value = true
    try {
      await send(expectedVersion, operation)
    } finally {
      busy.value = false
    }
  }

  async function recover() {
    const phase = issue.value?.phase
    if (busy.value || !canEdit.value || !attempt || !['stale', 'uncertain'].includes(phase)) return
    const { operation, expectedVersion } = attempt
    busy.value = true
    try {
      const result = await getTrip()
      if (!active || !canEdit.value) return
      const { applied, blocked, current } = reviewOperation(operation, result)
      if (applied) {
        finish(operation, result)
        return
      }
      receiveTrip(result)
      if (blocked) {
        issue.value = { phase: 'blocked', text: blocked, current, deleted: !current }
        return
      }
      draft.value.expectedVersion = result.version
      if (phase === 'uncertain' && result.version === expectedVersion) {
        await send(expectedVersion, operation)
        return
      }
      issue.value = {
        phase: 'review',
        text: '已載入最新行程。請核對後再提交。',
        current,
      }
    } catch (error) {
      if (!active || !canEdit.value) return
      if (error.status === 401) expired()
      else {
        issue.value = { phase, text: '讀取最新行程失敗。草稿已保留，請重試。' }
        if (error.status === 403) recheckSession()
      }
    } finally {
      busy.value = false
    }
  }

  function saveAsNew() {
    if (!canEdit.value || busy.value || !issue.value?.deleted || draft.value?.type !== 'update') return
    draft.value = {
      type: 'create',
      fields: { ...draft.value.fields, id: crypto.randomUUID() },
      expectedVersion: snapshot.value.version,
    }
    issue.value = null
    attempt = null
  }

  return { draft, busy, issue, open, close, submit, recover, saveAsNew }
}
