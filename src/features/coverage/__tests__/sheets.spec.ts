import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { useCoverageStore } from '@/stores/coverage'
import { useTerritoriesStore } from '@/stores/territories'
import AssignSheet from '../AssignSheet.vue'
import CompleteSheet from '../CompleteSheet.vue'
import UiDatePicker from '@/components/ui/UiDatePicker.vue'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

let pinia: Pinia
let wrapper: VueWrapper | null = null

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14))
  await freshDb().seed()
  pinia = createPinia()
  setActivePinia(pinia)
  await useTerritoriesStore().load()
})

afterEach(async () => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  vi.useRealTimers()
  await dropDb()
})

/** Sheets teleport to <body>, so look there. */
const $ = <T extends Element>(sel: string) => document.body.querySelector<T>(sel)
const $$ = <T extends Element>(sel: string) => [...document.body.querySelectorAll<T>(sel)]

const rowOf = (code: string) =>
  useTerritoriesStore().allRows.find((r) => r.territory.code === code)!

/** The date picker with this `name`. */
const picker = (name: string) =>
  wrapper!.findAllComponents(UiDatePicker).find((c) => c.props('name') === name)!

/** Sets a picker's value as picking a day would. */
async function setDate(name: string, value: string) {
  picker(name).vm.$emit('update:modelValue', value)
  await flushPromises()
}

const submit = () => $<HTMLButtonElement>('button[type="submit"]')!
const alertText = () => $('[role="alert"]')?.textContent?.trim() ?? ''

async function mountSheet(component: typeof AssignSheet | typeof CompleteSheet, code: string) {
  wrapper = mount(component, {
    props: { open: true, row: rowOf(code) },
    global: { plugins: [pinia] },
    attachTo: document.body,
  })
  await flushPromises()
}

describe('AssignSheet', () => {
  it('preselects the territory’s own group and defaults to today', async () => {
    await mountSheet(AssignSheet, 'ALEJD')
    const checked = $$<HTMLInputElement>('input[type="radio"]').filter((r) => r.checked)
    expect(checked).toHaveLength(1)
    expect(checked[0]?.closest('label')?.textContent).toContain('CONG')
    expect(checked[0]?.closest('label')?.textContent).toContain('territory’s group')
    expect(picker('date_assigned').props()).toMatchObject({
      modelValue: '2026-12-14',
      quickPicks: 'assign',
    })
    expect(picker('date_assigned').props('max')).toBeUndefined()
    expect($('button[aria-haspopup]')?.textContent).toContain('Dec 14, 2026')
    expect(document.body.textContent).toContain('Today · counts toward SY 2027')
    expect(submit().textContent?.trim()).toBe('Assign ALEJD to CONG')
    expect(document.body.textContent).toContain('CONG · never worked')
  })

  it('shows "N out" per group', async () => {
    await mountSheet(AssignSheet, 'ALEJD')
    const out = $$('fieldset label').map((l) => l.textContent?.match(/(\d+) out/)?.[1])
    // CONG, G1, G2, PNRS: none / KNAB2 / CALAR, GUINR, JUBHW / CERAM.
    expect(out).toEqual(['0', '1', '3', '1'])
  })

  it('schedules a future date', async () => {
    await mountSheet(AssignSheet, 'ALEJD')
    await setDate('date_assigned', '2026-12-20')
    expect(alertText()).toBe('')
    expect($('button[aria-haspopup]')?.textContent).toContain('Dec 20, 2026')
    expect(document.body.textContent).toContain('ScheduledStarts Dec 20, 2026 · in 6 days')
    expect(submit().disabled).toBe(false)
    submit().click()
    await vi.waitFor(() => expect(rowOf('ALEJD').status).toBe('assigned'))
    expect(rowOf('ALEJD')).toMatchObject({
      scheduledStart: '2026-12-20',
      startsIn: 6,
      daysOut: null,
    })
  })

  it('assigns to the picked group', async () => {
    await mountSheet(AssignSheet, 'ALEJD')
    const g1 = $$<HTMLInputElement>('input[type="radio"]')[1]!
    g1.checked = true
    g1.dispatchEvent(new Event('change'))
    await flushPromises()
    expect(submit().textContent?.trim()).toBe('Assign ALEJD to G1')
    submit().click()
    await vi.waitFor(() => expect(rowOf('ALEJD').status).toBe('assigned'))
    expect(rowOf('ALEJD').assignedGroup?.short_name).toBe('G1')
    expect(wrapper?.emitted('update:open')?.at(-1)).toEqual([false])
  })
})

describe('CompleteSheet', () => {
  it('shows the assignment and enforces the date assigned as the minimum', async () => {
    await mountSheet(CompleteSheet, 'GUINR')
    expect(document.body.textContent).toContain('G2 · Assigned Oct 4, 2026 · 71 days out')
    expect(picker('date_completed').props()).toMatchObject({
      modelValue: '2026-12-14',
      min: '2026-10-04',
      max: '2026-12-14',
      rangeStart: '2026-10-04',
      quickPicks: 'complete',
    })
    expect(document.body.textContent).toContain('Out since Oct 4, 2026')
    expect(submit().textContent?.trim()).toBe('Mark GUINR completed')

    await setDate('date_completed', '2026-10-03')
    expect(alertText()).toContain('can’t be earlier than the date assigned (Oct 4, 2026)')
    expect(submit().disabled).toBe(true)

    await setDate('date_completed', '2026-10-04')
    expect(submit().disabled).toBe(false)
    submit().click()
    await vi.waitFor(() => expect(rowOf('GUINR').status).toBe('available'))
    expect(rowOf('GUINR').lastCompleted).toBe('2026-10-04')
  })

  it('blocks future dates', async () => {
    await mountSheet(CompleteSheet, 'GUINR')
    await setDate('date_completed', '2026-12-20')
    expect(alertText()).toBe('Completion date can’t be in the future.')
    expect(submit().disabled).toBe(true)
  })

  it('won’t complete a scheduled assignment before it starts', async () => {
    const alejd = rowOf('ALEJD')
    await useCoverageStore().assign(alejd.territory.id, alejd.territory.group_id, '2026-12-20')
    await mountSheet(CompleteSheet, 'ALEJD')
    expect(document.body.textContent).toContain('CONG · Starts Dec 20, 2026')
    expect(document.body.textContent).toContain('Scheduled · Starts Dec 20, 2026 · in 6 days')
    expect($('input[name="date_completed"]')).toBeNull()
    expect(submit().disabled).toBe(true)
  })
})
