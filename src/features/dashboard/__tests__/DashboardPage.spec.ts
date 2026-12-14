import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { dropDb, freshDb } from '@/__tests__/isolatedRepos'
import DashboardPage from '../DashboardPage.vue'

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>()
  const { mockRepos } = await import('@/__tests__/isolatedRepos')
  return { ...actual, repos: mockRepos(actual.openIsolatedDb) }
})

let pinia: Pinia
let router: Router
let wrapper: VueWrapper | null = null

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14))
  freshDb()
  pinia = createPinia()
  setActivePinia(pinia)
  const Empty = { template: '<div />' }
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: DashboardPage },
      { path: '/:rest(.*)*', component: Empty },
    ],
  })
})

afterEach(async () => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  vi.useRealTimers()
  await dropDb()
})

async function mountAt(path = '/') {
  await router.push(path)
  await router.isReady()
  wrapper = mount(DashboardPage, {
    global: { plugins: [pinia, router] },
    attachTo: document.body,
  })
  await vi.waitFor(async () => {
    await flushPromises()
    expect(wrapper!.text()).not.toBe('')
  })
  await flushPromises()
  return wrapper
}

const text = () => wrapper!.text().replace(/\s+/g, ' ')

describe('DashboardPage', () => {
  it('welcomes a new congregation with three steps', async () => {
    await mountAt()
    await vi.waitFor(() => expect(text()).toContain('Welcome'))
    const steps = wrapper!.findAll('ol button').map((b) => b.text())
    expect(steps).toHaveLength(3)
    expect(steps[0]).toContain('Add groups')
    expect(steps[1]).toContain('Add territories')
    expect(steps[2]).toContain('restore from backup')
  })

  it('shows the seed numbers for the current service year', async () => {
    await freshDb().seed()
    await mountAt()
    await vi.waitFor(() => expect(text()).toContain('Round 1'))
    expect(text()).toContain('Sep 1, 2026 – Aug 31, 2027')
    expect(text()).toContain('9 of 30 covered · round 2 starts at 100%')
    expect(text()).toContain('On pace')
    expect(text()).toContain('28% of the year has passed')
    expect(text()).toContain('Line = 2.5 a month to cover all 30 once')
    expect(text()).toContain('2 of 10 · 3 out now')
    expect(text()).toContain('6 waiting · 2 out')
    expect(text()).toContain('View all 16 ↗')
    expect(text()).toContain('avg 52 days')
    // Screen-reader table for the chart.
    const nov = wrapper!.findAll('table.sr-only tbody tr')[2]!.findAll('th, td').map((c) => c.text())
    expect(nov).toEqual(['Nov 2026', '3', '3'])
  })

  it('shows the month tooltip on focus', async () => {
    await freshDb().seed()
    await mountAt()
    await vi.waitFor(() => expect(text()).toContain('Round 1'))
    const nov = wrapper!.find('[aria-label="Nov 2026 · 3 assigned · 3 completed"]')
    await nov.trigger('focus')
    const tip = nov.findAll('div > div').map((x) => x.text().trim())
    expect(tip).toEqual(expect.arrayContaining(['Nov 2026', '3 assigned', '3 completed']))
    await nov.trigger('blur')
    expect(nov.text()).not.toContain('assigned')
  })

  it('shows the final view for SY 2026: no pace, no lists', async () => {
    await freshDb().seed()
    await mountAt('/?sy=2026')
    await vi.waitFor(() => expect(text()).toContain('Service year 2026'))
    expect(text()).toContain('Sep 1, 2025 – Aug 31, 2026')
    expect(text()).toContain('Final')
    expect(text()).not.toContain('On pace')
    expect(text()).not.toContain('Assign next')
    expect(text()).not.toContain('Out now')
  })

  it('filters everything by group', async () => {
    await freshDb().seed()
    await mountAt()
    await vi.waitFor(() => expect(text()).toContain('Round 1'))
    const groupSelect = wrapper!.find('select[aria-label="Group"]')
    const g2 = groupSelect.findAll('option').find((o) => o.text().startsWith('G2'))!
    await groupSelect.setValue(g2.element.value)
    await vi.waitFor(() => expect(router.currentRoute.value.query.group).toBe(g2.element.value))
    await flushPromises()
    expect(text()).toContain('2 of 10 covered')
    expect(wrapper!.findAll('a[href^="/territories?group"]').map((a) => a.text())).toEqual(
      expect.arrayContaining([expect.stringContaining('G2')]),
    )
    expect(text()).not.toContain('4 of 7')
  })
})
