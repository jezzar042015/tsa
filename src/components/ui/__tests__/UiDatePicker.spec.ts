import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import UiDatePicker from '../UiDatePicker.vue'

let wrapper: VueWrapper | null = null

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 14))
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
  document.body.innerHTML = ''
  vi.useRealTimers()
})

type Props = InstanceType<typeof UiDatePicker>['$props']

async function mountPicker(props: Partial<Props> = {}) {
  wrapper = mount(UiDatePicker, {
    props: {
      label: 'Date assigned',
      modelValue: '2026-12-14',
      'onUpdate:modelValue': (v: string | null) => void wrapper?.setProps({ modelValue: v }),
      ...props,
    } as Props,
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

const trigger = () => document.body.querySelector<HTMLButtonElement>('button[aria-haspopup]')!
const panel = () => document.body.querySelector<HTMLElement>('[role="dialog"]')
const day = (label: string) =>
  document.body.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
const focusedLabel = () => document.activeElement?.getAttribute('aria-label')
const chips = () =>
  [...document.body.querySelectorAll('[aria-label="Quick picks"] button')].map((b) =>
    b.textContent?.trim(),
  )
const value = () => (wrapper!.props() as { modelValue: string | null }).modelValue

async function openPanel() {
  trigger().click()
  await flushPromises()
}

async function key(k: string) {
  // Vue skips handlers attached after the event's time; with Date frozen, nudge the clock.
  vi.setSystemTime(Date.now() + 10)
  document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
  await flushPromises()
}

describe('UiDatePicker', () => {
  it('shows the value on the trigger and opens a labelled grid', async () => {
    await mountPicker({ modelValue: '2026-12-20' })
    expect(trigger().textContent).toContain('Dec 20, 2026')
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    await openPanel()
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(panel()?.getAttribute('aria-label')).toBe('Date assigned calendar')
    expect(document.body.querySelector('[role="grid"]')?.getAttribute('aria-label')).toBe(
      'December 2026',
    )
    // Focus starts on the selected day; today has aria-current.
    expect(focusedLabel()).toBe('December 20, 2026')
    expect(day('December 14, 2026').getAttribute('aria-current')).toBe('date')
  })

  it('shows a placeholder without a value and focuses today', async () => {
    await mountPicker({ modelValue: null })
    expect(trigger().textContent).toContain('Pick a date')
    await openPanel()
    expect(focusedLabel()).toBe('December 14, 2026')
  })

  it('disables days outside min/max', async () => {
    await mountPicker({ min: '2026-12-04', max: '2026-12-14' })
    await openPanel()
    expect(day('December 3, 2026').getAttribute('aria-disabled')).toBe('true')
    expect(day('December 3, 2026').className).toContain('hatch-soft')
    expect(day('December 15, 2026').getAttribute('aria-disabled')).toBe('true')
    expect(day('December 4, 2026').hasAttribute('aria-disabled')).toBe(false)
    day('December 15, 2026').click()
    await flushPromises()
    expect(value()).toBe('2026-12-14')
    expect(panel()).not.toBeNull()
  })

  it('moves focus with the keyboard and selects with Enter', async () => {
    await mountPicker()
    await openPanel()
    expect(focusedLabel()).toBe('December 14, 2026')
    await key('ArrowRight')
    expect(focusedLabel()).toBe('December 15, 2026')
    await key('ArrowDown')
    expect(focusedLabel()).toBe('December 22, 2026')
    await key('ArrowLeft')
    await key('ArrowUp')
    expect(focusedLabel()).toBe('December 14, 2026')
    await key('Home')
    expect(focusedLabel()).toBe('December 13, 2026')
    await key('End')
    expect(focusedLabel()).toBe('December 19, 2026')
    await key('PageDown')
    expect(focusedLabel()).toBe('January 19, 2027')
    expect(document.body.querySelector('[role="grid"]')?.getAttribute('aria-label')).toBe(
      'January 2027',
    )
    await key('PageUp')
    await key('PageUp')
    expect(focusedLabel()).toBe('November 19, 2026')

    await key('Enter')
    expect(value()).toBe('2026-11-19')
    // Selecting closes the popover and returns focus to the field.
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(trigger())
  })

  it('selects with Space too, and ignores disabled days', async () => {
    await mountPicker({ max: '2026-12-14' })
    await openPanel()
    await key('ArrowRight')
    await key(' ')
    // December 15 is after max: nothing happens and the panel stays open.
    expect(value()).toBe('2026-12-14')
    expect(focusedLabel()).toBe('December 15, 2026')
    await key('ArrowLeft')
    await key('ArrowLeft')
    await key(' ')
    expect(value()).toBe('2026-12-13')
  })

  it('offers assign quick picks and hides those out of range', async () => {
    await mountPicker({ quickPicks: 'assign' })
    await openPanel()
    expect(chips()).toEqual(['Today', 'Tomorrow', 'Sat, Dec 19', 'Sun, Dec 20'])
    const sunday = [...document.body.querySelectorAll<HTMLButtonElement>('[aria-label="Quick picks"] button')].at(-1)!
    sunday.click()
    await flushPromises()
    expect(value()).toBe('2026-12-20')
    expect(panel()).toBeNull()

    wrapper!.unmount()
    await mountPicker({ quickPicks: 'assign', max: '2026-12-19' })
    await openPanel()
    expect(chips()).toEqual(['Today', 'Tomorrow', 'Sat, Dec 19'])
  })

  it('offers complete quick picks within min', async () => {
    await mountPicker({ quickPicks: 'complete', max: '2026-12-14' })
    await openPanel()
    expect(chips()).toEqual(['Today', 'Yesterday'])
    wrapper!.unmount()
    await mountPicker({ quickPicks: 'complete', min: '2026-12-14', max: '2026-12-14' })
    await openPanel()
    expect(chips()).toEqual(['Today'])
  })

  it('shades the range from rangeStart to the selected day', async () => {
    await mountPicker({ rangeStart: '2026-12-01', modelValue: '2026-12-10', max: '2026-12-14' })
    await openPanel()
    expect(day('December 1, 2026').className).toContain('bg-lavender')
    expect(day('December 9, 2026').className).toContain('bg-lavender')
    expect(day('December 10, 2026').className).toContain('bg-ink')
    expect(day('December 11, 2026').className).not.toContain('bg-lavender')
  })

  it('shades up to today without a value', async () => {
    await mountPicker({ rangeStart: '2026-12-10', modelValue: null })
    await openPanel()
    expect(day('December 14, 2026').className).toContain('bg-lavender')
    expect(day('December 15, 2026').className).not.toContain('bg-lavender')
    expect(day('December 9, 2026').className).not.toContain('bg-lavender')
  })

  it('closes on Escape and returns focus to the field', async () => {
    await mountPicker()
    await openPanel()
    expect(panel()).not.toBeNull()
    await key('Escape')
    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(trigger())
    expect(value()).toBe('2026-12-14')
  })

  it('closes on a click outside', async () => {
    await mountPicker()
    await openPanel()
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flushPromises()
    expect(panel()).toBeNull()
  })

  it('jumps to another month and year from the title', async () => {
    await mountPicker()
    await openPanel()
    day('December 2026, choose month and year').click()
    await flushPromises()
    day('Next year').click()
    await flushPromises()
    const march = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => b.textContent?.trim() === 'Mar',
    )!
    march.click()
    await flushPromises()
    expect(document.body.querySelector('[role="grid"]')?.getAttribute('aria-label')).toBe(
      'March 2027',
    )
    expect(focusedLabel()).toBe('March 14, 2027')
  })
})
