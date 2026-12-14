import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import { useGroupsStore } from '@/stores/groups'
import { useTerritoriesStore } from '@/stores/territories'
import TerritoriesPage from '../TerritoriesPage.vue'
import TerritoryForm from '../TerritoryForm.vue'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

let pinia: Pinia
let router: Router
let wrapper: VueWrapper | null = null

beforeEach(() => {
  freshDb()
  pinia = createPinia()
  setActivePinia(pinia)
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/territories', component: TerritoriesPage },
      { path: '/territories/:id', component: { template: '<div />' } },
      { path: '/settings', component: { template: '<div />' } },
    ],
  })
})

afterEach(async () => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  await dropDb()
})

/** The sheet teleports to <body>, so look there. */
const $ = <T extends Element>(sel: string) => document.body.querySelector<T>(sel)

async function type(el: HTMLInputElement | null, value: string) {
  if (!el) throw new Error('missing input')
  el.value = value
  el.dispatchEvent(new Event('input'))
  el.dispatchEvent(new Event('blur'))
  await flushPromises()
}

function submitButton() {
  const btn = $<HTMLButtonElement>('button[type="submit"]')
  if (!btn) throw new Error('no submit button')
  return btn
}

async function mountForm() {
  const g = await useGroupsStore().create({ group_name: 'Group 1', fsg_overseer: '' })
  if (!g.ok) throw new Error(g.message)
  await useTerritoriesStore().create({ code: 'ALEJD', name: 'Alejandro', group_id: g.value.id })
  wrapper = mount(TerritoryForm, {
    props: { open: true },
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await flushPromises()
}

describe('TerritoryForm', () => {
  it('uppercases the code as you type', async () => {
    await mountForm()
    const code = $<HTMLInputElement>('input[name="code"]')
    await type(code, 'cab-m')
    expect(code?.value).toBe('CAB-M')
  })

  it('keeps Save disabled until required fields are filled', async () => {
    await mountForm()
    // The only group is preselected; code and name are empty.
    expect(submitButton().disabled).toBe(true)
    await type($('input[name="code"]'), '  ')
    expect(document.body.textContent).toContain('Enter a territory code.')
    await type($('input[name="code"]'), 'bonif')
    expect(submitButton().disabled).toBe(true)
    await type($('input[name="name"]'), 'Bonifacio')
    expect(submitButton().disabled).toBe(false)
  })

  it('shows a duplicate code under the field', async () => {
    await mountForm()
    const code = $<HTMLInputElement>('input[name="code"]')
    await type(code, ' alejd ')
    await type($('input[name="name"]'), 'Again')
    const message = document.getElementById(code?.getAttribute('aria-describedby') ?? '')
    expect(message?.textContent).toContain('Territory code “ALEJD” is already in use.')
    expect(code?.getAttribute('aria-invalid')).toBe('true')
    expect(submitButton().disabled).toBe(true)
  })

  it('saves a new territory and closes', async () => {
    await mountForm()
    await type($('input[name="code"]'), 'bonif')
    await type($('input[name="name"]'), 'Bonifacio')
    submitButton().click()
    // The write goes through (fake) IndexedDB, which needs more than a microtask flush.
    await vi.waitFor(() =>
      expect(useTerritoriesStore().territories.map((t) => t.code)).toEqual(['ALEJD', 'BONIF']),
    )
    expect(wrapper?.emitted('update:open')?.at(-1)).toEqual([false])
  })
})

describe('TerritoriesPage filters', () => {
  it('restores the filter state from the URL query', async () => {
    const groups = useGroupsStore()
    const g1 = await groups.create({ group_name: 'Group 1', short_name: 'G1', fsg_overseer: '' })
    const g2 = await groups.create({ group_name: 'Group 2', short_name: 'G2', fsg_overseer: '' })
    if (!g1.ok || !g2.ok) throw new Error('setup')
    const store = useTerritoriesStore()
    await store.create({ code: 'ALEJD', name: 'Alejandro', group_id: g1.value.id })
    await store.create({ code: 'BONIF', name: 'Bonifacio', group_id: g1.value.id })
    await store.create({ code: 'CALAR', name: 'Calarian', group_id: g2.value.id })

    await router.push(`/territories?q=ale&group=${g1.value.id}&status=available`)
    await router.isReady()
    wrapper = mount({ template: '<RouterView />' }, { global: { plugins: [pinia, router] } })
    await flushPromises()

    expect(wrapper.find<HTMLInputElement>('input[type="search"]').element.value).toBe('ale')
    const pressed = wrapper.findAll('button[aria-pressed="true"]').map((b) => b.text())
    // The List/Map toggle shows List; the group and status filters come from the query.
    expect(pressed).toEqual(['List', 'G1', 'Available'])
    const codes = wrapper.findAll('tbody th a').map((a) => a.text())
    expect(codes).toEqual(['ALEJD'])

    // Changing a filter writes it back to the URL.
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'All groups')
      ?.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ q: 'ale', status: 'available' })
    expect(wrapper.findAll('tbody th a').map((a) => a.text())).toEqual(['ALEJD'])

    // Clearing filters from the "No matches" state.
    await router.replace('/territories?q=zzz')
    await flushPromises()
    expect(wrapper.text()).toContain('No matches')
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Clear filters')
      ?.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
    expect(wrapper.findAll('tbody th')).toHaveLength(3)
  })
})
